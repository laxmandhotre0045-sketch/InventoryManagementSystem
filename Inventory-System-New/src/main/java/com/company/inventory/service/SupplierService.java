package com.company.inventory.service;

import java.util.List;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.SupplierDto;
import com.company.inventory.entity.Supplier;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.mapper.SupplierMapper;
import com.company.inventory.repository.SupplierRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class SupplierService {

    private final SupplierRepository supplierRepository;
    private final SupplierMapper supplierMapper;

    /** Custom fields (F8); null only in unit tests that build this class by hand. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.customfields.CustomFieldService customFields;

    @Transactional(readOnly = true)
    public List<SupplierDto> getAllSuppliers() {
        List<SupplierDto> out = supplierRepository.findAll().stream()
                .map(supplierMapper::toDto)
                .collect(Collectors.toList());
        if (customFields != null && !out.isEmpty()) {
            var values = customFields.valuesFor("SUPPLIER", out.stream().map(SupplierDto::getId).toList());
            out.forEach(d -> d.setCustomFields(values.getOrDefault(d.getId(), java.util.Map.of())));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public SupplierDto getSupplierById(Long id) {
        Supplier supplier = supplierRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Supplier not found with id: " + id));
        SupplierDto dto = supplierMapper.toDto(supplier);
        if (customFields != null) dto.setCustomFields(customFields.valuesOf("SUPPLIER", supplier.getId()));
        return dto;
    }

    @Transactional
    public SupplierDto createSupplier(SupplierDto supplierDto) {
        Supplier supplier = supplierMapper.toEntity(supplierDto);
        supplier = supplierRepository.save(supplier);
        SupplierDto dto = supplierMapper.toDto(supplier);
        if (customFields != null) dto.setCustomFields(customFields.save("SUPPLIER", supplier.getId(), supplierDto.getCustomFields(), true));
        return dto;
    }

    @Transactional
    public SupplierDto updateSupplier(Long id, SupplierDto supplierDto) {
        Supplier existing = supplierRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Supplier not found with id: " + id));
        
        existing.setSupplierName(supplierDto.getSupplierName());
        existing.setContactPerson(supplierDto.getContactPerson());
        existing.setPhone(supplierDto.getPhone());
        existing.setEmail(supplierDto.getEmail());
        existing.setAddress(supplierDto.getAddress());
        existing.setTaxNumber(supplierDto.getTaxNumber());
        existing.setStatus(supplierDto.getStatus());
        existing.setNotes(supplierDto.getNotes());
        
        existing = supplierRepository.save(existing);
        SupplierDto dto = supplierMapper.toDto(existing);
        if (customFields != null) dto.setCustomFields(customFields.save("SUPPLIER", existing.getId(), supplierDto.getCustomFields(), false));
        return dto;
    }

    @Transactional
    public void deleteSupplier(Long id) {
        Supplier existing = supplierRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Supplier not found with id: " + id));
        
        existing.setStatus("ARCHIVED");
        supplierRepository.save(existing);
    }
}
