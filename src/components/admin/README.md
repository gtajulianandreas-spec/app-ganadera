# Admin Panel View

## Overview
Exclusive administration dashboard displaying system-wide KPIs (users, verified accounts, active sessions, cloud farms/entities), a searchable user directory with moderation actions, and the 30 most recent security/system audit log events.

## Interface
- `AdminPanelView` (`[AdminPanelView.tsx:AdminPanelView]`): Top-level view component rendering KPIs, user management table, and audit log feed.
- `AdminStats`, `AdminUserRow`, `AuditLogRow` (`[AdminPanelView.tsx:AdminStats]`, `[AdminPanelView.tsx:AdminUserRow]`, `[AdminPanelView.tsx:AuditLogRow]`): Typed data structures for overview metrics, user rows, and audit entries.

## Invariants
- Administrators cannot suspend or reactivate their own account (`isSelf` guard hides the suspend/activate button) (`[AdminPanelView.tsx:AdminPanelView]`).
- User search filters case-insensitively across `email`, `fullName`, and `status` (`[AdminPanelView.tsx:filteredUsers]`).

## Side Effects
- Fetches overview metrics, user list, and audit logs from `/api/admin/overview` via `apiFetch` (`[AdminPanelView.tsx:loadOverview]`).
- Dispatches moderation operations (`verify_email`, `revoke_sessions`, `suspend`, `activate`) to `/api/admin/user-action` and reloads overview state on success (`[AdminPanelView.tsx:handleUserAction]`).

## Verification
- Run: `npm run check`
