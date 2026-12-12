package com.company.inventory.entity;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Entity
@Table(name = "components")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ComponentItem extends TenantScoped {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /**
     * Auto-generated business identifier (C0001, C0002, ... C10000).
     * Assigned once on creation and never editable by users.
     * Nullable at DDL level only so the column can be added to existing tables;
     * it is always populated by ItemCodeGenerator on create and backfilled on startup.
     * Immutability is enforced in the service layer: the request DTO carries no
     * code and ComponentMapper.updateEntity never writes this field.
     */
    @Column(name = "item_code", length = 20)
    private String itemCode;

    @Column(name = "component_name", nullable = false, length = 150)
    private String componentName;

    /**
     * The component's classification, as a foreign key into {@code component_categories}.
     *
     * <p>This replaced a free-text {@code category} column. That column is deliberately
     * left in place on existing databases rather than dropped: it is the source the
     * migration reads to populate this key, and keeping it means a rollback to the
     * previous build still finds its data intact. Hibernate no longer maps it, so it
     * simply sits unused.</p>
     *
     * <p>Fetched eagerly because every read path — the component list, the low-stock
     * dashboard panel, the invoice import — immediately needs the category name. The
     * table holds a handful of rows and Hibernate resolves repeats from the persistence
     * context, so a page of components costs one extra query per distinct category
     * rather than one per row.</p>
     *
     * <p>Nullable at DDL level only, so the column can be added to a table that already
     * has rows. The migration gives every existing component a category before anything
     * reads them, and the request DTO requires one, so no new component can be saved
     * without it.</p>
     */
    @ManyToOne(fetch = FetchType.EAGER)
    @JoinColumn(name = "category_id", foreignKey = @ForeignKey(name = "fk_components_category"))
    private ComponentCategory category;

    @Column(nullable = false)
    private Integer quantity;

    @Column(nullable = false)
    private Integer minimumQuantity;

    /**
     * Purchase price for one unit, and the sole basis for inventory valuation
     * (stock value = quantity x unitPrice).
     *
     * <p>Nullable on purpose: existing rows predate this column, and a component
     * whose cost is genuinely unknown must contribute nothing to the total rather
     * than silently borrowing a price from elsewhere. Valuation skips nulls, and
     * the dashboard reports how many components are unpriced so the gap is visible
     * instead of hidden inside the total.</p>
     */
    @Column(name = "unit_price", precision = 15, scale = 2)
    private java.math.BigDecimal unitPrice;

    @Column(length = 50)
    private String unit;

    /** Pack it is bought in, e.g. "reel" (F12). Null when bought one by one. */
    @Column(name = "purchase_unit", length = 50)
    private String purchaseUnit;

    /** How many stock units one purchase pack holds, e.g. 5000. */
    @Column(name = "purchase_factor")
    private Integer purchaseFactor;

    /** F13: NONE, BATCH (lot numbers) or SERIAL (one number per unit). */
    @Column(length = 10, nullable = false)
    private String tracking;

    /** F13: batches carry expiry dates, and stock goes out first-expiry-first. */
    @Column(name = "track_expiry", nullable = false)
    private Boolean trackExpiry;

    /** Warehouse storage location, e.g. "Rack A-12 / Bin 04". */
    @Column(length = 120)
    private String location;

    /**
     * The rack this component physically sits on, typed by whoever stores it.
     *
     * <p>Free-form text rather than a number because real racks are labelled every way a
     * warehouse can think of — {@code 12}, {@code A12}, {@code RACK-A}, {@code B-04} — and
     * a numeric column would reject most of them.</p>
     *
     * <p>Deliberately <em>not</em> a key and <em>not</em> generated. It is neither unique
     * (one rack holds many components) nor stable (stock gets moved), so it identifies a
     * place rather than a record: {@link #itemCode} remains the generated business
     * identifier and {@link #id} the primary key. Nullable because existing components
     * predate the column, and a component not yet put away genuinely has no rack.</p>
     */
    @Column(name = "rack_no", length = 50)
    private String rackNo;

    /**
     * Barcode printed on the part by its maker or supplier (EAN-13, UPC, Code 128...), so a
     * scan of the manufacturer's label finds it (F17). The item code is always scannable too.
     */
    @Column(length = 64)
    private String barcode;

    // ---- reorder rules (F15). minimumQuantity is the reorder point. ----

    /** Order up to this level when reordering. Null = use the default rule. */
    @Column(name = "max_quantity")
    private Integer maxQuantity;

    /** Fixed quantity to order each time (e.g. one reel). Used when no maximum is set. */
    @Column(name = "reorder_qty")
    private Integer reorderQty;

    @Column(name = "preferred_supplier_id")
    private Long preferredSupplierId;

    /** Days the supplier usually takes to deliver. */
    @Column(name = "lead_time_days")
    private Integer leadTimeDays;

    /**
     * Shelf on the rack, counted from the bottom (1 = lowest shelf). Together with
     * {@link #binNo} this pins the component to one bin in the 3D storage view.
     * Nullable: a component with only a rack is shown on the rack, without a bin.
     */
    @Column(name = "shelf_no")
    private Integer shelfNo;

    /** Bin on the shelf, counted from the left (1 = leftmost). Nullable, see {@link #shelfNo}. */
    @Column(name = "bin_no")
    private Integer binNo;

    /**
     * The sub-classification within a category, the first level below it — e.g. a
     * Resistor's {@code SMD} or {@code axial}, a Capacitor's {@code ceramic} or
     * {@code electrolytic}. Together with {@link #value} this gives the
     * Category → Type → Value structure the catalogue is organised by.
     *
     * <p>Columns named {@code component_type}/{@code component_value} rather than
     * {@code type}/{@code value} because both bare words are reserved in SQL and would
     * need quoting on every generated statement.</p>
     *
     * <p>Nullable at the database level on purpose: the column is added to a table that
     * already holds real components, and forcing NOT NULL would reject that existing
     * data. New and edited components are required to set it (enforced in
     * {@code ComponentRequest}), so the gap only ever exists on rows that predate the
     * field, and closes as each one is next edited.</p>
     */
    @Column(name = "component_type", length = 100)
    private String type;

    /**
     * The specific value within a type — e.g. {@code 4.7kΩ} for a resistor,
     * {@code 100µF} for a capacitor. The deepest level of the
     * Category → Type → Value structure. Nullable for the same migration-safety
     * reason as {@link #type}.
     */
    @Column(name = "component_value", length = 100)
    private String value;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private ComponentStatus status;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    /**
     * Adds received stock. A component that was deleted (archived) comes back to the list
     * when stock arrives for it: re-entering a deleted invoice reuses its components by
     * name, and adding stock to a part nobody can see or search made it vanish from the
     * Components page while the purchase still showed it in stock.
     *
     * @return true when the component was archived and is active again
     */
    public boolean receiveStock(int qty) {
        quantity = (quantity != null ? quantity : 0) + qty;
        if (status == ComponentStatus.ARCHIVED) {
            status = ComponentStatus.ACTIVE;
            return true;
        }
        return false;
    }

    @PrePersist
    public void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
        if (status == null) {
            status = ComponentStatus.ACTIVE;
        }
        if (tracking == null) tracking = "NONE";
        if (trackExpiry == null) trackExpiry = false;
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
