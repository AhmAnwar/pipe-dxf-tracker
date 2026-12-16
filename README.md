# Infrastructure Tracker App

A local web application for civil and infrastructure engineers to track pipe network execution status directly from **DXF** drawings, monitor real-time progress metrics, and export formatted executive **PDF** reports, colored engineering drawings, and **Excel / CSV** quantity schedules.

---

## Key Features

1. **DXF Parser & High-Performance CAD Renderer**:
   - Drag-and-drop or browse `.dxf` files (plus a built-in sample pipe network DXF).
   - Parses `LINE`, `LWPOLYLINE`, `POLYLINE`, `ARC` (including bulge arcs), and `BLOCK`/`INSERT` entities with automatic length calculation and `$INSUNITS` detection.
   - Automatic origin normalization and IQR outlier filtering for large survey/UTM coordinates and 100,000+ entity drawings using chunked GPU stroke batching.
   - Interactive canvas tools: smooth Zoom, Pan, Fit to Screen, single-click and drag Box Select (`Shift+Click` to add).

2. **English Layer Keyword Auto-Sorting & Manual Overrides**:
   - Automatic case-insensitive classification of DXF layers using customizable **Pipe Keywords** (`PIPE`, `NET`, `WATER`, `SEWER`, `FORCE`, `MAIN`, `IRRIG`, `DRAIN`, `UPVC`, `HDPE`, `GRP`, `DI`, `FF`) and priority **Exclude/Reference Keywords** (`ROAD`, `CURB`, `BLDG`, `BUILD`, `TEXT`, `DIM`, `TITLE`, `BORDER`, `FRAME`, `HATCH`, `CONTOUR`, `MH`, `MANHOLE`, `GRID`, `AXIS`).
   - Clear `Auto (KEYWORD)` / `Manual` badges, 1-click toggles between **Pipe Lines**, **Reference**, and **Excluded/Hidden**, plus **Isolate Layer**.

3. **Customizable Execution Statuses & Live Dashboard**:
   - Default statuses: **Not Started** (`#9E9E9E`), **Excavation** (`#D97706`), **Installation** (`#2563EB`), **Backfilling** (`#EAB308`), and **Testing** (`#16A34A`).
   - Edit status names/colors with a Color Picker or add/delete custom statuses with instant canvas updates.
   - Edit line codes, diameters, and field notes individually or in batches.

4. **Local Persistence & Exports (PDF / Excel / CSV / JSON)**:
   - Automatic local persistence in IndexedDB and LocalStorage (preserving keywords, layer classifications, and progress).
   - Export/import `.json` project snapshots.
   - Generate multi-page **PDF** reports combining the Executive Summary, Pipe Schedule, and a colored engineering drawing with Legend, North Arrow, Scale Bar, and Title Block.
   - Export quantity schedules as **Excel (`.xlsx`)** and **CSV (`.csv`)**.

---

## Running Locally

```bash
# Install dependencies
npm install

# Start local dev server
npm run dev

# Build production bundle
npm run build
```

Open `http://localhost:5173/` in your browser.
