package com.company.inventory.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.company.inventory.entity.AccessRole;

public interface AccessRoleRepository extends JpaRepository<AccessRole, Long> {

    List<AccessRole> findAllByOrderByLockedDescIdAsc();

    Optional<AccessRole> findBySystemKey(String systemKey);

    boolean existsByNameIgnoreCase(String name);
}
