# Components

## Overview
Modular React UI components, feature dashboards, dialogs, legal views, layout shells, and design-system primitives for MUUMORIA.

## Subdirectories & Boundaries
- [account](./account/README.md) - Tabbed account management modal for profile/email updates, password changes, linked identity display, active session revocation, JSON data export, and account deletion.
- [admin](./admin/README.md) - Exclusive administration dashboard displaying system KPIs, searchable user directory with moderation actions, and the latest 30 audit log events.
- [ai](./ai/README.md) - Conversational AI assistant modal supporting automatic, local-herd, and external-consultant modes with quick-prompt chips and structured data cards.
- [alerts](./alerts/README.md) - Unified livestock alerts center modal aggregating pharmacological withdrawals, dry-off reminders, projected calvings, heats, and stage transitions.
- [animals](./animals/README.md) - Cattle inventory table/grid, individual animal detail & edit modal, creation form with GPS/RFID/photo support, life-stage threshold configurator, and visual photo search modal.
- [auth](./auth/README.md) - Multi-mode authentication modal for login, registration with Ley 1581/2012 consents, Google OAuth, password recovery/reset, and email verification.
- [backup](./backup/README.md) - Backup and restore dialog for exporting full IndexedDB snapshots (.backup), viewing backup history, and restoring from .backup/.json files.
- [bulk](./bulk/README.md) - Bulk livestock spreadsheet import modal for downloading .xlsx templates, parsing .xlsx/.xls/.csv files, previewing validation results, and committing batch imports.
- [farms](./farms/README.md) - Modal dialog for creating or editing farm properties with area, purpose, currency, country, and default breed configuration.
- [finance](./finance/README.md) - Unit economics financial dashboard (milk/beef costs, margins, break-even, Recharts bar chart, ledger, transaction modal) and executive investor portfolio valuation view.
- [health](./health/README.md) - Manages treatments, vaccinations, antiparasitics, mastitis care, exact dosages, route of administration, and mandatory milk/meat withdrawal periods.
- [layout](./layout/README.md) - Renders the top application header, desktop navigation sidebar, and mobile bottom tab bar with safe-area insets, farm selectors, role switchers, global search, and quick action drawers.
- [legal](./legal/README.md) - Provides MUUMORIA's Privacy Policy and Terms of Service content, a standalone legal page view (/privacidad, /terminos), and an in-app modal viewer.
- [onboarding](./onboarding/README.md) - Introduces first-time ranchers and testers to the application, offering demo herd exploration or clean farm startup, alongside cloud backup/auth prompts and legal links.
- [production](./production/README.md) - Renders daily milking log entries (AM/PM shifts), herd milk production charts, scale weighing history (manual and Bluetooth simulation), and Average Daily Gain (ADG / GDP) tracking.
- [reproduction](./reproduction/README.md) - Tracks artificial insemination, natural services, pregnancy palpation checks, calving projections, dry-off deadlines, cyclic estrus monitoring, and intramammary dry-cow therapy logging.
- [roles](./roles/README.md) - Renders contextual, tailored action banners depending on the active user profile (admin, zootechnician, investor, veterinarian, worker), including a farm selector hero for admin.
- [scanner](./scanner/README.md) - Universal Chip, RFID, NFC & Barcode Scanner modal supporting Web NFC, camera BarcodeDetector, and Bluetooth wand/manual input.
- [share](./share/README.md) - Pilot Sharing & WhatsApp Feedback Modal providing QR code installation, WhatsApp invitation links, and diagnostic feedback submission.
- [testing](./testing/README.md) - Mobile Simulation & QA Test Harness providing physical device viewport frames, hardware/network emulators, bulk data stress injection, and diagnostics export.
- [ui](./ui/README.md) - UI Design System Primitives implementing the MUUMORIA warm cream, forest green, and terracotta visual language.
- [zootechnician](./zootechnician/README.md) - Zootechnician & Biological Efficiency Dashboard for ADG/GDP rankings, lactation curve persistence, and Body Condition Scoring.
