package com.company.inventory.security;

import java.util.Collection;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.User;

/** The signed-in account, plus the company it belongs to. */
public class AppUserPrincipal extends User {

    private final Long companyId;

    public AppUserPrincipal(String email, String password, boolean enabled,
                            Collection<? extends GrantedAuthority> authorities, Long companyId) {
        super(email, password, enabled, true, true, true, authorities);
        this.companyId = companyId;
    }

    public Long getCompanyId() {
        return companyId;
    }
}
