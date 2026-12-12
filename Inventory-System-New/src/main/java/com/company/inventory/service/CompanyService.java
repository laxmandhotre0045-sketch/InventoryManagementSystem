package com.company.inventory.service;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import com.company.inventory.dto.request.SignupRequest;
import com.company.inventory.dto.response.CompanyResponse;
import com.company.inventory.entity.Company;
import com.company.inventory.entity.Role;
import com.company.inventory.entity.User;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.AppSettingRepository;
import com.company.inventory.repository.CompanyRepository;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.tenant.TenantContext;

import lombok.extern.slf4j.Slf4j;

/** Company sign-up and the signed-in user's own company profile. */
@Slf4j
@Service
public class CompanyService {

    public static final String NAME_SETTING = "company.name";

    private final CompanyRepository companyRepository;
    private final UserRepository userRepository;
    private final AppSettingRepository settingRepository;
    private final PasswordEncoder passwordEncoder;
    private final CompanyProvisioner provisioner;

    public CompanyService(CompanyRepository companyRepository, UserRepository userRepository,
                          AppSettingRepository settingRepository, PasswordEncoder passwordEncoder,
                          CompanyProvisioner provisioner) {
        this.companyRepository = companyRepository;
        this.userRepository = userRepository;
        this.settingRepository = settingRepository;
        this.passwordEncoder = passwordEncoder;
        this.provisioner = provisioner;
    }

    /**
     * Creates a company, its owner (MASTER_ADMIN) and its starting data. Returns the owner.
     * The owner manages the company's other accounts exactly like the original system owner.
     */
    public User signup(SignupRequest request) {
        String email = request.getEmail().trim().toLowerCase();
        if (userRepository.existsByEmail(email)) {
            throw new IllegalArgumentException("An account with this email already exists. Sign in instead.");
        }
        String companyName = clean(request.getCompanyName());
        var weak = com.company.inventory.securitycenter.SecurityPolicyService.problems(
                com.company.inventory.securitycenter.SecurityPolicyService.Policy.DEFAULT, request.getPassword(), email);
        if (!weak.isEmpty()) throw new IllegalArgumentException("Password " + String.join(", ", weak) + ".");

        Company company = companyRepository.save(Company.builder().name(companyName).active(Boolean.TRUE).build());
        User owner = userRepository.save(User.builder()
                .username(freeUsername(clean(request.getName())))
                .email(email)
                .password(passwordEncoder.encode(request.getPassword()))
                .role(Role.MASTER_ADMIN)
                .companyId(company.getId())
                .active(Boolean.TRUE)
                .build());
        provisioner.provision(company.getId(), companyName, email);
        log.info("New company #{} '{}' signed up by {}", company.getId(), companyName, email);
        return owner;
    }

    public CompanyResponse current() {
        long id = TenantContext.current();
        Company c = companyRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Company not found"));
        return CompanyResponse.builder()
                .id(c.getId())
                .name(c.getName())
                .createdAt(c.getCreatedAt())
                .userCount(userRepository.countByCompanyId(id))
                .industry(c.getIndustry())
                .onboarded(c.getOnboardedAt() != null)
                .build();
    }

    /** True once the company finished or skipped the setup wizard. */
    public boolean isOnboarded(Long companyId) {
        return companyId == null || companyRepository.findById(companyId).map(c -> c.getOnboardedAt() != null).orElse(true);
    }

    public String nameOf(Long companyId) {
        return companyId == null ? null : companyRepository.findById(companyId).map(Company::getName).orElse(null);
    }

    /** Renames the current company; keeps the "Company Name" setting in step. */
    public CompanyResponse rename(String newName, String actingUser) {
        String name = clean(newName);
        if (name.length() < 2 || name.length() > 160) {
            throw new IllegalArgumentException("Company name must be 2–160 characters");
        }
        syncName(name);
        settingRepository.findBySettingKey(NAME_SETTING).ifPresent(s -> {
            s.setSettingValue(name);
            s.setUpdatedBy(actingUser);
            settingRepository.save(s);
        });
        return current();
    }

    /** Called when the "Company Name" setting changes, so the header shows the new name. */
    public void syncName(String name) {
        if (name == null || name.isBlank()) {
            return;
        }
        companyRepository.findById(TenantContext.current()).ifPresent(c -> {
            c.setName(clean(name));
            companyRepository.save(c);
        });
    }

    private String freeUsername(String preferred) {
        String base = preferred.length() > 70 ? preferred.substring(0, 70) : preferred;
        if (!userRepository.existsByUsername(base)) {
            return base;
        }
        for (int i = 2; i < 1000; i++) {
            if (!userRepository.existsByUsername(base + " " + i)) {
                return base + " " + i;
            }
        }
        return base + " " + System.currentTimeMillis();
    }

    private static String clean(String s) {
        return s == null ? "" : s.trim().replaceAll("\\s+", " ");
    }
}
