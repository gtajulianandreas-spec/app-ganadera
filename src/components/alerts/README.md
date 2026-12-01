# Smart Livestock Alerts Center

## Overview
Aggregates critical operational notifications: pharmacological withdrawal periods (food safety), impending dry-off dates, projected calvings, estrus cycles, and life-stage transitions.

## Interface
- `SmartAlertsModal` (`[SmartAlertsModal.tsx:SmartAlertsModal]`): Unified alerts center modal accepting `SmartAlertsModalProps` (`[SmartAlertsModal.tsx:SmartAlertsModalProps]`) with category filtering (`all`, `withdrawal`, `dry_off`, `calving`, `transition`) and 1-tap navigation to affected module tabs.
- `SmartAlertItem` (`[SmartAlertsModal.tsx:SmartAlertItem]`): Interface representing an actionable alert entity with `category`, `severity`, `title`, `subtitle`, optional `animalTag`, `dateOrDays`, and `targetTab`.

## Invariants
- Alerts are filtered strictly by `selectedCategory` or shown in full when `'all'` is selected (`[SmartAlertsModal.tsx:filteredAlerts]`).
- Critical alert count (`countCritical`) drives the urgent safety header banner (`[SmartAlertsModal.tsx:countCritical]`).

## Side Effects
- Invokes parent navigation callback `onNavigateTab` and closes the modal via `onClose` when an alert's action button is clicked (`[SmartAlertsModal.tsx:SmartAlertsModal]`).

## Verification
- Run: `npm run check`
