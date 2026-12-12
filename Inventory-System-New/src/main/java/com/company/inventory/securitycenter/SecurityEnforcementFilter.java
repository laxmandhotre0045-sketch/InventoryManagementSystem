package com.company.inventory.securitycenter;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.lang.NonNull;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.company.inventory.config.ApiProperties;
import com.company.inventory.security.AppUserPrincipal;
import com.company.inventory.service.AccountSecurityService;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Runs after the JWT filter on every API call (E4):
 * <ol>
 *   <li>API rate limit — per signed-in person, or per address when signed out (429);</li>
 *   <li>the company's network allow-list (403 IP_NOT_ALLOWED);</li>
 *   <li>forced two-step sign-in: until it is set up, only the sign-in and account-security
 *       endpoints answer (403 TWO_FACTOR_REQUIRED).</li>
 * </ol>
 */
@Component
public class SecurityEnforcementFilter extends OncePerRequestFilter {

    private final SecurityPolicyService policies;
    private final ApiProperties api;

    @Value("${app.rate-limit.user-per-minute:600}")
    private int userPerMinute;

    @Value("${app.rate-limit.ip-per-minute:240}")
    private int ipPerMinute;

    private final Map<String, long[]> windows = new ConcurrentHashMap<>();
    private final AtomicInteger calls = new AtomicInteger();

    public SecurityEnforcementFilter(SecurityPolicyService policies, ApiProperties api) {
        this.policies = policies;
        this.api = api;
    }

    @Override
    protected boolean shouldNotFilter(@NonNull HttpServletRequest request) {
        String path = request.getRequestURI().substring(request.getContextPath().length());
        return !path.startsWith(api.getPrefix()) || "OPTIONS".equals(request.getMethod());
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request, @NonNull HttpServletResponse response,
                                    @NonNull FilterChain chain) throws ServletException, IOException {
        String path = request.getRequestURI().substring(request.getContextPath().length() + api.getPrefix().length());
        // API answers are JSON: nothing in them should ever run, be framed or leak a referrer.
        response.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
        response.setHeader("Referrer-Policy", "no-referrer");
        response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        String ip = AccountSecurityService.clientIp(request);
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        AppUserPrincipal user = auth != null && auth.getPrincipal() instanceof AppUserPrincipal p ? p : null;

        // 1. rate limit
        String key = user != null ? "u:" + user.getUsername() : "ip:" + ip;
        int limit = user != null ? userPerMinute : ipPerMinute;
        if (!allow(key, limit)) {
            response.setHeader("Retry-After", "60");
            write(response, 429, "RATE_LIMITED", "Too many requests. Please wait a minute and try again.");
            return;
        }
        if (user != null && user.getCompanyId() != null) {
            // 2. network allow-list
            if (!policies.ipAllowed(user.getCompanyId(), ip)) {
                write(response, 403, "IP_NOT_ALLOWED",
                        "Your company only allows access from approved networks, and " + ip + " is not one of them.");
                return;
            }
            // 3. forced two-step sign-in
            if (!user.isTwoFactorEnabled() && policies.policy(user.getCompanyId()).requireTwoFactor() && !openWithout2fa(path, request.getMethod())) {
                write(response, 403, "TWO_FACTOR_REQUIRED",
                        "Your company requires two-step sign-in. Set it up in My account → Security to continue.");
                return;
            }
        }
        chain.doFilter(request, response);
    }

    /** What someone who still has to set up two-step sign-in may use. */
    private static boolean openWithout2fa(String path, String method) {
        if (path.startsWith("/auth/")) return true;
        boolean get = "GET".equals(method);
        return get && (path.equals("/settings") || path.equals("/company/logo") || path.equals("/billing")
                || path.equals("/company") || path.startsWith("/notifications"));
    }

    private boolean allow(String key, int limit) {
        long minute = System.currentTimeMillis() / 60_000;
        if (calls.incrementAndGet() % 5_000 == 0) windows.entrySet().removeIf(e -> e.getValue()[0] < minute);
        long[] w = windows.computeIfAbsent(key, k -> new long[] {minute, 0});
        synchronized (w) {
            if (w[0] != minute) {
                w[0] = minute;
                w[1] = 0;
            }
            return ++w[1] <= limit;
        }
    }

    private static void write(HttpServletResponse response, int status, String code, String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write("{\"success\":false,\"code\":\"" + code + "\",\"message\":\"" + message.replace("\"", "'") + "\"}");
    }
}
