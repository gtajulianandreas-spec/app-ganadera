# Shared Utility Helpers

## Overview
Provides lightweight, framework-agnostic browser utilities for standardized ISO date arithmetic, collision-resistant prefixed ID generation, and Web Audio API acoustic feedback.

## Interface
- `getTodayStr`: Returns the current date formatted as `YYYY-MM-DD` (`[date.ts:getTodayStr]`).
- `addDays`: Shifts a `YYYY-MM-DD` date string (or today) by a specified number of days (`[date.ts:addDays]`).
- `isOverdue`: Checks whether a target `YYYY-MM-DD` date string precedes a reference date (`[date.ts:isOverdue]`).
- `generateId`: Generates prefixed unique identifiers using `crypto.randomUUID()` with a timestamp + random fallback (`[id.ts:generateId]`).
- `playBeep`: Plays an acoustic sine-wave confirmation tone and triggers device vibration when available (`[sound.ts:playBeep]`).

## Invariants
- `[date.ts:getTodayStr]`, `[date.ts:addDays]`, and `[date.ts:isOverdue]` operate on ISO `YYYY-MM-DD` date strings.
- `[sound.ts:playBeep]` reuses a single module-level `AudioContext` instance (`sharedAudioContext`) to prevent `AudioContext` leaks on mobile browsers and fails silently when audio is blocked or unsupported.

## Side Effects
- `[sound.ts:playBeep]` lazily instantiates or resumes a browser `AudioContext`, plays audio through `audioCtx.destination`, and invokes `navigator.vibrate([100, 50, 100])` when supported.
- `[date.ts:getTodayStr]`, `[date.ts:addDays]`, `[date.ts:isOverdue]`, and `[id.ts:generateId]` have no persistent side effects.

## Verification
- Run: `npm run check`
