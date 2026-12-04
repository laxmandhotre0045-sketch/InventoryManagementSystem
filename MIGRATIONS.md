# Database migrations (Flyway)

The database schema is owned by **Flyway**, not by Hibernate. Hibernate only *validates*
(`spring.jpa.hibernate.ddl-auto=validate`): if an entity and the database disagree, the
app refuses to start, rather than silently altering production tables.

Migrations live in `Inventory-System-New/src/main/resources/db/migration/` and run
automatically on startup.

## How it works

| Database | What happens on first start with Flyway |
|---|---|
| Brand-new, empty | `V1__baseline.sql` creates every table, then V2, V3… run. |
| Existing (made earlier by Hibernate `ddl-auto=update`) | Flyway marks it as already at V1 (`baseline-on-migrate`) and runs only V2, V3… |

Flyway records what has run in the `flyway_schema_history` table.

## Changing the schema

1. Change the JPA entity.
2. Add a new file with the next number, for example:
   `V2__add_company_table.sql`, `V3__add_sku_to_components.sql`
   - Format: `V<number>__<what_changed>.sql` (two underscores).
   - Write plain MySQL 8 DDL. Add data backfills in the same file when needed.
3. Start the app. Flyway applies the file, then Hibernate validates the entities against it.
4. Commit the entity change and the migration together.

**Never edit a migration that has already been committed or deployed.** Flyway
checksums every file and refuses to start if one changed. To fix a mistake, add a new
migration.

## Multi-company rules (since V2)

Every business table has a `company_id` column, and each company sees only its own rows.

- **New business entity?** Extend `TenantScoped` (`entity/TenantScoped.java`). Hibernate then
  filters every query by the signed-in user's company and fills `company_id` on insert. In the
  migration, add `company_id bigint NOT NULL` plus a FK to `companies(id)`.
- **Business keys** (codes, invoice numbers, names) must be unique **per company**:
  `UNIQUE (company_id, code)`, never `UNIQUE (code)`.
- **Native SQL / JdbcTemplate is not filtered automatically.** Add
  `company_id = :#{T(com.company.inventory.tenant.TenantContext).current()}` (in `@Query`) or pass
  `TenantContext.current()` yourself.
- **Background or startup work** runs as company 1 unless wrapped in `TenantContext.runAs(id, ...)`.
- `users` is not tenant-filtered (sign-in must find the account first); scope user queries by `companyId`.

## Useful tips

- **Fastest way to write the SQL:** start once locally with `DDL_AUTO=update` against a
  throw-away copy of the DB, then diff it with `mysqldump --no-data` and copy the change
  into the new `V<n>__*.sql`. Never use `update` against real data.
- **Turn Flyway off temporarily:** `FLYWAY_ENABLED=false` (for example, when restoring an old
  backup by hand). Remember to turn it back on.
- **Restoring an old backup** made before Flyway existed works without extra steps:
  the next start baselines it at V1 and applies the newer migrations.
- **CI** (`.github/workflows/ci.yml`) boots the app against an empty MySQL on every
  push and pull request, so a missing or broken migration fails the build before it
  reaches a server.
