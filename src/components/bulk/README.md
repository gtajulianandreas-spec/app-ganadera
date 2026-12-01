# Bulk Excel & Livestock Spreadsheet Import

## Overview
Parses external spreadsheets (`.xlsx`, `.xls`, `.csv`), validates row schemas, displays a live preview of valid and invalid rows, optionally assigns a destination lot, and performs batch transactions to import entire herds.

## Interface
- `BulkManagerModal` (`[BulkManagerModal.tsx:BulkManagerModal]`): Modal dialog accepting `BulkManagerModalProps` (`[BulkManagerModal.tsx:BulkManagerModalProps]`) for downloading templates, uploading spreadsheets, inspecting parsed rows, and confirming batch imports.

## Invariants
- Commit action is disabled unless at least one parsed row is valid (`validCount > 0`) and no import is currently processing (`[BulkManagerModal.tsx:BulkManagerModal]`).
- When `currentFarmId` is `'all'` or omitted, imports target `'farm-1'` by default (`[BulkManagerModal.tsx:BulkManagerModal]`).

## Side Effects
- Generates and downloads `Plantilla_Importacion_Ganado.xlsx` via `ExcelService.generateTemplate` and a temporary anchor element (`[BulkManagerModal.tsx:handleDownloadTemplate]`).
- Parses uploaded files via `ExcelService.parseSpreadsheet` (`[BulkManagerModal.tsx:handleFileChange]`) and commits valid rows via `ExcelService.commitImport`, then notifies `onImportCompleted` (`[BulkManagerModal.tsx:handleCommit]`).

## Verification
- Run: `npm run check`
