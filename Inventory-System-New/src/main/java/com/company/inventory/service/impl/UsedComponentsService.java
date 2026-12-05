package com.company.inventory.service.impl;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.request.ProjectUsageRequest;
import com.company.inventory.dto.request.UseComponentRequest;
import com.company.inventory.dto.response.ProjectUsageResponse;
import com.company.inventory.dto.response.UsedComponentsResponse;
import com.company.inventory.dto.response.UsedComponentsResponse.Entry;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.InventoryTransaction;
import com.company.inventory.entity.ProjectComponentUsage;
import com.company.inventory.entity.ProjectStock;
import com.company.inventory.entity.TransactionType;
import com.company.inventory.entity.User;
import com.company.inventory.exception.ResourceNotFoundException;
import com.company.inventory.repository.InventoryTransactionRepository;
import com.company.inventory.repository.ProjectComponentUsageRepository;
import com.company.inventory.repository.ProjectRepository;
import com.company.inventory.repository.ProjectStockRepository;
import com.company.inventory.repository.UserRepository;
import com.company.inventory.service.UsageReason;

/**
 * The used-components folder: every unit taken out of the inventory because it was used,
 * broken/damaged or went for another reason — in a project (the project usage records) or
 * from general stock with no project (a stock-out tagged {@code "Used [REASON] note"}).
 *
 * <p>Recording always takes the units out of stock, so the component's quantity, the
 * project folder's "Used"/"Left" and the stock movements all agree. Nothing is stored
 * anywhere new: both kinds live in tables that already existed.</p>
 */
@Service
@Transactional
public class UsedComponentsService {

    /** Where the stock and the people recording it are. */
    static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");

    private final ProjectComponentUsageServiceImpl projectUsage;
    private final ProjectComponentUsageRepository usageRepository;
    private final InventoryTransactionRepository transactionRepository;
    private final ProjectStockRepository stockRepository;
    private final ProjectRepository projectRepository;
    private final UserRepository userRepository;

    public UsedComponentsService(ProjectComponentUsageServiceImpl projectUsage, ProjectComponentUsageRepository usageRepository,
                                 InventoryTransactionRepository transactionRepository, ProjectStockRepository stockRepository,
                                 ProjectRepository projectRepository, UserRepository userRepository) {
        this.projectUsage = projectUsage;
        this.usageRepository = usageRepository;
        this.transactionRepository = transactionRepository;
        this.stockRepository = stockRepository;
        this.projectRepository = projectRepository;
        this.userRepository = userRepository;
    }

    /** Records units as used — in the project when one is given, otherwise from general stock. */
    public Entry record(UseComponentRequest request, String username) {
        UsageReason reason = UsageReason.of(request.getReason());
        LocalDate today = LocalDate.now(ZONE);
        if (request.getUsageDate() != null && request.getUsageDate().isAfter(today)) {
            throw new IllegalArgumentException("The date used cannot be in the future");
        }
        if (request.getProjectId() != null) {
            ProjectUsageRequest r = new ProjectUsageRequest();
            r.setProjectId(request.getProjectId());
            r.setComponentId(request.getComponentId());
            r.setQuantityUsed(request.getQuantity());
            r.setReason(reason.name());
            r.setRemarks(request.getNote());
            // The server runs in UTC; "today" is the day in India, where the stock is.
            r.setUsageDate(request.getUsageDate() != null ? request.getUsageDate() : today);
            ProjectUsageResponse saved = projectUsage.createProjectUsage(r, username);
            ProjectComponentUsage usage = usageRepository.findById(saved.getId()).orElseThrow();
            return toEntry(usage, new Context());
        }

        ProjectComponentUsageServiceImpl.requireNoteForOther(reason, request.getNote());
        ComponentItem component = projectUsage.takeFromStock(request.getComponentId(), request.getQuantity());
        InventoryTransaction tx = transactionRepository.save(InventoryTransaction.builder()
                .component(component)
                .transactionType(TransactionType.STOCK_OUT)
                .quantity(request.getQuantity())
                .remarks(reason.generalRemarks(request.getNote()))
                .createdBy(username)
                .build());
        return toEntry(tx, UsageReason.decodeGeneral(tx.getRemarks()), new Context());
    }

