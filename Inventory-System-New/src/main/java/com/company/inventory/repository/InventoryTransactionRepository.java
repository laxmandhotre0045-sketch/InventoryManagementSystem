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
}
