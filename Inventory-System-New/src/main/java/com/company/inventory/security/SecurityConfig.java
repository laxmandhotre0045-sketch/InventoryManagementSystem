package com.company.inventory.security;


import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.AuthenticationProvider;
import org.springframework.security.authentication.dao.DaoAuthenticationProvider;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final UserDetailsService userDetailsService;
    private final com.company.inventory.config.ApiProperties apiProperties;

    public SecurityConfig(JwtAuthenticationFilter jwtAuthenticationFilter,
                          UserDetailsService userDetailsService,
                          com.company.inventory.config.ApiProperties apiProperties) {
        this.jwtAuthenticationFilter = jwtAuthenticationFilter;
        this.userDetailsService = userDetailsService;
        this.apiProperties = apiProperties;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        final String api = apiProperties.getPrefix();
        http
                .cors(Customizer.withDefaults())
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED))
                        .accessDeniedHandler((request, response, accessDeniedException) -> {
                            response.setStatus(HttpStatus.FORBIDDEN.value());
                            response.setContentType("application/json");
                            response.getWriter().write("{\"success\":false,\"message\":\"Access denied\"}");
                        })
                )
                .authorizeHttpRequests(authorize -> authorize
                        .requestMatchers(
                                api + "/auth/login",
                                "/swagger-ui/**",
                                "/swagger-ui.html",
                                "/v3/api-docs/**",
                                "/swagger-resources/**",
                                "/webjars/**"
                        ).permitAll()
                        // Phone-capture handoff: the phone that scans the QR is not
                        // logged in, so these two are public. The unguessable, 15-min
                        // session id (created by an authenticated desktop) is the
                        // capability; creating a session and reading the result still
                        // require ADMIN via the catch-all rule below.
                        .requestMatchers(HttpMethod.POST, api + "/mobile-capture/*/upload").permitAll()
                        .requestMatchers(HttpMethod.GET, api + "/mobile-capture/*/status").permitAll()
                        .requestMatchers(HttpMethod.GET, api + "/projects/*/purchases").hasRole("ADMIN")
                        .requestMatchers(HttpMethod.GET,
                                api + "/equipment/**",
                                api + "/components/**",
                                // Read-only: the components screen needs the category list
                                // to render its filter and form for every signed-in user.
                                // Creating and editing categories is not listed here, so it
                                // falls to the admin-only rule below.
                                api + "/component-categories/**",
                                // 3D storage view: racks + layout are read-only here;
                                // registering or editing racks stays admin-only below.
                                api + "/storage-racks/**",
                                api + "/projects/**",
                                api + "/dashboard/**",
                                api + "/notifications/**",
                                api + "/settings/**",
                                // Seeing what was used is read-only; recording it (POST)
                                // stays admin-only through the catch-all rule below.
                                api + "/used-components"
                        ).hasAnyRole("ADMIN", "USER")
                        // Any authenticated user can mark their notifications read.
                        .requestMatchers(HttpMethod.PUT, api + "/notifications/**").hasAnyRole("ADMIN", "USER")
                        // BOM stock check only reads the catalogue (nothing is written),
                        // so anyone who can view components may run it.
                        .requestMatchers(HttpMethod.POST, api + "/bom/check").hasAnyRole("ADMIN", "USER")
                        // Account & role management belongs to the single system owner.
                        // Plain admins get 403 here, so they cannot create, edit, suspend
                        // or delete other admins, nor promote themselves.
                        .requestMatchers(api + "/users/**").hasRole("MASTER_ADMIN")
                        // Renewing your own session: anyone signed in, whatever their role.
                        .requestMatchers(HttpMethod.POST, api + "/auth/refresh").authenticated()
                        .requestMatchers(api + "/**").hasRole("ADMIN")
                        .anyRequest().authenticated()
                )
                .authenticationProvider(authenticationProvider())
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    // CORS lives in com.company.inventory.config.CorsConfig, driven by the
    // app.cors.allowed-origins property (CORS_ALLOWED_ORIGINS env var).

    @Bean
    public AuthenticationProvider authenticationProvider() {
        DaoAuthenticationProvider authProvider = new DaoAuthenticationProvider();
        authProvider.setUserDetailsService(userDetailsService);
        authProvider.setPasswordEncoder(passwordEncoder());
        return authProvider;
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
