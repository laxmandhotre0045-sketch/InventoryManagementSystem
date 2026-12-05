package com.company.inventory.service;

import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.springframework.stereotype.Component;

import com.company.inventory.config.ComponentCategoryMigrationRunner;
import com.company.inventory.config.SettingsInitializer;
import com.company.inventory.entity.ComponentCategory;
import com.company.inventory.repository.ComponentCategoryRepository;
import com.company.inventory.tenant.TenantContext;

import jakarta.annotation.PreDestroy;

/**
 * Gives a newly created company its starting data: default settings (with its own name and
 * contact email filled in) and the starter component categories.
 *
 * <p>The work runs on a separate worker thread. A web request already has an EntityManager
 * open for the caller's company (open-in-view), and Hibernate fixes a session's company when
 * it opens — so seeding on the request thread would write into the wrong company. The worker
 * has no open session, so each repository call opens a fresh one for the new company.</p>
 */
@Component
public class CompanyProvisioner {

    private final SettingsInitializer settingsInitializer;
    private final ComponentCategoryRepository categoryRepository;
    private final AccessRoleService roleService;
    private final WarehouseDirectory warehouses;
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "company-provisioner");
        t.setDaemon(true);
        return t;
    });

    public CompanyProvisioner(SettingsInitializer settingsInitializer, ComponentCategoryRepository categoryRepository,
                              AccessRoleService roleService, WarehouseDirectory warehouses) {
        this.warehouses = warehouses;
        this.roleService = roleService;
        this.settingsInitializer = settingsInitializer;
        this.categoryRepository = categoryRepository;
    }

    public void provision(long companyId, String companyName, String contactEmail) {
        Map<String, String> initial = Map.of(
                "company.name", companyName,
                "company.email", contactEmail == null ? "" : contactEmail,
                "company.phone", "",
                "company.website", "");
        try {
            worker.submit(() -> TenantContext.runAs(companyId, () -> {
                settingsInitializer.seed(initial);
                roleService.ensureSystemRoles();
                warehouses.defaultId(companyId);
                if (categoryRepository.count() == 0) {
                    for (String name : ComponentCategoryMigrationRunner.STARTER_CATEGORIES) {
                        categoryRepository.save(ComponentCategory.builder().name(name).build());
                    }
                }
            })).get();
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Company setup was interrupted", ex);
        } catch (ExecutionException ex) {
            throw new IllegalStateException("Could not prepare the new company's starting data", ex.getCause());
        }
    }

    @PreDestroy
    void shutdown() {
        worker.shutdown();
    }
}
