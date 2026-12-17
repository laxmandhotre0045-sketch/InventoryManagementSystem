package com.company.inventory.service.impl;

import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;

import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.response.DashboardSummaryResponse;
import com.company.inventory.dto.response.LowStockResponse;
import com.company.inventory.dto.response.ProjectSummaryResponse;
import com.company.inventory.dto.response.RecentPurchaseResponse;
import com.company.inventory.dto.response.RecentTransactionResponse;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.Project;
import com.company.inventory.entity.ProjectStatus;
import com.company.inventory.entity.Purchase;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.EquipmentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.ProjectComponentUsageRepository;
import com.company.inventory.repository.ProjectRepository;
import com.company.inventory.repository.PurchaseRepository;
import com.company.inventory.service.DashboardService;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class DashboardServiceImpl implements DashboardService {

    private final EquipmentRepository equipmentRepository ;
    private final ComponentRepository componentRepository;
    private final com.company.inventory.repository.UserRepository userRepository;
    private final ProjectRepository projectRepository;
    private final PurchaseRepository purchaseRepository;
    private final InventoryTransactionRepository transactionRepository;
    private final ProjectComponentUsageRepository projectComponentUsageRepository;
    private final com.company.inventory.repository.PurchaseItemRepository purchaseItemRepository;

    /** ISO code that all monetary values in this system are expressed in. */
    @org.springframework.beans.factory.annotation.Value("${app.currency.code:INR}")
    private String currencyCode;

    @Override
    public DashboardSummaryResponse getDashboardSummary() {
        DashboardSummaryResponse response = new DashboardSummaryResponse();
        response.setTotalEquipment(equipmentRepository.sumQuantity());
        response.setTotalComponents(componentRepository.countNonArchived());
        response.setTotalProjects(projectRepository.count());
        response.setActiveProjects(projectRepository.countByStatus(ProjectStatus.ACTIVE));
        response.setLowStockComponents(componentRepository.countLowStock());
        response.setTotalPurchases(purchaseRepository.count());
        response.setOutOfStockComponents(componentRepository.countOutOfStock());
        response.setTotalAvailableStock(componentRepository.sumTotalAvailableStock());
        response.setPurchasesThisMonth(purchaseRepository.countPurchasesThisMonth());
        // Live valuation: on-hand quantity x the component's own unit price.
        response.setTotalInventoryValue(componentRepository.sumInventoryValue());
        response.setComponentsWithoutPrice(componentRepository.countWithoutUnitPrice());
        response.setCurrencyCode(currencyCode);

        return response;
    }

    @Override
    public List<LowStockResponse> getLowStockComponents() {
        return componentRepository.findLowStock().stream()
                .map(this::toLowStockResponse)
                .collect(Collectors.toList());
    }

    @Override
    public List<RecentPurchaseResponse> getRecentPurchases(int limit) {
        List<Purchase> purchases = purchaseRepository.findAll(PageRequest.of(0, Math.max(1, limit), Sort.by(Sort.Direction.DESC, "purchaseDate")))
                .getContent();
        if (purchases == null || purchases.isEmpty()) {
            return Collections.emptyList();
        }
        return purchases.stream()
                .map(this::toRecentPurchaseResponse)
                .collect(Collectors.toList());
    }

    @Override
    public List<RecentTransactionResponse> getRecentTransactions(int limit) {
        List<InventoryTransaction> transactions = transactionRepository.findAll(PageRequest.of(0, Math.max(1, limit), Sort.by(Sort.Direction.DESC, "transactionDate")))
                .getContent();
        if (transactions == null || transactions.isEmpty()) {
            return Collections.emptyList();
        }
        // createdBy holds an email. Resolve each distinct one to its account name once
        // (a handful of rows, a handful of lookups) so the dashboard can show people.
        java.util.Map<String, String> names = new java.util.HashMap<>();
        transactions.stream().map(InventoryTransaction::getCreatedBy).filter(java.util.Objects::nonNull).distinct()
                .forEach(e -> userRepository.findByEmail(e).ifPresent(u -> names.put(e, u.getUsername())));
        return transactions.stream()
                .map(this::toRecentTransactionResponse)
                .peek(r -> r.setCreatedByName(r.getCreatedBy() == null ? null : names.get(r.getCreatedBy())))
                .collect(Collectors.toList());
    }

    @Override
    public List<ProjectSummaryResponse> getProjectSummary() {
        List<Project> projects = projectRepository.findAll();
        if (projects == null || projects.isEmpty()) {
            return Collections.emptyList();
        }
        return projects.stream()
                .map(this::toProjectSummaryResponse)
                .sorted(Comparator.comparing(ProjectSummaryResponse::getProjectName))
                .collect(Collectors.toList());
    }

    private LowStockResponse toLowStockResponse(ComponentItem item) {
        LowStockResponse response = new LowStockResponse();
        response.setId(item.getId());
        response.setComponentName(item.getComponentName());
        response.setCategory(item.getCategory() != null ? item.getCategory().getName() : null);
        response.setQuantity(item.getQuantity());
        response.setMinimumQuantity(item.getMinimumQuantity());
        response.setLocation(item.getLocation());
        response.setUnit(item.getUnit());
        response.setSupplier(purchaseItemRepository.findLatestSupplierByComponentId(item.getId()));
        // The component's own price is what the valuation uses, so report the same
        // number here rather than a second, possibly different, figure from purchases.
        response.setLastUnitPrice(item.getUnitPrice() != null ? item.getUnitPrice().doubleValue() : null);
        return response;
    }

    private RecentPurchaseResponse toRecentPurchaseResponse(Purchase purchase) {
        RecentPurchaseResponse response = new RecentPurchaseResponse();
        response.setId(purchase.getId());
        response.setSupplierName(purchase.getSupplierName());
        response.setPurchaseDate(purchase.getPurchaseDate());
        response.setTotalAmount(purchase.getTotalAmount() != null ? purchase.getTotalAmount().doubleValue() : 0.0);
        return response;
    }

    private RecentTransactionResponse toRecentTransactionResponse(InventoryTransaction transaction) {
        RecentTransactionResponse response = new RecentTransactionResponse();
        response.setId(transaction.getId());
        response.setTransactionType(transaction.getTransactionType().name());
        response.setTransactionDate(transaction.getTransactionDate());
        response.setQuantity(transaction.getQuantity());
        response.setComponentName(transaction.getComponent() != null ? transaction.getComponent().getComponentName() : null);
        response.setCreatedBy(transaction.getCreatedBy());
        response.setCreatedAt(transaction.getCreatedAt());
        response.setRemarks(transaction.getRemarks());
        return response;
    }

    private ProjectSummaryResponse toProjectSummaryResponse(Project project) {
        ProjectSummaryResponse response = new ProjectSummaryResponse();
        response.setId(project.getId());
        response.setProjectName(project.getProjectName());
        response.setStatus(project.getStatus() != null ? project.getStatus().name() : null);
        response.setTotalComponentUsage(projectComponentUsageRepository.sumQuantityUsedByProjectId(project.getId()));
        return response;
    }
}
