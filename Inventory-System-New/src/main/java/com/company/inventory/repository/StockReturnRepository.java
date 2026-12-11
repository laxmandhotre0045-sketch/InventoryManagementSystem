package com.company.inventory.repository;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import com.company.inventory.entity.StockReturn;

public interface StockReturnRepository extends JpaRepository<StockReturn, Long> {

    @Query("SELECT COALESCE(MAX(s.seq), 0) FROM StockReturn s")
    int maxSeq();

    List<StockReturn> findAllByOrderByIdDesc();
}
