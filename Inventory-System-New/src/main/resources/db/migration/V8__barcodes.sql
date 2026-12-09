-- F17 barcodes: the maker's / supplier's barcode on a part (EAN-13, UPC, Code 128...).
-- One barcode identifies one part per company, so a scan is never ambiguous. NULLs are allowed
-- many times by a MySQL unique index.
ALTER TABLE components
    ADD COLUMN barcode VARCHAR(64) NULL,
    ADD CONSTRAINT uk_components_company_barcode UNIQUE (company_id, barcode);
