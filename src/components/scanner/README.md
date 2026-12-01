# Universal Chip, RFID, NFC & Barcode Scanner

## Overview
Connects to mobile device sensors to read electronic ear tags, ruminal boluses, and visual tags using the Web NFC API (`window.NDEFReader`), camera-based Barcode Detection (`window.BarcodeDetector`), and external Bluetooth wand readers (Allflex, Gallagher, Tru-Test).

## Interface
- `UniversalChipScannerModal` [`UniversalChipScannerModal.tsx:UniversalChipScannerModal`]: Multi-tab modal providing NFC tag reading, camera barcode/QR scanning, and manual/Bluetooth stick inputs.
- `UniversalChipScannerModalProps` [`UniversalChipScannerModal.tsx:UniversalChipScannerModalProps`]: Props contract accepting `isOpen`, `onClose`, `animals`, and optional `onSelectAnimal`, `onScannedCode`, and `title`.

## Invariants
- Returns `null` when `isOpen` is false [`UniversalChipScannerModal.tsx:UniversalChipScannerModal`].
- Trims whitespace, ignores empty codes, and triggers `playBeep()` upon successful tag capture [`UniversalChipScannerModal.tsx:handleCodeFound`].
- Scanned serial IDs are matched case-insensitively against `Animal.electronicId` and `Animal.earTagCode` [`UniversalChipScannerModal.tsx:handleCodeFound`].
- Active camera stream tracks are stopped and scan state is reset when switching tabs or closing the modal [`UniversalChipScannerModal.tsx:stopCamera`].

## Side Effects
- Requests NFC hardware permissions and listens for transponders via `window.NDEFReader` on supported Android Chromium devices [`UniversalChipScannerModal.tsx:startNfcScan`].
- Accesses rear camera stream via `navigator.mediaDevices.getUserMedia` and polls `window.BarcodeDetector` every 300ms [`UniversalChipScannerModal.tsx:UniversalChipScannerModal`].
- Synthesizes audio beep tones via `playBeep()` and invokes `onScannedCode` / `onSelectAnimal` callbacks [`UniversalChipScannerModal.tsx:handleCodeFound`].

## Verification
- Run: `npm run check`
