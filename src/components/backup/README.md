# Backup & Atomic Restore Manager

## Overview
Provides manual snapshot exports of the entire IndexedDB database, generating `.backup` files, displaying recent backup history, and supporting full restoration from `.backup`/`.json` files.

## Interface
- `BackupRestoreModal` (`[BackupRestoreModal.tsx:BackupRestoreModal]`): UI dialog accepting `BackupRestoreModalProps` (`[BackupRestoreModal.tsx:BackupRestoreModalProps]`) for generating backup snapshots and restoring data from previous backup files.

## Invariants
- Restoration requires explicit user confirmation before overwriting local IndexedDB state (`[BackupRestoreModal.tsx:handleRestoreFile]`).
- Backup history is loaded in reverse chronological order from `db.backups` (`[BackupRestoreModal.tsx:BackupRestoreModal]`).

## Side Effects
- Reads `db.backups` and invokes `createFullBackup`, `downloadBackupFile`, and `restoreFromBackup` (`[BackupRestoreModal.tsx:handleCreateAndDownload]`, `[BackupRestoreModal.tsx:handleRestoreFile]`).
- Triggers browser file download dialogues for `.backup` exports and invokes `onRestored` + `onClose` after a successful restore (`[BackupRestoreModal.tsx:handleCreateAndDownload]`, `[BackupRestoreModal.tsx:handleRestoreFile]`).

## Verification
- Run: `npm run check`
