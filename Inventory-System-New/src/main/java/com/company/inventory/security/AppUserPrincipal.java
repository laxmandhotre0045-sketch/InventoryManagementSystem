package com.company.inventory.security;

import java.util.Collection;

import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.User;

/** The signed-in account, plus the company it belongs to and its current token version. */
public class AppUserPrincipal extends User {

    private final Long companyId;
    private final int tokenVersion;
    private boolean twoFactorEnabled;

    public AppUserPrincipal(String email, String password, boolean enabled,
                            Collection<? extends GrantedAuthority> authorities, Long companyId) {
        this(email, password, enabled, authorities, companyId, 0);
    }

    public AppUserPrincipal(String email, String password, boolean enabled,
                            Collection<? extends GrantedAuthority> authorities, Long companyId,
                            int tokenVersion) {
        super(email, password, enabled, true, true, true, authorities);
        this.companyId = companyId;
        this.tokenVersion = tokenVersion;
    }

    public Long getCompanyId() {
        return companyId;
    }

    public int getTokenVersion() {
        return tokenVersion;
    }

    public boolean isTwoFactorEnabled() {
        return twoFactorEnabled;
    }

    public AppUserPrincipal withTwoFactor(boolean enabled) {
        this.twoFactorEnabled = enabled;
        return this;
    }
}
