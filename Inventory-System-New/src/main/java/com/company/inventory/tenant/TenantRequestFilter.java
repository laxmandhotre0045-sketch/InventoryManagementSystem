package com.company.inventory.tenant;

import java.io.IOException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import com.company.inventory.service.MobileCaptureService;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Runs before everything else on every request: starts the request as "no company", so
 * nothing is visible unless the JWT filter later identifies the signed-in user's company,
 * and always clears the context afterwards so a pooled thread never carries a company into
 * the next request.
 *
 * <p>The one exception is the phone half of mobile invoice capture: the phone is not signed in,
 * so its company is the one that created the capture session (the unguessable session id is
 * the credential, as before).</p>
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class TenantRequestFilter extends OncePerRequestFilter {

    private static final Pattern MOBILE_CAPTURE = Pattern.compile(".*/mobile-capture/([A-Za-z0-9]+)/(upload|status)$");

    private final MobileCaptureService mobileCaptureService;

    public TenantRequestFilter(MobileCaptureService mobileCaptureService) {
        this.mobileCaptureService = mobileCaptureService;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain chain) throws ServletException, IOException {
        TenantContext.set(TenantContext.NO_COMPANY);
        Matcher m = MOBILE_CAPTURE.matcher(request.getRequestURI());
        if (m.matches()) {
            Long companyId = mobileCaptureService.companyOf(m.group(1));
            if (companyId != null) {
                TenantContext.set(companyId);
            }
        }
        try {
            chain.doFilter(request, response);
        } finally {
            TenantContext.clear();
        }
    }
}
