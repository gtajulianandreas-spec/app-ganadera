# Core Domain Type Definitions

## Overview
Provides canonical TypeScript interfaces, type aliases, and role metadata constants that model the livestock management domain, database entities, synchronization protocol, AI advisory payloads, and role permissions.

## Interface
- `Animal`, `Farm`, `Lot`, `Pasture`, `StageTransitionConfig`, `GpsLocation`, `BreedComposition`: Core entity models for herds, paddocks, and property bounds (`[animal.ts:Animal]`, `[animal.ts:Farm]`, `[animal.ts:Lot]`, `[animal.ts:Pasture]`, `[animal.ts:StageTransitionConfig]`, `[animal.ts:GpsLocation]`, `[animal.ts:BreedComposition]`).
- `Species`, `Gender`, `LifeStage`, `AnimalPurpose`, `AnimalStatus`: Domain enumeration unions for livestock biological classification (`[animal.ts:Species]`, `[animal.ts:Gender]`, `[animal.ts:LifeStage]`, `[animal.ts:AnimalPurpose]`, `[animal.ts:AnimalStatus]`).
- `MilkingRecord`, `WeightRecord`, `HealthRecord`, `DoseUnit`: Production, weighing, and veterinary treatment records (`[production.ts:MilkingRecord]`, `[production.ts:WeightRecord]`, `[production.ts:HealthRecord]`, `[production.ts:DoseUnit]`).
- `ReproductionEvent`, `ReproductionEventType`, `PregnancyResult`: Breeding, pregnancy, calving, and dry-off tracking models (`[reproduction.ts:ReproductionEvent]`, `[reproduction.ts:ReproductionEventType]`, `[reproduction.ts:PregnancyResult]`).
- `FinancialRecord`, `UnitEconomicsSummary`, `TransactionCategory`: Economic income, operational expense, and unit-economics summary schemas (`[finance.ts:FinancialRecord]`, `[finance.ts:UnitEconomicsSummary]`, `[finance.ts:TransactionCategory]`).
- `SyncStatus`, `SyncOutboxAction`, `SyncPeer`, `BackupMetadata`: Local-first outbox queues, peer sync, and backup metadata structures (`[sync.ts:SyncStatus]`, `[sync.ts:SyncOutboxAction]`, `[sync.ts:SyncPeer]`, `[sync.ts:BackupMetadata]`).
- `UserRole`, `UserRoleInfo`, `USER_ROLES`: Role-based access and persona configurations (`[userRole.ts:UserRole]`, `[userRole.ts:UserRoleInfo]`, `[userRole.ts:USER_ROLES]`).
- `AiMode`, `AiMessage`, `HerdAnalysisSnapshot`: Structures for cattle advisory agent interactions and herd snapshots (`[ai.ts:AiMode]`, `[ai.ts:AiMessage]`, `[ai.ts:HerdAnalysisSnapshot]`).

## Invariants
- `[animal.ts:Animal]` `id` is documented as UUIDv7 format, `birthDate` as `YYYY-MM-DD`, and `earTagCode` identifies the animal within a farm boundary.
- `[animal.ts:StageTransitionConfig]` defines chronological age-in-months thresholds (`calfMaxMonths`, `weanedMaxMonths`, `juvenileMaxMonths`) governing `[animal.ts:LifeStage]` transitions.
- `[userRole.ts:USER_ROLES]` provides complete `Record<UserRole, UserRoleInfo>` metadata for all 5 `[userRole.ts:UserRole]` variants.

## Side Effects
- None (pure TypeScript declarations and static `[userRole.ts:USER_ROLES]` lookup table).

## Verification
- Run: `npm run check`
