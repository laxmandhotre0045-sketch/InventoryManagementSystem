package com.company.inventory.audit;

import java.lang.reflect.Method;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

import org.hibernate.collection.spi.PersistentCollection;
import org.hibernate.engine.spi.SessionFactoryImplementor;
import org.hibernate.event.service.spi.EventListenerRegistry;
import org.hibernate.event.spi.EventType;
import org.hibernate.event.spi.PostDeleteEvent;
import org.hibernate.event.spi.PostDeleteEventListener;
import org.hibernate.event.spi.PostInsertEvent;
import org.hibernate.event.spi.PostInsertEventListener;
import org.hibernate.event.spi.PostUpdateEvent;
import org.hibernate.event.spi.PostUpdateEventListener;
import org.hibernate.persister.entity.EntityPersister;
import org.hibernate.proxy.HibernateProxy;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import com.company.inventory.entity.TenantScoped;
import com.company.inventory.entity.User;
import com.company.inventory.service.AccountSecurityService;
import com.company.inventory.tenant.TenantContext;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.annotation.PostConstruct;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityManagerFactory;
import lombok.extern.slf4j.Slf4j;

/**
 * The audit log (F10): every record created, changed or deleted through the app is written
 * to {@code audit_logs} with who did it, from where, and field-by-field what changed.
 *
 * <p>Runs as a Hibernate event listener, so new entities are covered without extra code.
 * The row is inserted on the same transaction's connection: a rolled-back change leaves no
 * audit entry. A failure to write the audit row is logged and never breaks the change.</p>
 */
@Slf4j
@Component
public class AuditTrailListener implements PostInsertEventListener, PostUpdateEventListener, PostDeleteEventListener {

    /** Records that are history themselves, or too noisy to be useful here. */
    private static final Set<String> SKIP_ENTITIES = Set.of(
            "AuditLog", "Notification", "InvoiceExtraction", "InventoryTransaction", "StoragePickLine",
            "PurchaseItem", "PurchaseOrderLine");

    /** Bookkeeping fields, and secrets whose values must never be written anywhere. */
    private static final Set<String> SKIP_FIELDS = Set.of(
            "id", "createdAt", "updatedAt", "companyId", "tokenVersion", "totpSecret", "backupCodes",
            "passwordChangedAt", "version");
    /** Changes are recorded, but never their values. */
    private static final Set<String> MASKED_FIELDS = Set.of("password");

    private static final Map<String, String> TYPE_CODES = Map.ofEntries(
            Map.entry("ComponentItem", "COMPONENT"),
            Map.entry("Warehouse", "LOCATION"),
            Map.entry("PurchaseOrder", "PURCHASE_ORDER"),
            Map.entry("StockCount", "STOCK_COUNT"),
            Map.entry("StockReturn", "STOCK_RETURN"),
            Map.entry("ComponentCategory", "CATEGORY"),
            Map.entry("AccessRole", "ROLE"),
            Map.entry("AppSetting", "SETTING"));

    private static final int MAX_VALUE = 200;
    private static final int MAX_FIELDS = 40;

    private final EntityManagerFactory emf;
    private final JdbcTemplate jdbc;
    private final ObjectMapper json = new ObjectMapper();
    private final Map<Class<?>, Optional<Method>> labelGetters = new ConcurrentHashMap<>();

    public AuditTrailListener(EntityManagerFactory emf, JdbcTemplate jdbc) {
        this.emf = emf;
        this.jdbc = jdbc;
    }

    @PostConstruct
    void register() {
        EventListenerRegistry registry = emf.unwrap(SessionFactoryImplementor.class)
                .getServiceRegistry().getService(EventListenerRegistry.class);
        registry.appendListeners(EventType.POST_INSERT, this);
        registry.appendListeners(EventType.POST_UPDATE, this);
        registry.appendListeners(EventType.POST_DELETE, this);
    }

    @Override
    public boolean requiresPostCommitHandling(EntityPersister persister) {
        return false;
    }

    // ---- events ------------------------------------------------------------------------------

    @Override
    public void onPostInsert(PostInsertEvent event) {
        if (skip(event.getEntity())) return;
        List<Map<String, String>> changes = snapshot(event.getPersister(), event.getState(), true);
        write(event.getEntity(), event.getId(), "CREATE", changes, null);
    }

