package com.company.inventory.service.impl;

import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.response.InventoryActivityReport;
import com.company.inventory.dto.response.InventoryActivityReport.Event;
import com.company.inventory.dto.response.InventoryActivityReport.Line;
import com.company.inventory.entity.AuditLog;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.NotificationSeverity;
import com.company.inventory.entity.NotificationType;
import com.company.inventory.entity.Purchase;
import com.company.inventory.entity.PurchaseItem;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.User;
import com.company.inventory.repository.AuditLogRepository;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.PurchaseRepository;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.service.NotificationService;

/**
 * The inventory report: one timeline of everything that happened — stock in and out,
 * purchases recorded, deleted (with the components on them) and restored, components
 * added, deleted and restored — and who did each.
 *
 * <p>Nothing here needs a table of its own. Deleted purchases come from the bin's copies
 * in the audit log, and component deletions are written to the same audit log as they
 * happen (with a notification for the bell).</p>
 */
@Service
@Transactional(readOnly = true)
public class InventoryActivityService {

    static final String COMPONENT_DELETED = "COMPONENT_DELETED";
    static final String COMPONENT_RESTORED = "COMPONENT_RESTORED";
    static final int MAX_DAYS = 400;

    private final InventoryTransactionRepository transactionRepository;
    private final PurchaseRepository purchaseRepository;
    private final ComponentRepository componentRepository;
    private final AuditLogRepository auditRepository;
    private final UserRepository userRepository;
    private final PurchaseBinService binService;
    private final NotificationService notificationService;

    public InventoryActivityService(InventoryTransactionRepository transactionRepository,
                                    PurchaseRepository purchaseRepository, ComponentRepository componentRepository,
                                    AuditLogRepository auditRepository, UserRepository userRepository,
                                    PurchaseBinService binService, NotificationService notificationService) {
        this.transactionRepository = transactionRepository;
        this.purchaseRepository = purchaseRepository;
        this.componentRepository = componentRepository;
        this.auditRepository = auditRepository;
        this.userRepository = userRepository;
        this.binService = binService;
        this.notificationService = notificationService;
    }

    // ------------------------------------------------------------------ recording

    /** A component was deleted (archived) from the Components page. */
    @Transactional
    public void componentDeleted(ComponentItem c) {
        String user = currentUser();
        String what = c.getComponentName() + (c.getItemCode() != null ? " (" + c.getItemCode() + ")" : "");
        auditRepository.save(AuditLog.builder()
                .user(user)
                .action(COMPONENT_DELETED)
                .entityType("COMPONENT")
                .entityId(c.getId())
                .timestamp(LocalDateTime.now())
                .description(what + " — " + nz(c.getQuantity()) + " in stock when deleted")
                .build());
        notificationService.notify(NotificationType.SYSTEM, NotificationSeverity.WARNING, "Component deleted",
                fit(what + " was deleted by " + user + ". It is archived and can be restored from Components."),
                "COMPONENT", c.getId());
    }

    /** An archived component was brought back. */
    @Transactional
    public void componentRestored(ComponentItem c) {
        String user = currentUser();
        String what = c.getComponentName() + (c.getItemCode() != null ? " (" + c.getItemCode() + ")" : "");
        auditRepository.save(AuditLog.builder()
                .user(user)
                .action(COMPONENT_RESTORED)
                .entityType("COMPONENT")
                .entityId(c.getId())
                .timestamp(LocalDateTime.now())
                .description(what)
                .build());
        notificationService.notify(NotificationType.SYSTEM, NotificationSeverity.INFO, "Component restored",
                fit(what + " was restored by " + user + "."), "COMPONENT", c.getId());
    }

    // ------------------------------------------------------------------ report

