# Account & Security Settings Modal

## Overview
Provides a tabbed account management dialog allowing authenticated users to update their profile and email, manage linked OAuth/password identities, change passwords, inspect or revoke active sessions, export personal data, and permanently delete their account under Ley 1581 de 2012.

## Interface
- `AccountSecurityModal` (`[AccountSecurityModal.tsx:AccountSecurityModal]`): Modal component accepting `AccountSecurityModalProps` (`[AccountSecurityModal.tsx:AccountSecurityModalProps]`) with an `onClose` callback.
- `ActiveSessionItem` (`[AccountSecurityModal.tsx:ActiveSessionItem]`): Session descriptor rendered in the active sessions list.

## Invariants
- Account deletion requires exact confirmation text `'ELIMINAR MI CUENTA'` and online connectivity before invoking the delete endpoint (`[AccountSecurityModal.tsx:handleDeleteAccount]`).
- Changing an email address or password when a local password identity exists requires supplying `currentPassword` (`[AccountSecurityModal.tsx:handleSaveProfile]`, `[AccountSecurityModal.tsx:handleChangePassword]`).
- New passwords must be between 10 and 128 characters (`[AccountSecurityModal.tsx:AccountSecurityModal]`).

## Side Effects
- Issues authenticated HTTP requests via `apiFetch` to `/api/account/profile` (`PATCH`, `GET`, `DELETE`), `/api/account/change-password` (`POST`), and `/api/account/sessions` (`GET`, `DELETE`) (`[AccountSecurityModal.tsx:loadSessions]`, `[AccountSecurityModal.tsx:handleSaveProfile]`, `[AccountSecurityModal.tsx:handleChangePassword]`, `[AccountSecurityModal.tsx:handleRevokeSession]`, `[AccountSecurityModal.tsx:handleRevokeOthers]`, `[AccountSecurityModal.tsx:handleDeleteAccount]`).
- Triggers JSON file download in the browser when exporting account data and calls `refreshSession` or `logout` on `AuthContext` (`[AccountSecurityModal.tsx:AccountSecurityModal]`).

## Verification
- Run: `npm run check`
