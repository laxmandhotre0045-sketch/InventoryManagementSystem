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