    public InventoryActivityReport report(OffsetDateTime fromAt, OffsetDateTime toAt) {
        ZoneId zone = ZoneId.systemDefault();
        OffsetDateTime toOffset = toAt != null ? toAt : OffsetDateTime.now(zone);
        OffsetDateTime fromOffset = fromAt != null ? fromAt : toOffset.minusDays(30);
        if (!fromOffset.isBefore(toOffset)) {
            throw new IllegalArgumentException("The start of the period must be before its end");
        }
        if (fromOffset.plusDays(MAX_DAYS).isBefore(toOffset)) {
            throw new IllegalArgumentException("Choose a period of at most " + MAX_DAYS + " days");
        }
        // Timestamps are stored in the server's local time.
        LocalDateTime from = fromOffset.atZoneSameInstant(zone).toLocalDateTime();
        LocalDateTime to = toOffset.atZoneSameInstant(zone).toLocalDateTime();

        Names names = new Names();
        List<Event> events = new ArrayList<>();

        for (InventoryTransaction t : transactionRepository.findByCreatedAtBetween(from, to)) {
            Event e = event("tx-" + t.getId(), t.getCreatedAt(),
                    t.getTransactionType() == TransactionType.STOCK_IN ? "STOCK_IN" : "STOCK_OUT", t.getCreatedBy(), names);
            ComponentItem c = t.getComponent();
            e.setComponentId(c.getId());
            e.setComponentName(c.getComponentName());
            e.setItemCode(c.getItemCode());
            e.setQuantity(t.getQuantity());
            e.setDetail(usageDetail(t.getRemarks()));
            events.add(e);
        }

        Set<Long> recorded = new HashSet<>();
        for (Purchase p : purchaseRepository.findByCreatedAtBetween(from, to)) {
            Event e = event("purchase-" + p.getId(), p.getCreatedAt(), "PURCHASE_RECORDED", p.getCreatedBy(), names);
            e.setPurchaseId(p.getId());
            e.setInvoiceNumber(p.getInvoiceNumber());
            e.setSupplierName(p.getSupplierName());
            e.setTotalAmount(p.getTotalAmount());
            e.setProjectName(p.getProject() != null ? p.getProject().getProjectName() : null);
            List<Line> lines = new ArrayList<>();
            for (PurchaseItem it : p.getItems()) {
                Line l = new Line();
                l.setComponentId(it.getComponent().getId());
                l.setComponentName(it.getComponent().getComponentName());
                l.setQuantity(it.getQuantity());
                l.setUnitPrice(it.getUnitPrice());
                l.setTotalPrice(it.getTotalPrice());
                lines.add(l);
            }
            e.setLines(lines);
            events.add(e);
            recorded.add(p.getId());
        }

        // Deleted purchases: the bin keeps a full copy of each, so the deletion — and the
        // purchase's original recording, when that falls in the period — list every line.
        LocalDateTime now = LocalDateTime.now();
        List<AuditLog> binLogs = new ArrayList<>(auditRepository.findByActionIn(List.of(
                PurchaseBinService.IN_BIN, PurchaseBinService.RESTORED, PurchaseBinService.EXPIRED)));
        binLogs.sort(Comparator.comparing(AuditLog::getTimestamp).reversed());
        for (AuditLog log : binLogs) {
            PurchaseBinService.Snapshot s = snapshot(log);
            boolean inPeriod = !log.getTimestamp().isBefore(from) && !log.getTimestamp().isAfter(to);
            if (inPeriod) {
                events.add(deletion(log, s, now, names));
            }
            if (s != null && s.purchase.createdAt != null && !recorded.contains(s.purchase.id)
                    && !purchaseRepository.existsById(s.purchase.id)
                    && !s.purchase.createdAt.isBefore(from) && !s.purchase.createdAt.isAfter(to)) {
                Event e = event("purchase-" + s.purchase.id, s.purchase.createdAt, "PURCHASE_RECORDED",
                        s.purchase.createdBy, names);
                fillPurchase(e, s);
                e.setDetail("Later deleted");
                e.setLines(lines(s, false));
                events.add(e);
                recorded.add(s.purchase.id);
            }
        }

        for (AuditLog log : auditRepository.findByTimestampBetween(from, to)) {
            String kind = switch (log.getAction()) {
                case PurchaseBinService.RESTORE_DONE -> "PURCHASE_RESTORED";
                case COMPONENT_DELETED -> "COMPONENT_DELETED";
                case COMPONENT_RESTORED -> "COMPONENT_RESTORED";
                default -> null;
            };
            if (kind == null) {
                continue;
            }
            Event e = event("log-" + log.getId(), log.getTimestamp(), kind, log.getUser(), names);
            e.setDetail(log.getDescription());
            if ("PURCHASE".equals(log.getEntityType())) {
                e.setPurchaseId(log.getEntityId());
            } else {
                e.setComponentId(log.getEntityId());
                componentRepository.findById(log.getEntityId()).ifPresent(c -> {
                    e.setComponentName(c.getComponentName());
                    e.setItemCode(c.getItemCode());
                });
            }
            events.add(e);
        }

        for (ComponentItem c : componentRepository.findByCreatedAtBetween(from, to)) {
            Event e = event("component-" + c.getId(), c.getCreatedAt(), "COMPONENT_ADDED", null, names);
            e.setComponentId(c.getId());
            e.setComponentName(c.getComponentName());
            e.setItemCode(c.getItemCode());
            e.setQuantity(c.getQuantity());
            e.setDetail(c.getCategory() != null ? c.getCategory().getName() : null);
            events.add(e);
        }

        events.sort(Comparator.comparing(Event::getAt).reversed());
        InventoryActivityReport out = new InventoryActivityReport();
        out.setFrom(fromOffset);
        out.setTo(toOffset);
        out.setEvents(events);
        return out;
    }