    @Override
    public void onPostUpdate(PostUpdateEvent event) {
        if (skip(event.getEntity())) return;
        EntityPersister persister = event.getPersister();
        String[] names = persister.getPropertyNames();
        Object[] now = event.getState();
        Object[] old = event.getOldState();
        List<Map<String, String>> changes = new ArrayList<>();
        for (int i = 0; i < names.length && changes.size() < MAX_FIELDS; i++) {
            String field = names[i];
            if (SKIP_FIELDS.contains(field) || now[i] instanceof Collection<?>) continue;
            Object before = old == null ? null : old[i];
            if (old != null && Objects.equals(format(before), format(now[i]))) continue;
            if (old == null && (event.getDirtyProperties() == null || !contains(event.getDirtyProperties(), i))) continue;
            changes.add(change(field, before, now[i], old != null));
        }
        if (changes.isEmpty()) return; // only bookkeeping fields moved
        write(event.getEntity(), event.getId(), "UPDATE", changes, null);
    }

    @Override
    public void onPostDelete(PostDeleteEvent event) {
        if (skip(event.getEntity())) return;
        List<Map<String, String>> changes = snapshot(event.getPersister(), event.getDeletedState(), false);
        write(event.getEntity(), event.getId(), "DELETE", changes, null);
    }

    // ---- writing --------------------------------------------------------------------------

    private void write(Object entity, Object id, String action, List<Map<String, String>> changes, String note) {
        try {
            Long company = companyOf(entity);
            if (company == null || company <= 0) return;
            String type = typeCode(entity.getClass());
            String label = truncate(label(entity), 200);
            String description = describe(entity.getClass(), action, changes);
            jdbc.update("INSERT INTO audit_logs (company_id, `user`, action, entity_type, entity_id, `timestamp`, "
                            + "description, changes, entity_label, ip) VALUES (?,?,?,?,?,?,?,?,?,?)",
                    company, truncate(currentUser(), 120), action, type,
                    id instanceof Number n ? n.longValue() : null,
                    java.sql.Timestamp.valueOf(LocalDateTime.now()),
                    note != null ? note : description,
                    changes.isEmpty() ? null : json.writeValueAsString(changes),
                    label, currentIp());
        } catch (Exception e) {
            log.warn("Could not write audit entry for {} {}: {}", entity.getClass().getSimpleName(), id, e.getMessage());
        }
    }

    private List<Map<String, String>> snapshot(EntityPersister persister, Object[] state, boolean created) {
        List<Map<String, String>> out = new ArrayList<>();
        if (state == null) return out;
        String[] names = persister.getPropertyNames();
        for (int i = 0; i < names.length && out.size() < MAX_FIELDS; i++) {
            String field = names[i];
            if (SKIP_FIELDS.contains(field) || state[i] == null || state[i] instanceof Collection<?>) continue;
            String value = format(state[i]);
            if (value == null || value.isEmpty()) continue;
            out.add(created ? change(field, null, state[i], true) : change(field, state[i], null, true));
        }
        return out;
    }

    private Map<String, String> change(String field, Object from, Object to, boolean knownBefore) {
        Map<String, String> c = new LinkedHashMap<>();
        c.put("field", field);
        if (MASKED_FIELDS.contains(field)) {
            c.put("from", from == null ? null : "••••••");
            c.put("to", to == null ? null : "••••••");
        } else {
            c.put("from", knownBefore ? format(from) : "?");
            c.put("to", format(to));
        }
        return c;
    }

    // ---- formatting -------------------------------------------------------------------------

    private String format(Object value) {
        if (value == null) return null;
        if (value instanceof PersistentCollection<?> || value instanceof Collection<?>) return null;
        if (value instanceof HibernateProxy proxy) {
            Object id = proxy.getHibernateLazyInitializer().getInternalIdentifier();
            return "#" + id;
        }
        if (value.getClass().isAnnotationPresent(Entity.class)) {
            String label = label(value);
            return label != null ? label : "#" + idOf(value);
        }
        if (value instanceof BigDecimal d) return d.stripTrailingZeros().toPlainString();
        if (value instanceof Enum<?> e) return e.name();
        if (value instanceof byte[]) return "(binary)";
        return truncate(String.valueOf(value), MAX_VALUE);
    }

