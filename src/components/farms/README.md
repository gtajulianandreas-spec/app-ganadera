# Multi-Farm Management Components

## Overview
Allows creation and editing of farms or ranches, specifying land area in hectares, primary production purpose, currency, country, and default breed, with optional onboarding-step presentation.

## Interface
- `CreateFarmModal` (`[CreateFarmModal.tsx:CreateFarmModal]`): Modal dialog accepting `CreateFarmModalProps` (`[CreateFarmModal.tsx:CreateFarmModalProps]`) for registering a new farm property or editing an existing `farmToEdit`.

## Invariants
- Farm `name` is mandatory and trimmed before persistence (`[CreateFarmModal.tsx:handleSubmit]`).
- Each newly created farm receives a generated ID via `generateId('farm')` and a defined `purpose` (`milk`, `beef`, `dual_purpose`, `mixed`) (`[CreateFarmModal.tsx:handleSubmit]`).

## Side Effects
- Mutates `db.farms` and enqueues sync actions via `saveEntityWithOutbox(db.farms, 'farm', ...)` (`[CreateFarmModal.tsx:handleSubmit]`).
- Invokes `onCreated(farm)` upon successful save (`[CreateFarmModal.tsx:handleSubmit]`).

## Verification
- Run: `npm run check`
