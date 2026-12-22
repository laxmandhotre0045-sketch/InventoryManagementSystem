package com.company.inventory.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.company.inventory.entity.BomUsageBatch;

public interface BomUsageBatchRepository extends JpaRepository<BomUsageBatch, Long> {

    Optional<BomUsageBatch> findByClientRequestId(String clientRequestId);
}
