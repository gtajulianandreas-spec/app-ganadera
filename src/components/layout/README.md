# Application Navigation & Layout Shell

## Overview
Renders the top application header, desktop navigation sidebar, and mobile touch-friendly bottom tab bar with notch-safe insets, farm selectors, role switchers, global search, and quick action drawers.

## Interface
- `[Navbar.tsx:Navbar]`: Responsive top bar featuring breadcrumbs, global search input, alerts bell, account/role switcher dropdown, and system tools menu.
- `[Sidebar.tsx:Sidebar]`: Desktop sticky sidebar and mobile drawer with farm selector, entity counters for cattle, pregnancies, and active milkers, and sync status footer.
- `[Sidebar.tsx:AppTab]`: Union type defining application navigation view states.
- `[MobileTabBar.tsx:MobileTabBar]`: Mobile bottom bar providing 5 primary touch targets (Ganado, Preñez, (+) Acción, Ordeño, Más) plus a quick-action sheet and slide-up module drawer.

## Invariants
- On mobile screens (`< md`), `Navbar` displays compact branding, breadcrumb, and action controls to prevent icon collision, while `MobileTabBar` is hidden on `md+` (`[Navbar.tsx:Navbar]`, `[MobileTabBar.tsx:MobileTabBar]`).
- Layout bars conform to safe-area insets (`safe-top` in `Navbar` and `safe-bottom` in `MobileTabBar`) (`[Navbar.tsx:Navbar]`, `[MobileTabBar.tsx:MobileTabBar]`).
- The `'admin'` navigation item in `Sidebar` is restricted to the super-admin account (`[Sidebar.tsx:Sidebar]`).
- Open dropdowns and mobile drawers close on `Escape` keydown or outside `mousedown` (`[Navbar.tsx:Navbar]`, `[Sidebar.tsx:Sidebar]`).

## Side Effects
- Triggers navigation tab state changes, farm selection, role switching, and modal open events across the root application (`[Navbar.tsx:Navbar]`, `[Sidebar.tsx:Sidebar]`, `[MobileTabBar.tsx:MobileTabBar]`).
- Subscribes to `pwaManager` install prompt state and triggers PWA installation (`[Navbar.tsx:handleInstallClick]`).
- Subscribes to `syncEngine.subscribeStatus` and triggers manual sync via `syncEngine.triggerSync()` (`[Sidebar.tsx:Sidebar]`).
- Attaches and cleans up `mousedown` and `keydown` listeners on `document` (`[Navbar.tsx:Navbar]`, `[Sidebar.tsx:Sidebar]`).

## Verification
Run: `npm run check`
