# Legal Documents & Privacy Policy Views

## Overview
Provides MUUMORIA's Privacy Policy and Terms of Service content, a standalone legal page view (`/privacidad`, `/terminos`), and an in-app modal viewer.

## Interface
- `[LegalDocuments.tsx:LEGAL_EFFECTIVE_DATE]`: Effective date constant for the active legal documents.
- `[LegalDocuments.tsx:LEGAL_POLICY_VERSION]`: Version identifier constant for consent tracking.
- `[LegalDocuments.tsx:LEGAL_CONTACT_EMAIL]`: Official Habeas Data and support contact email constant.
- `[LegalDocuments.tsx:PrivacyPolicyBody]`: Structured Privacy Policy document body.
- `[LegalDocuments.tsx:TermsOfServiceBody]`: Structured Terms of Service document body.
- `[LegalPageView.tsx:LegalPageView]`: Full-page legal center view with tab switching between Privacy Policy and Terms of Service.
- `[PrivacyPolicyModal.tsx:PrivacyPolicyModal]`: In-app modal dialog for reading Privacy Policy and Terms of Service without leaving the current screen.

## Invariants
- Both `LegalPageView` and `PrivacyPolicyModal` render the canonical `PrivacyPolicyBody` and `TermsOfServiceBody` with matching `LEGAL_POLICY_VERSION` and `LEGAL_EFFECTIVE_DATE` metadata (`[LegalDocuments.tsx:LEGAL_POLICY_VERSION]`, `[LegalPageView.tsx:LegalPageView]`, `[PrivacyPolicyModal.tsx:PrivacyPolicyModal]`).
- Switching tabs in `LegalPageView` keeps `window.location.pathname` synchronized with `/privacidad` or `/terminos` (`[LegalPageView.tsx:switchTab]`).

## Side Effects
- Mutates browser history URL via `window.history.replaceState` when switching tabs in `LegalPageView` (`[LegalPageView.tsx:switchTab]`).

## Verification
Run: `npm run check`
