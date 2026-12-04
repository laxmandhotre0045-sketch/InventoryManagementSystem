# Storage 3D — racks, shelves and bins in 3D

A new **Storage 3D** page shows every rack as a 3D model. Each bin is coloured by stock
(green ok, amber low, red out, grey empty). Search a part or press **Show in 3D** on a
component: the camera glides to the rack, the bin slides out like a drawer, glows, and a
marker bobs above it.

## What changed

Backend (Spring Boot):
- `entity/StorageRack.java` (new table `storage_racks`): rack code, name, shelves, bins per shelf, floor position (X/Z metres), rotation.
- `entity/ComponentItem.java`: two new nullable columns, `shelf_no` and `bin_no`.
- `service/StorageRackService.java`: rack CRUD plus `getLayout()`, which groups every non-archived component into its rack → shelf → bin.
- `controller/StorageRackController.java`: `GET /storage-racks/layout`, `GET/POST/PUT/DELETE /storage-racks`.
- `security/SecurityConfig.java`: GET on `/storage-racks/**` open to ADMIN and USER (editing stays ADMIN only).
- Component request/response/mapper carry `shelfNo` and `binNo`.

Tables are created by Hibernate (`ddl-auto=update`), so no SQL script is needed.

Frontend (React):
- `components/storage3d/warehouseScene.js`: the 3D scene in plain three.js (racks, bins, animations, click/hover).
- `pages/Storage3DPage.jsx`: the page (search, bin details, rack list, Add/Edit rack dialog).
- `api/storageRackApi.js`, a route at `/storage-3d`, a sidebar item, Shelf and Bin fields in the component form, and a **Show in 3D** link in the component details drawer.
- `package.json`: adds `three`.

## How racks are matched

Nothing about entering components changes. A component's **Rack No** is matched to a rack's
code after removing case, spaces, dashes and a leading word "Rack". So `Rack A-12`, `a12`
and `A 12` are all rack `A12`.

- Racks that components mention but nobody has registered still appear (grey sign, default 4 × 6 bins). An admin presses the pencil icon to set the real shelf/bin count and position.
- Components with a rack but no shelf/bin are listed as "bin not set". Locating one flies to its rack.

## Install and run

```bash
cd inventory-management-system-frontend
npm install           # installs three.js (added to package.json)
npm run dev
```

Rebuild the backend as usual (`./mvnw spring-boot:run` or your Docker build).

## Using real 3D models (optional)

The racks are drawn from data, so they always match the database. If you also have a
model of the room or the actual rack (a `.glb` file from Blender, SketchUp, etc.), put it in
`public/models/` and load it into the same scene with `GLTFLoader` from
`three/examples/jsm/loaders/GLTFLoader.js`. Keep the bins data-driven so they can still
change colour and slide out.

## Rendering quality and performance

- Lighting comes from an environment map of the lab itself, with Neutral tone mapping so
  real colours (yellow organiser, green floor, stock colours) stay true.
- Ambient occlusion, a glowing outline on the located drawer, and multisampled edges.
- The scene draws only when something changes, so an idle tab uses no GPU. Shadows are
  drawn once per layout, and each drawer's loose parts are one mesh.
- **Render quality** button (gauge icon): Auto / High / Medium / Low. Auto steps down by
  itself on slow machines. The choice is remembered per browser.

## Pick list, alerts, floor plan, scanners

- **Picks tab**: collect parts with **+** (search results, open drawer) or **Add from BOM**.
  The room shows the shortest walk past every drawer (arrow path on the floor, numbered
  badges). **N** / **P** step through the stops and open each drawer.
- **Alerts** (key **L**): out/low counts on every unit tag; only drawers needing attention
  stay lit.
- **Floor plan** (key **M**): top-down map with your position; click a unit to fly to it.
- **USB barcode / QR / RFID readers**: scanning a drawer label, a drawer code
  (`A1-S3-B2`), an item code or a part name opens that drawer. Scanning a part on the pick
  list ticks it off.

## Confirmed picks (stock out)

**Confirm & update stock** on the Picks tab takes the parts out of stock on the server.

- **All or nothing.** Every part is row-locked first, then checked. If any part is short,
  archived or gone, nothing changes and the answer lists every problem line (HTTP 409).
- **Same records as a normal stock-out.** Each line writes a `STOCK_OUT` row in
  `inventory_transactions` (remarks name the pick and drawer). The pick is written to
  `audit_logs` (action `STORAGE_PICK`).
- **No double deduction.** The browser sends a random `clientRequestId` with each confirm;
  a repeat of the same id (double click, network retry) returns the first pick unchanged.
- **History**: who picked what, when, from which drawer and for which work order, with
  stock before → after. Exports to CSV for Excel or an ERP.

| Endpoint | Permission |
|---|---|
| `POST /api/storage-picks` | Stock adjust (`STOCK_ADJUST`) |
| `GET /api/storage-picks?page=&size=&componentId=` | Storage view (`STORAGE_VIEW`) |
| `GET /api/storage-picks/{id}` | Storage view (`STORAGE_VIEW`) |

Database: Flyway migration `V4__storage_picks.sql` adds `storage_picks` and
`storage_pick_lines` (both scoped by `company_id`). It runs by itself on the next start.

