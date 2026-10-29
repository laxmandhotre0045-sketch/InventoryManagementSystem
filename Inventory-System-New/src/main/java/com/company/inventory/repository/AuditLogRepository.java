package com.company.inventory.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.company.inventory.entity.AuditLog;

@Repository
public interface AuditLogRepository extends JpaRepository<AuditLog, Long> {

    java.util.List<AuditLog> findByActionOrderByTimestampDesc(String action);

    java.util.List<AuditLog> findByActionIn(java.util.Collection<String> actions);

    java.util.List<AuditLog> findByTimestampBetween(java.time.LocalDateTime from, java.time.LocalDateTime to);

}
