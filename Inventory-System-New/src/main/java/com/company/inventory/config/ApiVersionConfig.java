package com.company.inventory.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerTypePredicate;
import org.springframework.web.servlet.config.annotation.PathMatchConfigurer;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Applies the central API prefix (e.g. "/api/v1") to every controller in the
 * {@code com.company.inventory.controller} package.
 *
 * Controllers declare only their resource path (e.g. @RequestMapping("/equipment"));
 * the version prefix is added here from {@link ApiProperties}, so bumping the version
 * in one place re-maps all endpoints. Swagger/OpenAPI routes are in other packages
 * and are intentionally left un-prefixed.
 */
@Configuration
public class ApiVersionConfig implements WebMvcConfigurer {

    private static final String CONTROLLER_BASE_PACKAGE = "com.company.inventory.controller";

    private final ApiProperties apiProperties;
    private final com.company.inventory.modules.ModuleGuard moduleGuard;

    public ApiVersionConfig(ApiProperties apiProperties, com.company.inventory.modules.ModuleGuard moduleGuard) {
        this.apiProperties = apiProperties;
        this.moduleGuard = moduleGuard;
    }

    /** Switched-off modules (F6) are refused before any controller runs. */
    @Override
    public void addInterceptors(org.springframework.web.servlet.config.annotation.InterceptorRegistry registry) {
        registry.addInterceptor(moduleGuard);
    }

    @Override
    public void configurePathMatch(PathMatchConfigurer configurer) {
        configurer.addPathPrefix(
                apiProperties.getPrefix(),
                HandlerTypePredicate.forBasePackage(CONTROLLER_BASE_PACKAGE));
    }
}
