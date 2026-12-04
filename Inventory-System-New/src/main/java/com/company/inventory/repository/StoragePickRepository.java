package com.company.inventory.repository;

import java.util.Optional;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.company.inventory.entity.StoragePick;

import jakarta.persistence.LockModeType;

public interface StoragePickRepository extends JpaRepository<StoragePick, Long> {

    /**
     * Locking read, so it sees a pick another request committed a moment ago even inside
     * our own transaction (a plain read would use the transaction's older snapshot).
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from StoragePick p where p.clientRequestId = :requestId")
    Optional<StoragePick> findForUpdateByClientRequestId(@Param("requestId") String requestId);

    Page<StoragePick> findAllBy(Pageable pageable);

    /** Picks that took a given part — "who took the last of these?". */
    @Query("select distinct p from StoragePick p join p.lines l where l.componentId = :componentId")
    Page<StoragePick> findByComponentId(@Param("componentId") Long componentId, Pageable pageable);
}
