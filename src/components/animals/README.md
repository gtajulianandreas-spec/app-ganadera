# Livestock Inventory & Individual Cow Management Components

## Overview
Provides visual lists, grid views, detailed medical/production histories, photo capturing, visual search matching, and life-stage transition configuration dialogs for cattle.

## Interface
- `AnimalList` (`[AnimalList.tsx:AnimalList]`): Main inventory table and photo grid accepting `AnimalListProps` (`[AnimalList.tsx:AnimalListProps]`) with purpose-scoped KPIs, breed/gender/stage/lot filters, sorting, and Excel export.
- `AnimalDetailModal` (`[AnimalDetailModal.tsx:AnimalDetailModal]`): Modal dialog accepting `AnimalDetailModalProps` (`[AnimalDetailModal.tsx:AnimalDetailModalProps]`) showing lifetime milestones, weight history, lactation records, reproductive checks, veterinary logs, and inline profile/photo editing.
- `CreateAnimalModal` (`[CreateAnimalModal.tsx:CreateAnimalModal]`): Form modal accepting `CreateAnimalModalProps` (`[CreateAnimalModal.tsx:CreateAnimalModalProps]`) for registering new animals with GPS capture, ear tag assignment, RFID scanning, and photo upload.
- `StageTransitionModal` (`[StageTransitionModal.tsx:StageTransitionModal]`): Configuration modal accepting `StageTransitionModalProps` (`[StageTransitionModal.tsx:StageTransitionModalProps]`) for customizing farm-level life-stage age thresholds (`calf`, `weaned`, `juvenile`, `adult`) and batch-reclassifying animals.
- `VisualSearchModal` (`[VisualSearchModal.tsx:VisualSearchModal]`): Photo-driven modal accepting `VisualSearchModalProps` (`[VisualSearchModal.tsx:VisualSearchModalProps]`) for identifying cattle by comparing uploaded/captured photos against the herd's visual features.

## Invariants
- Ear tag code (`earTagCode`) is mandatory and must be unique within the destination farm; electronic RFID (`electronicId`), when provided, must be globally unique across all farms (`[CreateAnimalModal.tsx:handleSubmit]`, `[AnimalDetailModal.tsx:handleSaveProfile]`).
- Birth date changes trigger stage recalculation suggestions via `StageTransitionEngine` (`[CreateAnimalModal.tsx:handleBirthDateChange]`).
- Purpose KPIs in `AnimalList` are scoped to the active `purposeFilter` so dairy and beef weights do not mix (`[AnimalList.tsx:AnimalList]`).

## Side Effects
- Mutates `db.animals`, `db.reproductionEvents`, `db.farms`, and `db.syncOutbox` via `saveEntityWithOutbox` or `db.*.update`/`put` + `syncEngine.queueAction` (`[CreateAnimalModal.tsx:handleSubmit]`, `[AnimalDetailModal.tsx:handleSaveProfile]`, `[AnimalDetailModal.tsx:handleSaveQuickReproCheck]`, `[AnimalDetailModal.tsx:handleUpdatePhoto]`, `[StageTransitionModal.tsx:handleSaveConfig]`, `[StageTransitionModal.tsx:handleApplyTransitions]`).
- Reads `db.milkingRecords`, `db.weightRecords`, `db.reproductionEvents`, and `db.healthRecords` in `AnimalDetailModal` (`[AnimalDetailModal.tsx:AnimalDetailModal]`).
- Invokes browser geolocation via `GpsService.getCurrentLocation` (`[CreateAnimalModal.tsx:handleCaptureGps]`), Excel export download via `ExcelService.exportAnimalsToExcel` (`[AnimalList.tsx:handleExportExcel]`), and client-side image compression/feature extraction via `VisualSearchService` (`[VisualSearchModal.tsx:handleFileUpload]`, `[VisualSearchModal.tsx:runSearch]`).

## Verification
- Run: `npm run check`
