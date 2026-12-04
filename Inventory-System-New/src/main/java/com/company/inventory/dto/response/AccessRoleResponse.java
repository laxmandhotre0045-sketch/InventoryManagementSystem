package com.company.inventory.dto.response;

import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class AccessRoleResponse {
    private Long id;
    private String name;
    private String description;
    private List<String> permissions;
    /** Built-in role key (ADMINISTRATOR, STORE_KEEPER, ...) or null for custom roles. */
    private String systemKey;
    private boolean locked;
    private long userCount;

    /** One entry of the permission catalogue the role editor renders. */
    @Data
    @AllArgsConstructor
    public static class PermissionInfo {
        private String name;
        private String module;
        private String action;
        private String description;
    }
}
