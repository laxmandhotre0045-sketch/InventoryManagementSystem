package com.company.inventory.repository;

import com.company.inventory.entity.Role;
import com.company.inventory.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface UserRepository extends JpaRepository<User, Long> {
    Optional<User> findByEmail(String email);
    Optional<User> findByUsername(String username);
    boolean existsByEmail(String email);
    boolean existsByUsername(String username);

    Optional<User> findFirstByRole(Role role);
    long countByRole(Role role);
    boolean existsByRole(Role role);

    // Company-scoped variants: users are not tenant-filtered automatically.
    List<User> findAllByCompanyId(Long companyId);
    Optional<User> findByIdAndCompanyId(Long id, Long companyId);
    long countByRoleAndCompanyId(Role role, Long companyId);
    boolean existsByRoleAndCompanyId(Role role, Long companyId);
    long countByCompanyId(Long companyId);
    long countByAccessRoleIdAndCompanyId(Long accessRoleId, Long companyId);
}
