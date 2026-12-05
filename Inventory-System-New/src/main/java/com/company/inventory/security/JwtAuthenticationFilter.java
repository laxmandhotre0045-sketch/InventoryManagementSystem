package com.company.inventory.security;

import java.io.IOException;
import java.util.List;

import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.web.authentication.WebAuthenticationDetailsSource;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;

@Slf4j
@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {

    private final JwtService jwtService;
    private final UserDetailsService userDetailsService;
    private final com.company.inventory.config.ApiProperties apiProperties;

    public JwtAuthenticationFilter(JwtService jwtService,
                                   UserDetailsService userDetailsService,
                                   com.company.inventory.config.ApiProperties apiProperties) {
        this.jwtService = jwtService;
        this.userDetailsService = userDetailsService;
        this.apiProperties = apiProperties;
    }

    @Override
    protected boolean shouldNotFilter(@NonNull HttpServletRequest request) {
        String path = request.getServletPath();
        return path.equals(apiProperties.getPrefix() + "/auth/login")
                || path.equals(apiProperties.getPrefix() + "/auth/signup")
                || path.equals(apiProperties.getPrefix() + "/auth/login/2fa")
                || path.equals(apiProperties.getPrefix() + "/auth/forgot-password")
                || path.equals(apiProperties.getPrefix() + "/auth/reset-password")
                || path.startsWith("/swagger-ui")
                || path.equals("/swagger-ui.html")
                || path.startsWith("/v3/api-docs")
                || path.startsWith("/swagger-resources")
                || path.startsWith("/webjars");
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain)
            throws ServletException, IOException {

        final String authHeader = request.getHeader("Authorization");

        if (authHeader == null || !authHeader.startsWith("Bearer ")) {
            filterChain.doFilter(request, response);
            return;
        }

        final String jwt = authHeader.substring(7);

        try {
            final io.jsonwebtoken.Claims claims = jwtService.parse(jwt);
            final String email = claims.getSubject();

            // Challenge tokens (two-step sign-in) only prove the password; they are not sessions.
            if (email != null && claims.get(JwtService.PURPOSE) == null
                    && SecurityContextHolder.getContext().getAuthentication() == null) {
                UserDetails userDetails = userDetailsService.loadUserByUsername(email);

                // Deactivated accounts and tokens from before "sign out everywhere" (or a
                // password change) are rejected straight away, not at token expiry.
                boolean current = !(userDetails instanceof AppUserPrincipal p)
                        || p.getTokenVersion() == JwtService.tokenVersionOf(claims);

                if (userDetails.isEnabled() && current
                        && email.equals(userDetails.getUsername())) {
                    UsernamePasswordAuthenticationToken authToken =
                            new UsernamePasswordAuthenticationToken(
                                    userDetails,
                                    null,
                                    userDetails.getAuthorities()
                            );

                    authToken.setDetails(new WebAuthenticationDetailsSource().buildDetails(request));
                    SecurityContextHolder.getContext().setAuthentication(authToken);
                    // Every query in this request is now limited to the user's company.
                    if (userDetails instanceof AppUserPrincipal principal && principal.getCompanyId() != null) {
                        com.company.inventory.tenant.TenantContext.set(principal.getCompanyId());
                    }
                }
            }
        } catch (Exception ex) {
            log.debug("JWT authentication failed: {}", ex.getMessage());
            SecurityContextHolder.clearContext();
        }

        filterChain.doFilter(request, response);
    }
}
