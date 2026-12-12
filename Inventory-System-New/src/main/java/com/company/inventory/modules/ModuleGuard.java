package com.company.inventory.modules;

import java.io.IOException;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;

import com.company.inventory.config.ApiProperties;
import com.company.inventory.tenant.TenantContext;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * Refuses API calls into a module the company has switched off (F6). Runs after security, so
 * the company is known; requests outside any company (sign-in, public capture links before the
 * session resolves) pass straight through.
 */
@Component
public class ModuleGuard implements HandlerInterceptor {

    private final ModuleService modules;
    private final ApiProperties api;
    private final com.company.inventory.billing.BillingService billing;

    public ModuleGuard(ModuleService modules, ApiProperties api, com.company.inventory.billing.BillingService billing) {
        this.modules = modules;
        this.api = api;
        this.billing = billing;
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        if (TenantContext.current() == TenantContext.NO_COMPANY) return true;
        String path = request.getRequestURI().substring(request.getContextPath().length());
        String prefix = api.getPrefix();
        if (!path.startsWith(prefix)) return true;
        AppModule module = AppModule.forRequest(path.substring(prefix.length()), request.getMethod());
        if (module == null) return true;
        if (!billing.moduleInPlan(module)) {
            com.company.inventory.billing.Plan needed = com.company.inventory.billing.Plan.cheapestWith(module);
            response.setStatus(HttpStatus.PAYMENT_REQUIRED.value());
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding("UTF-8");
            response.getWriter().write("{\"success\":false,\"code\":\"PLAN_MODULE\",\"module\":\"" + module.name()
                    + "\",\"plan\":\"" + needed.name() + "\",\"message\":\"" + module.label() + " is part of the "
                    + needed.label() + " plan. Upgrade in Settings \\u2192 Plan & billing to use it.\"}");
            return false;
        }
        if (modules.isEnabled(module)) return true;

        response.setStatus(HttpStatus.FORBIDDEN.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write("{\"success\":false,\"code\":\"MODULE_OFF\",\"module\":\"" + module.name()
                + "\",\"message\":\"" + module.label() + " is switched off for your company. "
                + "An admin can turn it on in Settings \\u2192 Modules.\"}");
        return false;
    }
}