    private Event deletion(AuditLog log, PurchaseBinService.Snapshot s, LocalDateTime now, Names names) {
        Event e = event("bin-" + log.getId(), log.getTimestamp(), "PURCHASE_DELETED", log.getUser(), names);
        e.setBinStatus(switch (log.getAction()) {
            case PurchaseBinService.RESTORED -> "RESTORED";
            case PurchaseBinService.EXPIRED -> "EXPIRED";
            default -> log.getTimestamp().plusDays(PurchaseBinService.KEEP_DAYS).isBefore(now) ? "EXPIRED" : "IN_BIN";
        });
        if ("IN_BIN".equals(e.getBinStatus())) {
            long hours = java.time.Duration.between(now, log.getTimestamp().plusDays(PurchaseBinService.KEEP_DAYS)).toHours();
            e.setDaysLeft((int) Math.max(0, Math.ceil(hours / 24.0)));
        }
        if (s == null) {
            // An entry from before the bin kept its copy after 7 days: only its summary is left.
            e.setPurchaseId(log.getEntityId());
            e.setDetail(log.getDescription());
            return e;
        }
        fillPurchase(e, s);
        e.setComponentsRemoved(s.componentsRemoved);
        e.setUnitsRemoved(s.stock.stream().mapToInt(d -> d.quantity).sum());
        e.setLines(lines(s, true));
        return e;
    }

    private static void fillPurchase(Event e, PurchaseBinService.Snapshot s) {
        e.setPurchaseId(s.purchase.id);
        e.setInvoiceNumber(s.purchase.invoiceNumber);
        e.setSupplierName(s.purchase.supplierName);
        e.setTotalAmount(s.purchase.totalAmount);
        e.setProjectName(s.purchase.projectName);
    }

    private static List<Line> lines(PurchaseBinService.Snapshot s, boolean withRemoval) {
        Map<Long, PurchaseBinService.StockData> removed = new HashMap<>();
        if (withRemoval && s.componentsRemoved) {
            for (PurchaseBinService.StockData d : s.stock) {
                removed.put(d.componentId, d);
            }
        }
        List<Line> out = new ArrayList<>();
        for (PurchaseBinService.ItemData it : s.items) {
            Line l = new Line();
            l.setComponentId(it.componentId);
            l.setComponentName(it.componentName);
            l.setQuantity(it.quantity);
            l.setUnitPrice(it.unitPrice);
            l.setTotalPrice(it.totalPrice);
            // The stock removed is kept per component; a component on two lines shows it once.
            PurchaseBinService.StockData d = removed.remove(it.componentId);
            if (d != null) {
                l.setRemovedFromStock(d.quantity);
                l.setArchived(d.archived);
            }
            out.add(l);
        }
        return out;
    }

    private PurchaseBinService.Snapshot snapshot(AuditLog log) {
        try {
            return binService.decode(log.getDescription());
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private static Event event(String id, LocalDateTime at, String kind, String user, Names names) {
        Event e = new Event();
        e.setId(id);
        e.setAt(at.atZone(ZoneId.systemDefault()).toOffsetDateTime());
        e.setKind(kind);
        e.setUser(user);
        e.setUserName(names.of(user));
        return e;
    }

    /** Account names for the logins that appear in the report, looked up once each. */
    private final class Names {
        private final Map<String, Optional<String>> cache = new HashMap<>();

        String of(String login) {
            if (login == null || login.isBlank()) {
                return null;
            }
            return cache.computeIfAbsent(login, k -> userRepository.findByEmail(k)
                    .or(() -> userRepository.findByUsername(k))
                    .map(User::getUsername)).orElse(null);
        }
    }

    private static final java.util.regex.Pattern PROJECT_USAGE =
            java.util.regex.Pattern.compile("^Project usage: (.*?) (\\[(?:USED|BROKEN|OTHER)\\].*)$", java.util.regex.Pattern.DOTALL);

    /** Stock-out remarks of a usage, with the reason tag spelled out: "Used in TMS · Broken / damaged: note". */
    public static String usageDetail(String remarks) {
        if (remarks == null) {
            return null;
        }
        com.company.inventory.service.UsageReason.Parsed general = com.company.inventory.service.UsageReason.decodeGeneral(remarks);
        if (general != null) {
            String r = general.readable();
            return "Used from general stock" + (r == null ? "" : " · " + r);
        }
        java.util.regex.Matcher m = PROJECT_USAGE.matcher(remarks);
        if (m.matches()) {
            String r = com.company.inventory.service.UsageReason.decode(m.group(2)).readable();
            return "Used in " + m.group(1) + (r == null ? "" : " · " + r);
        }
        return remarks;
    }

    static String currentUser() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        return a != null && a.isAuthenticated() && !(a instanceof AnonymousAuthenticationToken) ? a.getName() : "SYSTEM";
    }

    private static String fit(String s) {
        return s.length() > 600 ? s.substring(0, 597) + "..." : s;
    }

    private static int nz(Integer i) {
        return i == null ? 0 : i;
    }
}
