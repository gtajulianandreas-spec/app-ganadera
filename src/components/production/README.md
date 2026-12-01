# Milk & Weight Production Views

## Overview
Renders daily milking log entries (AM/PM shifts), fat percentages, calf consumption, herd milk production charts, scale weighing history (manual and Bluetooth simulation), and Average Daily Gain (ADG / GDP) tracking.

## Interface
- `[MilkRecordsView.tsx:MilkRecordsView]`: Daily milking ledger, 14-day herd milk production area chart, and per-cow yield logger modal.
- `[WeightRecordsView.tsx:WeightRecordsView]`: Scale weighing journal, GDP calculation, manual/Bluetooth scale mode selector, and weight logger modal.

## Invariants
- Milking records enforce valid shift enumerations (`'AM'` or `'PM'`) (`[MilkRecordsView.tsx:MilkRecordsView]`).
- Weight gains (`averageDailyGainKg` / GDP) are computed relative to the immediate previous weighing event in `db.weightRecords` sorted by `date`, with elapsed days clamped to at least `1` (`[WeightRecordsView.tsx:handleSave]`).

## Side Effects
- Mutates `db.milkingRecords` and enqueues sync actions to `db.syncOutbox` via `saveEntityWithOutbox` (`[MilkRecordsView.tsx:handleSave]`).
- Mutates `db.weightRecords` via `saveEntityWithOutbox` and updates `currentWeightKg` on the affected `db.animals` record (`[WeightRecordsView.tsx:handleSave]`).
- Uses `setTimeout` to simulate Bluetooth scale weight capture (`[WeightRecordsView.tsx:handleSimulateBluetoothScale]`).

## Verification
Run: `npm run check`