    /** "Relay SPDT 12V (C0012)": the record's name, plus its code when it has one. */
    String label(Object entity) {
        if (entity == null) return null;
        Optional<Method> getter = labelGetters.computeIfAbsent(entity.getClass(), AuditTrailListener::findLabelGetter);
        if (getter.isEmpty()) return null;
        try {
            Object name = getter.get().invoke(entity);
            if (name == null) return null;
            String code = null;
            try {
                Method m = entity.getClass().getMethod("getItemCode");
                Object v = m.invoke(entity);
                code = v == null ? null : v.toString();
            } catch (NoSuchMethodException ignored) {
                // no code on this record type
            }
            return code != null && !code.equals(name.toString()) ? name + " (" + code + ")" : name.toString();
        } catch (ReflectiveOperationException e) {
            return null;
        }
    }

    private static Optional<Method> findLabelGetter(Class<?> type) {
        String[] preferred = {"getAuditLabel", "getComponentName", "getProjectName", "getEquipmentName", "getSupplierName",
                "getCategoryName", "getRackName", "getName", "getTitle", "getInvoiceNumber", "getPickNumber",
                "getUsername", "getSettingKey", "getKey", "getEmail", "getRackCode", "getCode"};
        for (String name : preferred) {
            try {
                Method m = type.getMethod(name);
                if (m.getParameterCount() == 0) return Optional.of(m);
            } catch (NoSuchMethodException ignored) {
                // try the next one
            }
        }
        for (Method m : type.getMethods()) {
            if (m.getName().startsWith("get") && m.getName().endsWith("Name") && m.getParameterCount() == 0
                    && m.getReturnType() == String.class) {
                return Optional.of(m);
            }
        }
        return Optional.empty();
    }

    private static Object idOf(Object entity) {
        try {
            return entity.getClass().getMethod("getId").invoke(entity);
        } catch (ReflectiveOperationException e) {
            return "?";
        }
    }

    static String typeCode(Class<?> type) {
        String simple = type.getSimpleName();
        String mapped = TYPE_CODES.get(simple);
        if (mapped != null) return mapped;
        return simple.replaceAll("([a-z0-9])([A-Z])", "$1_$2").toUpperCase();
    }

    private static String describe(Class<?> type, String action, List<Map<String, String>> changes) {
        String what = typeCode(type).replace('_', ' ').toLowerCase();
        what = Character.toUpperCase(what.charAt(0)) + what.substring(1);
        return switch (action) {
            case "CREATE" -> what + " created";
            case "DELETE" -> what + " deleted";
            default -> what + " changed: " + String.join(", ", changes.stream().limit(4)
                    .map(c -> c.get("field") + " " + shortValue(c.get("from")) + " → " + shortValue(c.get("to")))
                    .toList()) + (changes.size() > 4 ? " and " + (changes.size() - 4) + " more" : "");
        };
    }

    private static String shortValue(String v) {
        if (v == null || v.isEmpty()) return "(empty)";
        return v.length() > 40 ? v.substring(0, 39) + "…" : v;
    }

    private static boolean skip(Object entity) {
        return entity == null || SKIP_ENTITIES.contains(entity.getClass().getSimpleName());
    }

    private static boolean contains(int[] values, int v) {
        for (int x : values) if (x == v) return true;
        return false;
    }

    private static Long companyOf(Object entity) {
        if (entity instanceof TenantScoped t && t.getCompanyId() != null) return t.getCompanyId();
        if (entity instanceof User u && u.getCompanyId() != null) return u.getCompanyId();
        if (entity.getClass().getSimpleName().equals("Company")) {
            Object id = idOf(entity);
            return id instanceof Number n ? n.longValue() : null;
        }
        return TenantContext.current();
    }

    private static String currentUser() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth == null || auth.getName() == null || "anonymousUser".equals(auth.getName()) ? "system" : auth.getName();
    }

    private static String currentIp() {
        if (RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attrs) {
            return truncate(AccountSecurityService.clientIp(attrs.getRequest()), 64);
        }
        return null;
    }

    private static String truncate(String s, int max) {
        if (s == null) return null;
        return s.length() <= max ? s : s.substring(0, max - 1) + "…";
    }
}