    /**
     * Everything used, newest first. With a project: only that project's entries;
     * without: every project plus general stock.
     */
    @Transactional(readOnly = true)
    public UsedComponentsResponse list(Long projectId) {
        if (projectId != null && !projectRepository.existsById(projectId)) {
            throw new ResourceNotFoundException("Project not found with id: " + projectId);
        }
        Context ctx = new Context();
        List<Entry> entries = new ArrayList<>();
        for (ProjectComponentUsage u : usageRepository.findAllWithDetails(projectId)) {
            entries.add(toEntry(u, ctx));
        }
        if (projectId == null) {
            for (InventoryTransaction t : transactionRepository.findByTransactionTypeAndRemarksStartingWith(
                    TransactionType.STOCK_OUT, UsageReason.GENERAL_PREFIX + "[")) {
                UsageReason.Parsed why = UsageReason.decodeGeneral(t.getRemarks());
                if (why != null) {
                    entries.add(toEntry(t, why, ctx));
                }
            }
        }
        entries.sort(Comparator.comparing(Entry::getUsageDate, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(Entry::getRecordedAt, Comparator.nullsLast(Comparator.reverseOrder())));

        UsedComponentsResponse out = new UsedComponentsResponse();
        out.setEntries(entries);
        out.setCount(entries.size());
        for (UsageReason r : UsageReason.values()) {
            out.getUnitsByReason().put(r.name(), 0);
        }
        Set<Long> components = new HashSet<>();
        for (Entry e : entries) {
            out.setUnits(out.getUnits() + e.getQuantity());
            out.setValue(out.getValue().add(e.getValue()));
            out.getUnitsByReason().merge(e.getReason(), e.getQuantity(), Integer::sum);
            components.add(e.getComponentId());
        }
        out.setComponents(components.size());
        return out;
    }

    // ------------------------------------------------------------------ helpers

    /** Per-request lookups: the name behind a login, a project folder's price per component. */
    private final class Context {
        private final Map<String, Optional<String>> names = new HashMap<>();
        private final Map<Long, Map<Long, BigDecimal>> folderPrices = new HashMap<>();

        String name(String login) {
            if (login == null || login.isBlank()) {
                return null;
            }
            return names.computeIfAbsent(login, k -> userRepository.findByEmail(k)
                    .or(() -> userRepository.findByUsername(k)).map(User::getUsername)).orElse(null);
        }

        /**
         * What a unit cost the project: the average price of the units in its folder (the same
         * figure the folder's "Used so far" uses), or the component's price when it was used
         * without ever being put in the folder.
         */
        BigDecimal price(Long projectId, ComponentItem c) {
            Map<Long, BigDecimal> prices = folderPrices.computeIfAbsent(projectId, pid -> {
                Map<Long, BigDecimal[]> sums = new HashMap<>();
                for (ProjectStock s : stockRepository.findForProject(pid)) {
                    BigDecimal[] a = sums.computeIfAbsent(s.getComponent().getId(), k -> new BigDecimal[] {BigDecimal.ZERO, BigDecimal.ZERO});
                    a[0] = a[0].add(BigDecimal.valueOf(s.getQuantity()));
                    a[1] = a[1].add(s.getUnitPrice() == null ? BigDecimal.ZERO : s.getUnitPrice().multiply(BigDecimal.valueOf(s.getQuantity())));
                }
                return sums.entrySet().stream().filter(e -> e.getValue()[0].signum() > 0).collect(Collectors.toMap(
                        Map.Entry::getKey, e -> e.getValue()[1].divide(e.getValue()[0], 2, RoundingMode.HALF_UP)));
            });
            return prices.getOrDefault(c.getId(), c.getUnitPrice());
        }
    }

    private Entry toEntry(ProjectComponentUsage u, Context ctx) {
        UsageReason.Parsed why = UsageReason.decode(u.getRemarks());
        Entry e = base(u.getComponent(), u.getQuantityUsed(), why, u.getCreatedBy(), u.getCreatedAt(), ctx);
        e.setId("usage-" + u.getId());
        e.setKind("PROJECT");
        e.setProjectId(u.getProject().getId());
        e.setProjectName(u.getProject().getProjectName());
        e.setUsageDate(u.getUsageDate());
        price(e, ctx.price(u.getProject().getId(), u.getComponent()));
        return e;
    }

    private Entry toEntry(InventoryTransaction t, UsageReason.Parsed why, Context ctx) {
        Entry e = base(t.getComponent(), t.getQuantity(), why, t.getCreatedBy(), t.getCreatedAt(), ctx);
        e.setId("tx-" + t.getId());
        e.setKind("GENERAL");
        e.setUsageDate(e.getRecordedAt() != null ? e.getRecordedAt().atZoneSameInstant(ZONE).toLocalDate() : null);
        price(e, t.getComponent().getUnitPrice());
        return e;
    }

    private Entry base(ComponentItem c, Integer qty, UsageReason.Parsed why, String by, LocalDateTime at, Context ctx) {
        Entry e = new Entry();
        e.setComponentId(c.getId());
        e.setItemCode(c.getItemCode());
        e.setComponentName(c.getComponentName());
        e.setPath(List.of(c.getCategory() != null ? nn(c.getCategory().getName()) : "", nn(c.getType()), nn(c.getValue()))
                .stream().filter(s -> !s.isBlank()).collect(Collectors.joining(" › ")));
        e.setQuantity(qty == null ? 0 : qty);
        e.setReason(why.reason().name());
        e.setReasonLabel(why.reason().label());
        e.setNote(why.note());
        e.setCreatedBy(by);
        e.setCreatedByName(ctx.name(by));
        e.setRecordedAt(at != null ? at.atZone(ZoneId.systemDefault()).toOffsetDateTime() : null);
        e.setInStockNow(c.getQuantity() == null ? 0 : c.getQuantity());
        return e;
    }

    private static void price(Entry e, BigDecimal unitPrice) {
        e.setUnitPrice(unitPrice);
        e.setValue(unitPrice == null ? BigDecimal.ZERO : unitPrice.multiply(BigDecimal.valueOf(e.getQuantity())));
    }

    private static String nn(String s) {
        return s == null ? "" : s;
    }
}
