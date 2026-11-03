package com.company.inventory.repository;

import com.company.inventory.entity.InventoryTransaction;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InventoryTransactionRepository extends JpaRepository<InventoryTransaction, Long> {

    Page<InventoryTransaction> findByComponentId(Long componentId, Pageable pageable);


    boolean existsByComponentId(Long componentId);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "component")
    java.util.List<InventoryTransaction> findByCreatedAtBetween(java.time.LocalDateTime from, java.time.LocalDateTime to);

    /** Stock-outs whose remarks start with the given text (components recorded as used without a project). */
    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = { "component", "component.category" })
    java.util.List<InventoryTransaction> findByTransactionTypeAndRemarksStartingWith(
            com.company.inventory.entity.TransactionType type, String prefix);
}
