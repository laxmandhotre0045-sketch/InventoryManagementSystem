package com.company.inventory.config;

import org.springframework.boot.CommandLineRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import com.company.inventory.entity.Company;
import com.company.inventory.repository.CompanyRepository;
import com.company.inventory.service.AccessRoleService;
import com.company.inventory.tenant.TenantContext;

/** Makes sure every company has the built-in roles (new built-in roles appear after an upgrade). */
@Component
@Order(31)
public class RoleInitializer implements CommandLineRunner {

    private final CompanyRepository companyRepository;
    private final AccessRoleService roleService;

    public RoleInitializer(CompanyRepository companyRepository, AccessRoleService roleService) {
        this.companyRepository = companyRepository;
        this.roleService = roleService;
    }

    @Override
    public void run(String... args) {
        for (Company company : companyRepository.findAll()) {
            TenantContext.runAs(company.getId(), roleService::ensureSystemRoles);
        }
    }
}
