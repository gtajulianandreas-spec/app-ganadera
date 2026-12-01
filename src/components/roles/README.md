# Role-Based User Persona Banners

## Overview
Renders contextual, tailored action banners depending on the active user profile (`admin`, `zootechnician`, `investor`, `veterinarian`, `worker`), including a farm selector hero for `admin`.

## Interface
- `[RoleDashboardBanner.tsx:RoleDashboardBanner]`: Contextual header banner presenting farm switching/editing for `admin` and specialized role shortcuts, withdrawal counters, and transition reminders for other roles.

## Invariants
- `admin` role renders the farm summary hero banner with farm picker and edit/create farm controls rather than a specialized persona alert strip (`[RoleDashboardBanner.tsx:RoleDashboardBanner]`).
- Displays actionable badges for active withdrawals (`veterinarian`) and stage transition candidates (`zootechnician`) (`[RoleDashboardBanner.tsx:RoleDashboardBanner]`).

## Side Effects
- Invokes parent navigation and configuration callbacks (`onSelectTab`, `onOpenStageConfig`, `onOpenCreateFarm`, `onEditFarm`) and updates selected farm via `useFarmContext` (`[RoleDashboardBanner.tsx:RoleDashboardBanner]`).
- Attaches and cleans up a `mousedown` listener on `document` to close the farm picker dropdown (`[RoleDashboardBanner.tsx:RoleDashboardBanner]`).

## Verification
Run: `npm run check`
