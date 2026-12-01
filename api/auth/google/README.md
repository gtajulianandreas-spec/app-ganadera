# Google OAuth Callback API

## Overview

Thin Vercel serverless route entry point for `/api/auth/google/callback`, re-exporting the shared Google OAuth callback handler.

## Interface

- `[callback.ts:default]` — Re-exports the default request handler from `../../_handlers/auth/google/callback.js`.

## Invariants

- None (pure re-export wrapper; all OAuth state, token, and session invariants are enforced by `../../_handlers/auth/google/callback.js`) `[callback.ts:default]`.

## Side Effects

- None (all HTTP response and database/session side effects are delegated to `../../_handlers/auth/google/callback.js`) `[callback.ts:default]`.

## Verification

Run: `npm run check`
