-- How many units an equipment record stands for (e.g. 12 identical chairs, 5 multimeters).
-- Existing rows are single items.
ALTER TABLE equipment ADD COLUMN quantity INT NOT NULL DEFAULT 1;
