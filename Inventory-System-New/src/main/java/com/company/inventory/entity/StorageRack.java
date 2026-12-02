package com.company.inventory.entity;

import java.time.LocalDateTime;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * A physical storage rack, described well enough to draw it in 3D: how many shelves,
 * how many bins on each shelf, and where it stands in the room.
 *
 * <p>Components are linked by {@link #code}, which is matched (case- and
 * space-insensitively) against {@code ComponentItem#rackNo}. That keeps the existing
 * free-text rack field working exactly as before — registering a rack here only adds the
 * geometry. A rack that components mention but nobody has registered still appears in the
 * 3D view with a default size, so nothing goes missing.</p>
 */
@Entity
@Table(name = "storage_racks", indexes = {
        @Index(name = "idx_storage_racks_code", columnList = "code", unique = true)
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class StorageRack {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Same label people type in a component's Rack No, e.g. "A12" or "RACK 22". */
    @Column(nullable = false, unique = true, length = 50)
    private String code;

    /** Optional friendly name shown on the rack sign, e.g. "Passives". */
    @Column(length = 100)
    private String name;

    /** Number of shelves, counted from the bottom. */
    @Column(nullable = false)
    private Integer shelves;

    /** Number of bins on each shelf, counted from the left. */
    @Column(name = "bins_per_shelf", nullable = false)
    private Integer binsPerShelf;

    /** Position of the rack's centre on the floor, metres. Null = place automatically. */
    @Column(name = "pos_x")
    private Double posX;

    @Column(name = "pos_z")
    private Double posZ;

    /** Rotation about the vertical axis, degrees. 0 = front faces the room's +Z. */
    @Column(name = "rotation_deg")
    private Double rotationDeg;

    /** Display order when racks are auto-placed. */
    @Column(name = "sort_order")
    private Integer sortOrder;

    @Column(length = 255)
    private String notes;

    /**
     * How the unit looks in 3D: {@code CABINET} (a parts organiser with clear plastic
     * drawers, like the ones in the office) or {@code SHELF} (open shelving with bins).
     * Null is treated as CABINET.
     */
    @Column(length = 20)
    private String style;

    /** Frame colour as a hex string, e.g. "#1F1F22" (black) or "#F2C21B" (yellow). */
    @Column(name = "frame_color", length = 20)
    private String frameColor;

    /**
     * Drawers per row, listed TOP to BOTTOM as you look at the cabinet, e.g.
     * "6,6,6,6,6,3,3,3". A row may carry a height factor: "3x1.4" = 3 drawers that are
     * 1.4× as tall. Null = every row has {@link #binsPerShelf} drawers. When set, it
     * defines {@link #shelves} and {@link #binsPerShelf} (the widest row).
     */
    @Column(name = "row_layout", length = 255)
    private String rowLayout;

    /** Code of the rack this one stands on (stacked cabinets). Null = on the floor. */
    @Column(name = "stack_on", length = 50)
    private String stackOn;

    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    @PrePersist
    public void prePersist() {
        createdAt = LocalDateTime.now();
        updatedAt = createdAt;
    }

    @PreUpdate
    public void preUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
