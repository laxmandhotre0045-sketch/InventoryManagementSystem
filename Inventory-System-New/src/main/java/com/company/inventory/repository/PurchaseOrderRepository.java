package com.company.inventory.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import com.company.inventory.entity.PurchaseOrder;

public interface PurchaseOrderRepository extends JpaRepository<PurchaseOrder, Long> {

    @Query("SELECT COALESCE(MAX(p.seq), 0) FROM PurchaseOrder p")
    int maxSeq();

    List<PurchaseOrder> findAllByOrderByIdDesc();
}
