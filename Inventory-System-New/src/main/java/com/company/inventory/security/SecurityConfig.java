package com.company.inventory.security;


import com.company.inventory.entity.Permission;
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

    @org.springframework.beans.factory.annotation.Autowired
    private com.company.inventory.securitycenter.SecurityEnforcementFilter enforcementFilter;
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
                                api + "/auth/signup",
                                api + "/auth/login/2fa",
                                api + "/auth/forgot-password",
                                api + "/auth/reset-password",
                                "/swagger-ui/**",
                                "/swagger-ui.html",
                                "/v3/api-docs/**",
                                "/swagger-resources/**",
                                "/webjars/**"
                        ).permitAll()
                        // Phone-capture handoff: the phone that scans the QR is not
                        // logged in, so these two are public. The unguessable, 15-min
                        // session id (created by an authenticated desktop) is the
                        // capability; creating a session and reading the result need
                        // PURCHASES_EDIT below.
                        .requestMatchers(HttpMethod.POST, api + "/mobile-capture/*/upload").permitAll()
                        .requestMatchers(HttpMethod.GET, api + "/mobile-capture/*/status").permitAll()

                        // ---- Everyone signed in -------------------------------------------
                        .requestMatchers(HttpMethod.GET,
                                api + "/auth/me", api + "/dashboard/**", api + "/company", api + "/company/logo",
                                api + "/notifications/**", api + "/settings/**", api + "/billing", api + "/custom-fields", api + "/custom-fields/values").authenticated()
                        .requestMatchers(HttpMethod.PUT, api + "/notifications/**").authenticated()
                        // Each person's own password, two-step sign-in and devices.
                        .requestMatchers(api + "/auth/security", api + "/auth/security/**").authenticated()
                        // Renewing your own session: anyone signed in.
                        .requestMatchers(HttpMethod.POST, api + "/auth/refresh").authenticated()

                        // ---- Users & roles (owner, or a role with USERS_MANAGE) -----------
                        .requestMatchers(api + "/users/**", api + "/roles/**", api + "/auth/register")
                                .hasAuthority(perm(Permission.USERS_MANAGE))

                        // ---- Settings -----------------------------------------------------
                        .requestMatchers(api + "/settings/**", api + "/company", api + "/company/**", api + "/billing/**", api + "/custom-fields", api + "/custom-fields/**", api + "/security-center/**", api + "/backups", api + "/backups/**").hasAuthority(perm(Permission.SETTINGS_MANAGE))
                        .requestMatchers(HttpMethod.GET, api + "/team-members/**")
                                .hasAnyAuthority(perm(Permission.PROJECTS_VIEW), perm(Permission.SETTINGS_MANAGE))
                        .requestMatchers(api + "/team-members/**")
                                .hasAnyAuthority(perm(Permission.PROJECTS_EDIT), perm(Permission.SETTINGS_MANAGE))

                        // ---- Stock ledger: anyone who sees components may read it ----------
                        // ---- Batches, serials & expiry (F13) ------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/lots", api + "/lots/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(api + "/lots/**").hasAuthority(perm(Permission.STOCK_ADJUST))
                        // ---- Variants & kits (F18): reading is for anyone who sees items; groups are
                        // item edits, building kits moves stock --------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/item-groups", api + "/item-groups/**", api + "/kits", api + "/kits/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(api + "/item-groups", api + "/item-groups/**").hasAuthority(perm(Permission.COMPONENTS_EDIT))
                        .requestMatchers(api + "/kits/*/build", api + "/kits/*/break").hasAuthority(perm(Permission.STOCK_ADJUST))
                        .requestMatchers(api + "/kits", api + "/kits/**").hasAuthority(perm(Permission.COMPONENTS_EDIT))
                        // ---- Approvals (F24): anyone signed in sees the inbox (deciding is checked per
                        // rule); rules are company settings ---------------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/approvals").authenticated()
                        .requestMatchers(api + "/approvals/rules", api + "/approvals/rules/**").hasAuthority(perm(Permission.SETTINGS_MANAGE))
                        .requestMatchers(HttpMethod.POST, api + "/approvals/purchase-orders/*/approve").hasAuthority(perm(Permission.PURCHASES_APPROVE))
                        .requestMatchers(HttpMethod.POST, api + "/approvals/*/decide").authenticated()
                        // ---- Sales (F23) -------------------------------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/customers", api + "/customers/**", api + "/sales-orders", api + "/sales-orders/**",
                                api + "/invoices", api + "/invoices/**", api + "/gst/**").hasAuthority(perm(Permission.SALES_VIEW))
                        .requestMatchers(api + "/customers", api + "/customers/**", api + "/sales-orders", api + "/sales-orders/**",
                                api + "/invoices", api + "/invoices/**", api + "/gst/**").hasAuthority(perm(Permission.SALES_EDIT))
                        // ---- Reservations (F14) ----------------------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/reservations", api + "/reservations/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(api + "/reservations", api + "/reservations/**").hasAuthority(perm(Permission.STOCK_ADJUST))
                        .requestMatchers(HttpMethod.POST, api + "/stock-ledger/adjust").hasAuthority(perm(Permission.STOCK_ADJUST))
                        .requestMatchers(HttpMethod.GET, api + "/stock-ledger/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(api + "/stock-ledger/**").denyAll()

                        // ---- Audit log ----------------------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/audit-logs/**").hasAuthority(perm(Permission.AUDIT_VIEW))
                        .requestMatchers(api + "/audit-logs/**").denyAll()

                        // ---- Stock movements (before /components so it wins) --------------
                        .requestMatchers(api + "/inventory/**", api + "/voice/**").hasAuthority(perm(Permission.STOCK_ADJUST))

                        // ---- Components & categories --------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/components/**", api + "/component-categories/**")
                                .hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(HttpMethod.POST, api + "/bom/check").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(api + "/components/**", api + "/component-categories/**")
                                .hasAuthority(perm(Permission.COMPONENTS_EDIT))

                        // ---- Equipment ----------------------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/equipment/**").hasAuthority(perm(Permission.EQUIPMENT_VIEW))
                        .requestMatchers(api + "/equipment/**").hasAuthority(perm(Permission.EQUIPMENT_EDIT))

                        // ---- Storage 3D ---------------------------------------------------
                        // Confirming a pick takes parts out of stock: same right as stock-out.
                        .requestMatchers(HttpMethod.POST, api + "/storage-picks").hasAuthority(perm(Permission.STOCK_ADJUST))
                        .requestMatchers(HttpMethod.GET, api + "/storage-picks/**").hasAuthority(perm(Permission.STORAGE_VIEW))
                        .requestMatchers(api + "/storage-picks/**").denyAll()
                        // Scanning (F17)
                        .requestMatchers(HttpMethod.GET, api + "/scan", api + "/scan/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(HttpMethod.POST, api + "/scan/assign").hasAuthority(perm(Permission.COMPONENTS_EDIT))
                        .requestMatchers(api + "/scan", api + "/scan/**").denyAll()
                        // Locations (F11): everyone who sees parts sees where they are; moving stock
                        // between them is a stock adjustment; creating/editing them is storage setup.
                        // ---- Stock counts (F16) ----------------------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/stock-counts", api + "/stock-counts/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(api + "/stock-counts", api + "/stock-counts/**").hasAuthority(perm(Permission.STOCK_ADJUST))
                        .requestMatchers(HttpMethod.POST, api + "/onboarding/**").hasAuthority(perm(Permission.SETTINGS_MANAGE))
                        .requestMatchers(HttpMethod.GET, api + "/stock-returns", api + "/stock-returns/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(api + "/stock-returns", api + "/stock-returns/**").hasAuthority(perm(Permission.STOCK_ADJUST))
                        // ---- Purchase orders (F21) and reorder planner (F15) ------------------
                        .requestMatchers(HttpMethod.GET, api + "/purchase-orders", api + "/purchase-orders/**").hasAuthority(perm(Permission.PURCHASES_VIEW))
                        .requestMatchers(HttpMethod.POST, api + "/purchase-orders/*/approve").hasAuthority(perm(Permission.PURCHASES_APPROVE))
                        .requestMatchers(api + "/purchase-orders", api + "/purchase-orders/**").hasAuthority(perm(Permission.PURCHASES_EDIT))
                        .requestMatchers(HttpMethod.GET, api + "/reorder", api + "/reorder/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(HttpMethod.PUT, api + "/reorder/rules/*").hasAuthority(perm(Permission.COMPONENTS_EDIT))
                        .requestMatchers(HttpMethod.POST, api + "/reorder/create-pos").hasAuthority(perm(Permission.PURCHASES_EDIT))
                        .requestMatchers(api + "/reorder", api + "/reorder/**").denyAll()
                        .requestMatchers(HttpMethod.POST, api + "/warehouses/transfers").hasAuthority(perm(Permission.STOCK_ADJUST))
                        .requestMatchers(HttpMethod.GET, api + "/warehouses/**").hasAuthority(perm(Permission.COMPONENTS_VIEW))
                        .requestMatchers(api + "/warehouses/**").hasAuthority(perm(Permission.STORAGE_EDIT))
                        .requestMatchers(HttpMethod.GET, api + "/storage-racks/**").hasAuthority(perm(Permission.STORAGE_VIEW))
                        .requestMatchers(api + "/storage-racks/**").hasAuthority(perm(Permission.STORAGE_EDIT))

                        // ---- Projects (a project's purchases need purchase rights) --------
                        .requestMatchers(HttpMethod.GET, api + "/projects/*/purchases").hasAuthority(perm(Permission.PURCHASES_VIEW))
                        .requestMatchers(HttpMethod.GET, api + "/projects/**", api + "/project-usage/**")
                                .hasAuthority(perm(Permission.PROJECTS_VIEW))
                        .requestMatchers(api + "/projects/**", api + "/project-usage/**")
                                .hasAuthority(perm(Permission.PROJECTS_EDIT))

                        // ---- Faulty parts & replacements ----------------------------------
                        // Anyone who sees parts, equipment or reports sees the faults. Reporting
                        // needs a right that changes stock or equipment; FaultReportService checks
                        // the exact one (taking a replacement out of stock = stock adjust / projects edit).
                        .requestMatchers(HttpMethod.GET, api + "/faults", api + "/faults/**")
                                .hasAnyAuthority(perm(Permission.COMPONENTS_VIEW), perm(Permission.EQUIPMENT_VIEW), perm(Permission.REPORTS_VIEW))
                        .requestMatchers(HttpMethod.POST, api + "/faults", api + "/faults/**")
                                .hasAnyAuthority(perm(Permission.STOCK_ADJUST), perm(Permission.PROJECTS_EDIT),
                                        perm(Permission.COMPONENTS_EDIT), perm(Permission.EQUIPMENT_EDIT))
                        .requestMatchers(api + "/faults", api + "/faults/**").denyAll()

                        // ---- Used components (recording takes parts out of stock) ---------
                        .requestMatchers(HttpMethod.GET, api + "/used-components/**").hasAuthority(perm(Permission.PROJECTS_VIEW))
                        .requestMatchers(HttpMethod.POST, api + "/used-components/**").hasAuthority(perm(Permission.PROJECTS_EDIT))

                        // ---- Reports ------------------------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/reports/**").hasAuthority(perm(Permission.REPORTS_VIEW))
                        // ---- Stock valuation (F19) ---------------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/valuation", api + "/valuation/**").hasAuthority(perm(Permission.REPORTS_VIEW))
                        .requestMatchers(api + "/valuation/**").denyAll()

                        // ---- Purchases & suppliers ----------------------------------------
                        .requestMatchers(HttpMethod.GET, api + "/purchases/**").hasAuthority(perm(Permission.PURCHASES_VIEW))
                        .requestMatchers(api + "/purchases/**", api + "/mobile-capture/**")
                                .hasAuthority(perm(Permission.PURCHASES_EDIT))
                        .requestMatchers(HttpMethod.GET, api + "/suppliers/**").hasAuthority(perm(Permission.SUPPLIERS_VIEW))
                        .requestMatchers(api + "/suppliers/**").hasAuthority(perm(Permission.SUPPLIERS_EDIT))

                        // ---- Book library -------------------------------------------------
                        .requestMatchers(api + "/library/**").hasAuthority(perm(Permission.LIBRARY_ACCESS))

                        // ---- Units of measure (F12): everyone reads them, admins change them --
                        .requestMatchers(HttpMethod.GET, api + "/units").authenticated()

                        // Anything not listed above: administrators only (safe default for
                        // endpoints added later without a rule).
                        .requestMatchers(api + "/**").hasAuthority(perm(Permission.SETTINGS_MANAGE))
                        .anyRequest().authenticated()
                )
                .authenticationProvider(authenticationProvider())
                .addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)
                .addFilterAfter(enforcementFilter, JwtAuthenticationFilter.class);
        return http.build();
    }

    /** The enforcement filter runs inside the security chain only, after the user is known. */
    @Bean
    public org.springframework.boot.web.servlet.FilterRegistrationBean<com.company.inventory.securitycenter.SecurityEnforcementFilter>
            enforcementFilterRegistration(com.company.inventory.securitycenter.SecurityEnforcementFilter filter) {
        var registration = new org.springframework.boot.web.servlet.FilterRegistrationBean<>(filter);
        registration.setEnabled(false);
        return registration;
    }

    private static String perm(Permission p) {
        return p.authority();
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
