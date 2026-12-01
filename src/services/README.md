# Domain Calculation & Business Services

## Overview
Houses computational services, zootechnical formulas, alert aggregation, financial KPI engines, geolocation geofencing, Excel import/export processing, local breed photo resolution, and client-side computer vision image comparison utilities.

## Interface
- `AiAssistantService`: Herd snapshot aggregation (`getHerdSnapshot`) and guarded farm/external advisory engine (`queryAssistant`) with online `/api/ai/chat` support and deterministic offline fallback (`[aiAssistant.ts:AiAssistantService]`).
- `computeSmartAlerts`, `SmartAlertsInput`: Pure deterministic computation of pharmacological withdrawal, mandatory dry-off, imminent calving, and life-stage transition alerts (`[alertsEngine.ts:computeSmartAlerts]`, `[alertsEngine.ts:SmartAlertsInput]`).
- `ExcelService`, `parseExcelDate`, `ImportPreviewRow`: Excel template generation, spreadsheet parsing, batch animal import, and livestock spreadsheet export (`[excelService.ts:ExcelService]`, `[excelService.ts:parseExcelDate]`, `[excelService.ts:ImportPreviewRow]`).
- `FinancialEngine`: Cost per liter, cost per kg gain, gross margins, and monthly break-even algorithms (`[financialEngine.ts:FinancialEngine]`).
- `GpsService`, `GpsCoordinateResult`, `FarmGeofenceValidation`: HTML5 Geolocation capture, Haversine distance, farm boundary geofencing, and Google Maps link generation (`[gpsService.ts:GpsService]`, `[gpsService.ts:GpsCoordinateResult]`, `[gpsService.ts:FarmGeofenceValidation]`).
- `ReproductionEngine`: Gestation calculations (*Bos taurus* 283d vs *Bos indicus* 292d), dry-off dates, estrus windows, and calving intervals (`[reproductionEngine.ts:ReproductionEngine]`).
- `StageTransitionEngine`, `DEFAULT_STAGE_CONFIG`, `StageTransitionCandidate`: Age computation from birth dates, life-stage threshold recommendations, and batch stage updates (`[stageTransitionEngine.ts:StageTransitionEngine]`, `[stageTransitionEngine.ts:DEFAULT_STAGE_CONFIG]`, `[stageTransitionEngine.ts:StageTransitionCandidate]`).
- `VisualSearchService`, `ImageFeatureVector`, `VisualMatchResult`: Client-side image compression, 24-bin RGB color histogram and hue feature extraction, and weighted photo matching (`[visualSearchService.ts:VisualSearchService]`, `[visualSearchService.ts:ImageFeatureVector]`, `[visualSearchService.ts:VisualMatchResult]`).
- `BREED_PHOTO_URLS`, `COMMON_CATTLE_BREEDS`, `getDefaultBreedPhoto`, `resolveAnimalPhoto`, `samplePhotos`: Local breed photograph mappings in `/images/breeds/` and legacy SVG URL fallback resolution (`[samplePhotos.ts:BREED_PHOTO_URLS]`, `[samplePhotos.ts:COMMON_CATTLE_BREEDS]`, `[samplePhotos.ts:getDefaultBreedPhoto]`, `[samplePhotos.ts:resolveAnimalPhoto]`, `[samplePhotos.ts:samplePhotos]`).

## Invariants
- Computational algorithms (`[alertsEngine.ts:computeSmartAlerts]`, `[financialEngine.ts:FinancialEngine]`, `[reproductionEngine.ts:ReproductionEngine]`, `[stageTransitionEngine.ts:StageTransitionEngine]`) remain deterministic and resilient to incomplete historical records.
- `[reproductionEngine.ts:ReproductionEngine.getGestationPeriodDays]` differentiates *Bos taurus* (283 days) from *Bos indicus* (292 days when zebu breed composition >= 50%), as well as buffalo (310d), ovine/caprine (150d), porcine (114d), and equine (335d).
- `[aiAssistant.ts:AiAssistantService.queryAssistant]` enforces a 400-character limit, prompt-injection pattern filtering, and a 2-second rate limit for non-greeting queries.
- `[visualSearchService.ts:VisualSearchService.compressImage]` downscales and compresses images on the client side (default 800px max, 80% JPEG) to avoid exceeding IndexedDB quota.

## Side Effects
- `[aiAssistant.ts:AiAssistantService]` reads IndexedDB collections, reads `document.cookie` (`ag_csrf`), and sends `POST /api/ai/chat` requests when online.
- `[excelService.ts:ExcelService.commitImport]` and `[stageTransitionEngine.ts:StageTransitionEngine.applyTransitions]` write to `db.animals` and enqueue sync actions via `syncEngine.bulkQueueActions`.
- `[gpsService.ts:GpsService.getCurrentLocation]` requests device GPS sensor permissions via `navigator.geolocation`.
- `[visualSearchService.ts:VisualSearchService]` allocates HTML5 `<canvas>` and `Image` elements for compression and pixel extraction.

## Verification
- Run: `npm run check`
