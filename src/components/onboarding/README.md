# Pilot Tester Welcome & Onboarding

## Overview
Introduces first-time ranchers and testers to the application, providing choices between exploring the pre-loaded demo herd or starting with an empty farm, alongside cloud backup/auth prompts and privacy/terms links.

## Interface
- `[WelcomePilotModal.tsx:WelcomePilotModal]`: First-run onboarding modal presenting feature highlights, authentication CTA, and herd startup options.

## Invariants
- Persists user dismissal in `localStorage.setItem('has_seen_pilot_welcome', 'true')` when `dontShowAgain` is enabled to avoid re-prompting returning users (`[WelcomePilotModal.tsx:handleFinish]`, `[WelcomePilotModal.tsx:WelcomePilotModal]`).

## Side Effects
- Mutates `localStorage` (`has_seen_pilot_welcome`) and invokes `onStartDemo`, `onStartClean`, `onOpenAuth`, or `onClose` callbacks (`[WelcomePilotModal.tsx:handleFinish]`, `[WelcomePilotModal.tsx:WelcomePilotModal]`).
- Triggers PWA install prompt via `pwaManager.triggerInstallPrompt()` (`[WelcomePilotModal.tsx:handleInstallClick]`).

## Verification
Run: `npm run check`
