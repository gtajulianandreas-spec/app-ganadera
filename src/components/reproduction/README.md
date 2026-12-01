# Reproduction & Breeding Management Dashboard

## Overview
Tracks artificial insemination, natural services, pregnancy palpation checks, calving projections, dry-off deadlines, estrus/heat monitoring, and intramammary dry-cow therapy logging.

## Interface
- `[ReproductionDashboard.tsx:ReproductionDashboard]`: Comprehensive dashboard with pregnancy metrics, upcoming calving timelines, cyclic estrus monitoring, gestation registry table, and dry-off therapy logger.

## Invariants
- Mandatory dry-off dates (60 days prior to projected calving) and projected calving dates are calculated via `ReproductionEngine.calculateDates`, respecting species/breed differences (`Bos taurus` vs `Bos indicus`) (`[ReproductionDashboard.tsx:handleSaveEvent]`).
- Cyclic heat alert windows (18–24 days post-insemination) are evaluated via `ReproductionEngine.isHeatAlertWindow` (`[ReproductionDashboard.tsx:ReproductionDashboard]`).

## Side Effects
- Mutates `db.reproductionEvents` and enqueues sync actions to `db.syncOutbox` via `saveEntityWithOutbox` (`[ReproductionDashboard.tsx:handleSaveEvent]`, `[ReproductionDashboard.tsx:handleSaveDryOff]`).

## Verification
Run: `npm run check`
