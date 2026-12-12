package com.company.inventory.service;

import java.util.ArrayList;
import java.util.List;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import com.company.inventory.entity.Permission;
import com.company.inventory.entity.Role;
import com.company.inventory.entity.User;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.security.AppUserPrincipal;
import com.company.inventory.security.PermissionResolver;

@Service
public class CustomUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;
    private final PermissionResolver permissionResolver;

    public CustomUserDetailsService(UserRepository userRepository, PermissionResolver permissionResolver) {
        this.userRepository = userRepository;
        this.permissionResolver = permissionResolver;
    }

    @Override
    public UserDetails loadUserByUsername(String email) throws UsernameNotFoundException {
        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found: " + email));

        // A deactivated account is rejected by the DaoAuthenticationProvider,
        // so suspending someone takes effect on their next sign-in attempt.
        // Permissions are read fresh on every request, so a role change applies immediately.
        return new AppUserPrincipal(user.getEmail(), user.getPassword(), user.isEnabled(),
                authoritiesFor(user), user.getCompanyId(), user.currentTokenVersion())
                .withTwoFactor(user.isTwoFactorEnabled());
    }

    /**
     * ROLE_* (owner / legacy level) plus one PERM_* authority per permission. SecurityConfig and
     * {@code @PreAuthorize} check the PERM_* ones; the owner also carries ROLE_ADMIN as before.
     */
    private List<GrantedAuthority> authoritiesFor(User user) {
        List<GrantedAuthority> authorities = new ArrayList<>();
        authorities.add(new SimpleGrantedAuthority("ROLE_" + user.getRole().name()));
        if (user.getRole() == Role.MASTER_ADMIN) {
            authorities.add(new SimpleGrantedAuthority("ROLE_ADMIN"));
        }
        for (Permission p : permissionResolver.effective(user)) {
            authorities.add(new SimpleGrantedAuthority(p.authority()));
        }
        return authorities;
    }
}
