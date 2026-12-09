package com.company.inventory.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;

import com.company.inventory.entity.Warehouse;

public interface WarehouseRepository extends JpaRepository<Warehouse, Long> {

    List<Warehouse> findAllByOrderByIsDefaultDescNameAsc();

    boolean existsByCodeIgnoreCase(String code);

    boolean existsByCodeIgnoreCaseAndIdNot(String code, Long id);
}
