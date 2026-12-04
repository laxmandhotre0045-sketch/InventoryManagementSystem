package com.company.inventory.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.company.inventory.entity.Company;

public interface CompanyRepository extends JpaRepository<Company, Long> {
}
