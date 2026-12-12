package com.company.inventory.service.impl;

import java.util.List;
import java.util.stream.Collectors;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.request.CreateUserRequest;
import com.company.inventory.dto.request.UpdateUserRequest;
import com.company.inventory.dto.response.UserResponse;
import com.company.inventory.entity.Role;
import com.company.inventory.entity.User;
import com.company.inventory.exception.ResourceInUseException;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.service.UserService;
import com.company.inventory.tenant.TenantContext;
import com.company.inventory.entity.AccessRole;
import com.company.inventory.entity.SystemRole;
import com.company.inventory.security.PermissionResolver;
import com.company.inventory.service.AccessRoleService;

@Service
@Transactional
public class UserServiceImpl implements UserService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    /** Plan limits (F7); null only in unit tests that build this class by hand. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.billing.BillingService billing;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.company.inventory.securitycenter.SecurityPolicyService passwordPolicy;
    private final AccessRoleService roleService;
    private final PermissionResolver permissionResolver;
    private final com.company.inventory.service.AccountSecurityService accountSecurity;

    public UserServiceImpl(UserRepository userRepository, PasswordEncoder passwordEncoder,
                           AccessRoleService roleService, PermissionResolver permissionResolver,
                           com.company.inventory.service.AccountSecurityService accountSecurity) {
        this.accountSecurity = accountSecurity;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.roleService = roleService;
        this.permissionResolver = permissionResolver;
    }

    /**
     * The company role to give an account: the chosen role id, or — for older clients that
     * still send ADMIN / USER — the matching built-in role.
     */
    private AccessRole resolveRole(Long accessRoleId, Role legacyRole) {
        if (accessRoleId != null) {
            return roleService.require(accessRoleId);
        }
        if (legacyRole == null) {
            throw new IllegalArgumentException("Choose a role for this user");
        }
        rejectMasterAdminRole(legacyRole);
        return roleService.systemRole(SystemRole.forLegacy(legacyRole));
    }

    /** Keeps the legacy ADMIN/USER column meaningful for older code paths and reports. */
    private static Role legacyFor(AccessRole role) {
        return SystemRole.ADMINISTRATOR.name().equals(role.getSystemKey()) ? Role.ADMIN : Role.USER;
    }

    @Override
    @Transactional(readOnly = true)
    public List<UserResponse> list() {
        return userRepository.findAllByCompanyId(TenantContext.current()).stream()
                .sorted((a, b) -> {
                    // Master admin first, then admins, then by id — the owner account
                    // should always be the first row in the management table.
                    int byRole = Integer.compare(a.getRole().ordinal(), b.getRole().ordinal());
                    return byRole != 0 ? byRole : Long.compare(a.getId(), b.getId());
                })
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Override
    public UserResponse create(CreateUserRequest request) {
        if (billing != null) billing.requireRoom(com.company.inventory.billing.Metric.USERS, 1);
        if (passwordPolicy != null) {
            passwordPolicy.checkPassword(com.company.inventory.tenant.TenantContext.current(), request.getPassword(), request.getEmail());
        }
        AccessRole accessRole = resolveRole(request.getAccessRoleId(), request.getRole());

        String email = request.getEmail().trim().toLowerCase();
        if (userRepository.existsByEmail(email)) {
            throw new IllegalArgumentException("A user with email '" + email + "' already exists");
        }
        String username = request.getUsername().trim();
        if (userRepository.existsByUsername(username)) {
            throw new IllegalArgumentException("A user with name '" + username + "' already exists");
        }
        User user = User.builder()
                .username(username)
                .email(email)
                .password(passwordEncoder.encode(request.getPassword()))
                .role(legacyFor(accessRole))
                .accessRoleId(accessRole.getId())
                .companyId(TenantContext.current())
                .active(Boolean.TRUE)
                .build();
        return toResponse(userRepository.save(user));
    }

    @Override
    public UserResponse update(Long id, UpdateUserRequest request, String actingEmail) {
        User user = require(id);
        // The owner account may edit its own name/email, but nobody else can touch it,
        // and its role can never move away from MASTER_ADMIN. Note the role check is
        // split: the owner legitimately submits its own current role back, so a blanket
        // "MASTER_ADMIN is never accepted" rule would block the owner editing itself.
        if (user.getRole() == Role.MASTER_ADMIN) {
            requireSelf(user, actingEmail, "The master admin account can only be edited by itself");
            if ((request.getRole() != null && request.getRole() != Role.MASTER_ADMIN)
                    || request.getAccessRoleId() != null) {
                throw new ResourceInUseException("The owner's role cannot be changed");
            }
        }
        AccessRole accessRole = user.getRole() == Role.MASTER_ADMIN
                ? null : resolveRole(request.getAccessRoleId(), request.getRole());

        String email = request.getEmail().trim().toLowerCase();
        if (!email.equalsIgnoreCase(user.getEmail()) && userRepository.existsByEmail(email)) {
            throw new IllegalArgumentException("A user with email '" + email + "' already exists");
        }
        String username = request.getUsername().trim();
        if (!username.equalsIgnoreCase(user.getUsername()) && userRepository.existsByUsername(username)) {
            throw new IllegalArgumentException("A user with name '" + username + "' already exists");
        }

        if (accessRole != null) {
            guardLastAdmin(user, legacyFor(accessRole));
            user.setRole(legacyFor(accessRole));
            user.setAccessRoleId(accessRole.getId());
        }
        user.setUsername(username);
        user.setEmail(email);
        return toResponse(userRepository.save(user));
    }

    @Override
    public UserResponse updateRole(Long id, Role role, String actingEmail) {
        User user = require(id);
        rejectMasterAdminRole(role);
        if (user.getRole() == Role.MASTER_ADMIN) {
            throw new ResourceInUseException("The master admin role cannot be changed");
        }
        guardLastAdmin(user, role);
        user.setRole(role);
        user.setAccessRoleId(roleService.systemRole(SystemRole.forLegacy(role)).getId());
        return toResponse(userRepository.save(user));
    }

    @Override
    public UserResponse setActive(Long id, boolean active, String actingEmail) {
        User user = require(id);
        if (user.getRole() == Role.MASTER_ADMIN) {
            throw new ResourceInUseException("The master admin account cannot be deactivated");
        }
        if (!active && isSelf(user, actingEmail)) {
            throw new ResourceInUseException("You cannot deactivate your own account");
        }
        user.setActive(active);
        return toResponse(userRepository.save(user));
    }

    @Override
    public void resetPassword(Long id, String newPassword, String actingEmail) {
        User user = require(id);
        guardOwnerAccount(user, actingEmail);
        accountSecurity.setPassword(user, newPassword);
        userRepository.save(user);
    }

    @Override
    public com.company.inventory.dto.AccountSecurityDtos.ResetLinkResponse resetLink(Long id, String actingEmail) {
        User user = require(id);
        guardOwnerAccount(user, actingEmail);
        if (!user.isEnabled()) {
            throw new ResourceInUseException("Activate this account before sending a reset link");
        }
        return accountSecurity.issueResetToken(user);
    }

    @Override
    public void resetTwoFactor(Long id, String actingEmail) {
        User user = require(id);
        guardOwnerAccount(user, actingEmail);
        accountSecurity.clearTwoFactorByAdmin(user);
    }

    /** Nobody else may take over the owner account through a password or 2FA reset. */
    private void guardOwnerAccount(User user, String actingEmail) {
        if (user.getRole() == Role.MASTER_ADMIN && !isSelf(user, actingEmail)) {
            throw new ResourceInUseException("Only the owner can change the owner's sign-in settings");
        }
    }

    @Override
    public void delete(Long id, String currentUsernameOrEmail) {
        User user = require(id);
        if (user.getRole() == Role.MASTER_ADMIN) {
            throw new ResourceInUseException("The master admin account cannot be deleted");
        }
        if (isSelf(user, currentUsernameOrEmail)) {
            throw new ResourceInUseException("You cannot delete your own account");
        }
        userRepository.delete(user);
    }

    // ---- invariants ---------------------------------------------------------

    /**
     * MASTER_ADMIN is never assignable through the API — not on create, not on edit.
     * That is what stops a second owner appearing and stops anyone promoting themselves;
     * the single master admin is established once, at bootstrap, by DataInitializer.
     */
    private void rejectMasterAdminRole(Role role) {
        if (role == Role.MASTER_ADMIN) {
            throw new ResourceInUseException(
                    "The master admin role cannot be assigned. There is exactly one master admin.");
        }
    }

    /** Keeps at least one account able to administer the system. */
    private void guardLastAdmin(User user, Role newRole) {
        if (user.getRole() == Role.ADMIN && newRole != Role.ADMIN
                && userRepository.countByRoleAndCompanyId(Role.ADMIN, TenantContext.current()) <= 1
                && !userRepository.existsByRoleAndCompanyId(Role.MASTER_ADMIN, TenantContext.current())) {
            throw new ResourceInUseException("Cannot change the role of the last remaining administrator");
        }
    }

    private User require(Long id) {
        return userRepository.findByIdAndCompanyId(id, TenantContext.current())
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id " + id));
    }

    private boolean isSelf(User user, String usernameOrEmail) {
        return usernameOrEmail != null
                && (usernameOrEmail.equalsIgnoreCase(user.getEmail())
                    || usernameOrEmail.equalsIgnoreCase(user.getUsername()));
    }

    private void requireSelf(User user, String actingEmail, String message) {
        if (!isSelf(user, actingEmail)) {
            throw new ResourceInUseException(message);
        }
    }

    private UserResponse toResponse(User u) {
        return UserResponse.builder()
                .id(u.getId())
                .username(u.getUsername())
                .email(u.getEmail())
                .role(u.getRole())
                .accessRoleId(u.getAccessRoleId())
                .roleName(permissionResolver.roleName(u))
                .active(u.isEnabled())
                .masterAdmin(u.getRole() == Role.MASTER_ADMIN)
                .twoFactorEnabled(u.isTwoFactorEnabled())
                .createdAt(u.getCreatedAt())
                .build();
    }
}
