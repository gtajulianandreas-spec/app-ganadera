# Internal API Handlers (`api/_handlers`)

## Overview
Shared Vercel serverless handler implementations grouped by domain (`account`, `auth`, `sync`) and invoked by thin route dispatchers under `api/` to stay within Vercel Hobby function count limits.

## Subdirectories & Boundaries
- [account](./account/README.md) - Authenticated account-management handlers for password changes, GDPR/Ley 1581 profile export/update/deletion, email-change initiation, and active session revocation.
- [auth](./auth/README.md) - Authentication handlers for registration, email verification, password login, logout, session inspection, password reset flow, and Google OAuth initiation.
- [sync](./sync/README.md) - Offline-first sync endpoints for pulling `farm_entities` by monotonic `server_seq` and pushing idempotent, membership-authorized mutations.
