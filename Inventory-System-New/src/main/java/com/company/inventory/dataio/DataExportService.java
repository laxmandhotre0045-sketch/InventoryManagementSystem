package com.company.inventory.dataio;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.apache.poi.ss.usermodel.BorderStyle;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFCellStyle;
import org.apache.poi.xssf.usermodel.XSSFColor;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.company.inventory.dto.DataIoDtos.FieldDef;
import com.company.inventory.dto.WarehouseDtos.LocationStock;
import com.company.inventory.entity.ComponentItem;
import com.company.inventory.entity.ComponentStatus;
import com.company.inventory.entity.Supplier;
import com.company.inventory.entity.Warehouse;
import com.company.inventory.repository.ComponentRepository;
import com.company.inventory.repository.SupplierRepository;
import com.company.inventory.repository.WarehouseRepository;
import com.company.inventory.service.WarehouseService;

/**
 * Excel export (F20) of items, suppliers and stock per location. Column titles are the
 * importer's field labels, so an exported file can be edited and imported straight back.
 */
@Service
@Transactional(readOnly = true)
public class DataExportService {

    private final ComponentRepository components;
    private final SupplierRepository suppliers;
    private final WarehouseRepository warehouseRepo;
    private final WarehouseService warehouses;

    public DataExportService(ComponentRepository components, SupplierRepository suppliers, WarehouseRepository warehouseRepo,
                             WarehouseService warehouses) {
        this.components = components;
        this.suppliers = suppliers;
        this.warehouseRepo = warehouseRepo;
        this.warehouses = warehouses;
    }

    public byte[] export(String type) {
        String t = type.trim().toUpperCase();
        List<FieldDef> fields = DataImportService.fields(t);
        List<List<Object>> rows = switch (t) {
            case DataImportService.ITEMS -> itemRows();
            case DataImportService.SUPPLIERS -> supplierRows();
            default -> stockRows();
        };
        return workbook(title(t), fields, rows, false);
    }

    /** An empty sheet with the right columns, one example row and a help sheet. */
    public byte[] template(String type) {
        String t = type.trim().toUpperCase();
        List<FieldDef> fields = DataImportService.fields(t);
        List<Object> example = switch (t) {
            case DataImportService.ITEMS -> List.of("", "LM358 Op-amp", "IC", "Op-amp", "LM358", "pcs", 50, 10, 100, 50, 12.5, "8901234567890", "A", 2, 4, "", 7, "Dual op-amp, DIP-8");
            case DataImportService.SUPPLIERS -> List.of("", "Acme Components", "Ravi Kumar", "+91 98765 43210", "sales@acme.example", "Pune, Maharashtra", "27ABCDE1234F1Z5", "");
            default -> List.of("C0001", "", "", 120, "");
        };
        List<List<Object>> rows = new ArrayList<>();
        rows.add(example);
        return workbook(title(t), fields, rows, true);
    }

    public static String fileName(String type, boolean template) {
        return title(type.trim().toUpperCase()).toLowerCase().replace(' ', '-') + (template ? "-template" : "") + ".xlsx";
    }

    private static String title(String type) {
        return switch (type) {
            case DataImportService.ITEMS -> "Items";
            case DataImportService.SUPPLIERS -> "Suppliers";
            default -> "Stock by location";
        };
    }

    // ---- rows --------------------------------------------------------------------------------

    private List<List<Object>> itemRows() {
        Map<Long, String> supplierNames = new HashMap<>();
        for (Supplier s : suppliers.findAll()) supplierNames.put(s.getId(), s.getSupplierName());
        List<List<Object>> out = new ArrayList<>();
        components.findAll().stream()
                .filter(c -> c.getStatus() != ComponentStatus.ARCHIVED)
                .sorted(Comparator.comparing(ComponentItem::getComponentName, String.CASE_INSENSITIVE_ORDER))
                .forEach(c -> out.add(java.util.Arrays.asList(
                        c.getItemCode(), c.getComponentName(), c.getCategory() == null ? null : c.getCategory().getName(),
                        c.getType(), c.getValue(), c.getUnit(), c.getQuantity(), c.getMinimumQuantity(), c.getMaxQuantity(),
                        c.getReorderQty(), c.getUnitPrice(), c.getBarcode(), c.getRackNo(), c.getShelfNo(), c.getBinNo(),
                        c.getPreferredSupplierId() == null ? null : supplierNames.get(c.getPreferredSupplierId()),
                        c.getLeadTimeDays(), c.getDescription())));
        return out;
    }

