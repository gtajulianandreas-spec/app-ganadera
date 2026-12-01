# Mobile Simulation & QA Test Harness

## Overview
Allows desktop evaluation of mobile hardware: wraps the UI in realistic physical smartphone frames (iPhone 15 Pro, Samsung Galaxy S24, Pixel 8, Tablet), simulates rural network disconnections, emulates RFID wand reads, and tests bulk data performance.

## Interface
- `DeviceSimulatorFrame` [`DeviceSimulatorFrame.tsx:DeviceSimulatorFrame`]: Viewport wrapper rendering physical device bezels and top QA controls (`DeviceSimulatorFrameProps` [`DeviceSimulatorFrame.tsx:DeviceSimulatorFrameProps`]).
- `MobileTesterDrawer` [`MobileTesterDrawer.tsx:MobileTesterDrawer`]: QA drawer for toggling device frames, injecting mock batches of 25 cattle, simulating Bluetooth scale stabilization, and inspecting IndexedDB memory quotas (`MobileTesterDrawerProps` [`MobileTesterDrawer.tsx:MobileTesterDrawerProps`]).
- `SimulatedDevice` [`MobileTesterDrawer.tsx:SimulatedDevice`]: Union type representing viewport skins (`none`, `iphone15`, `galaxyS24`, `pixel8`, `tablet`).

## Invariants
- When `activeDevice` is `'none'`, `DeviceSimulatorFrame` renders `children` directly; otherwise it constrains the container to standard CSS device dimensions (`DEVICE_DIMENSIONS`) [`DeviceSimulatorFrame.tsx:DeviceSimulatorFrame`].
- `MobileTesterDrawer` returns `null` when `isOpen` is false [`MobileTesterDrawer.tsx:MobileTesterDrawer`].
- Stress testing injects 25 randomized `Animal` records with `status: 'active'` and `version: 1` [`MobileTesterDrawer.tsx:handleInjectStressAnimals`].

## Side Effects
- Mutates `db.animals` via `db.animals.bulkPut` when injecting bulk test cattle, triggers `onRefreshData()`, and plays an audio beep [`MobileTesterDrawer.tsx:handleInjectStressAnimals`].
- Dispatches synthetic `window` `'online'` and `'offline'` events to simulate rural network disconnections [`MobileTesterDrawer.tsx:MobileTesterDrawer`].
- Copies simulated RFID codes via `navigator.clipboard.writeText` and plays audio tones via `playBeep()` [`MobileTesterDrawer.tsx:handleSimulateRfidScan`].
- Queries `navigator.storage.estimate()` and reads `db.animals`, `db.milkingRecords`, `db.weightRecords`, and `db.syncOutbox` to trigger a `.json` diagnostics download [`MobileTesterDrawer.tsx:handleExportDiagnostics`].

## Verification
- Run: `npm run check`
