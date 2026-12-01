# Livestock Health, Veterinary & Withdrawal Tracking

## Overview
Manages treatments, vaccinations, antiparasitics, mastitis care, exact dosages (`ml`, `cc`, `mg`, `g`, `dosis`, `tableta`, `spray`), route of administration, and calculates mandatory withdrawal periods for milk and meat safety.

## Interface
- `[HealthRecordsView.tsx:HealthRecordsView]`: Veterinary ledger, active milk/meat withdrawal quarantine banners, KPI summary cards, type filters, and treatment entry modal with GPS tagging.

## Invariants
- Animals with `safeMilkDate >= todayStr` or `safeMeatDate >= todayStr` must surface active quarantine alert banners and row-level withdrawal badges for food safety (`[HealthRecordsView.tsx:HealthRecordsView]`).
- Withdrawal safety dates (`safeMilkDate`, `safeMeatDate`) are derived by adding `withdrawalDaysMilk` and `withdrawalDaysMeat` to the treatment `date` (`[HealthRecordsView.tsx:handleSave]`).
- Batch numbers (`batchNumber`) and expiration dates (`expirationDate`) are captured in the treatment form for biological traceability (`[HealthRecordsView.tsx:handleSave]`).

## Side Effects
- Mutates `db.healthRecords` and enqueues sync actions in `db.syncOutbox` via `saveEntityWithOutbox` (`[HealthRecordsView.tsx:handleSave]`).
- Queries GPS coordinates via `GpsService.getCurrentLocation` when tagging treatment locations in the field (`[HealthRecordsView.tsx:handleCaptureGps]`).

## Verification
Run: `npm run check`