    private List<List<Object>> supplierRows() {
        List<List<Object>> out = new ArrayList<>();
        suppliers.findAll().stream()
                .filter(s -> !"ARCHIVED".equalsIgnoreCase(s.getStatus()))
                .sorted(Comparator.comparing(Supplier::getSupplierName, String.CASE_INSENSITIVE_ORDER))
                .forEach(s -> out.add(java.util.Arrays.asList(s.getSupplierCode(), s.getSupplierName(), s.getContactPerson(),
                        s.getPhone(), s.getEmail(), s.getAddress(), s.getTaxNumber(), s.getNotes())));
        return out;
    }

    private List<List<Object>> stockRows() {
        List<List<Object>> out = new ArrayList<>();
        for (Warehouse w : warehouseRepo.findAllByOrderByIsDefaultDescNameAsc()) {
            if (!w.isActiveLocation()) continue;
            for (LocationStock s : warehouses.stock(w.getId(), null)) {
                out.add(java.util.Arrays.asList(s.itemCode(), s.componentName(), w.getName(), s.quantity(), s.unitPrice()));
            }
        }
        return out;
    }

    // ---- workbook ----------------------------------------------------------------------------

    private byte[] workbook(String title, List<FieldDef> fields, List<List<Object>> rows, boolean help) {
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            XSSFCellStyle head = wb.createCellStyle();
            head.setFillForegroundColor(new XSSFColor(new byte[] {(byte) 0x1F, (byte) 0x3A, (byte) 0x68}, null));
            head.setFillPattern(FillPatternType.SOLID_FOREGROUND);
            Font white = wb.createFont();
            white.setBold(true);
            white.setColor(IndexedColors.WHITE.getIndex());
            head.setFont(white);
            head.setBorderBottom(BorderStyle.THIN);
            XSSFCellStyle required = wb.createCellStyle();
            required.cloneStyleFrom(head);
            required.setFillForegroundColor(new XSSFColor(new byte[] {(byte) 0xC1, (byte) 0x52, (byte) 0x4A}, null));
            CellStyle money = wb.createCellStyle();
            money.setDataFormat(wb.createDataFormat().getFormat("#,##0.00"));

            Sheet sheet = wb.createSheet(title);
            Row h = sheet.createRow(0);
            for (int i = 0; i < fields.size(); i++) {
                Cell c = h.createCell(i);
                c.setCellValue(fields.get(i).label());
                c.setCellStyle(fields.get(i).required() ? required : head);
            }
            int r = 1;
            for (List<Object> row : rows) {
                Row x = sheet.createRow(r++);
                for (int i = 0; i < row.size() && i < fields.size(); i++) {
                    Object v = row.get(i);
                    if (v == null || "".equals(v)) continue;
                    Cell c = x.createCell(i);
                    if (v instanceof Number n) {
                        c.setCellValue(n.doubleValue());
                        if (v instanceof BigDecimal) c.setCellStyle(money);
                    } else {
                        c.setCellValue(String.valueOf(v));
                    }
                }
            }
            sheet.createFreezePane(0, 1);
            if (!rows.isEmpty()) sheet.setAutoFilter(new org.apache.poi.ss.util.CellRangeAddress(0, rows.size(), 0, fields.size() - 1));
            for (int i = 0; i < fields.size(); i++) {
                sheet.autoSizeColumn(i);
                sheet.setColumnWidth(i, Math.min(Math.max(sheet.getColumnWidth(i) + 512, 3000), 14000));
            }

            if (help) {
                Sheet hs = wb.createSheet("How to fill");
                Row hh = hs.createRow(0);
                String[] cols = {"Column", "Required", "Notes"};
                for (int i = 0; i < cols.length; i++) {
                    hh.createCell(i).setCellValue(cols[i]);
                    hh.getCell(i).setCellStyle(head);
                }
                int i = 1;
                for (FieldDef f : fields) {
                    Row x = hs.createRow(i++);
                    x.createCell(0).setCellValue(f.label());
                    x.createCell(1).setCellValue(f.required() ? "Yes" : "");
                    x.createCell(2).setCellValue(f.hint() == null ? "" : f.hint());
                }
                Row tip = hs.createRow(i + 1);
                tip.createCell(0).setCellValue("Fill the first sheet, then upload it under Import / Export. You'll see a check of every row before anything is saved.");
                hs.setColumnWidth(0, 6500);
                hs.setColumnWidth(1, 3000);
                hs.setColumnWidth(2, 16000);
            }
            wb.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new IllegalStateException("Could not build the Excel file", e);
        }
    }
}
