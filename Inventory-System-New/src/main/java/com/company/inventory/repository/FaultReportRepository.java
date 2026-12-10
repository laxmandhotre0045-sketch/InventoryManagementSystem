package com.company.inventory.repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.company.inventory.entity.FaultReport;

import jakarta.persistence.LockModeType;

public interface FaultReportRepository extends JpaRepository<FaultReport, Long>, JpaSpecificationExecutor<FaultReport> {

    Optional<FaultReport> findByClientRequestId(String clientRequestId);

    /** The report, row-locked until the transaction ends (replace / close never race). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select f from FaultReport f where f.id = :id")
    Optional<FaultReport> lockById(@Param("id") Long id);

    List<FaultReport> findByReportedAtGreaterThanEqual(LocalDateTime from);

    long countByStatus(String status);

    Page<FaultReport> findAllBy(Pageable pageable);
}
