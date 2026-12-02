package com.company.inventory.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

import com.company.inventory.entity.StorageRack;

public interface StorageRackRepository extends JpaRepository<StorageRack, Long> {

    Optional<StorageRack> findByCodeIgnoreCase(String code);

    boolean existsByCodeIgnoreCaseAndIdNot(String code, Long id);

    boolean existsByCodeIgnoreCase(String code);

    List<StorageRack> findAllByOrderBySortOrderAscCodeAsc();
}
