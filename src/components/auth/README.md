# Authentication Modal

## Overview
Multi-mode authentication dialog supporting email/password login, registration with explicit Ley 1581 de 2012 data-processing consents, Google OAuth sign-in, password recovery/reset, and email verification token handling.

## Interface
- `AuthModal` (`[AuthModal.tsx:AuthModal]`): Modal component accepting `AuthModalProps` (`[AuthModal.tsx:AuthModalProps]`) and switching between `AuthModalMode` views (`'login' | 'register' | 'forgot' | 'reset' | 'verify'`) (`[AuthModal.tsx:AuthModalMode]`).
- `AUTH_ERROR_MESSAGES` (`[AuthModal.tsx:AUTH_ERROR_MESSAGES]`): Mapping of OAuth/URL error codes to localized user-facing messages.

## Invariants
- Ley 1581/2012 consent checkboxes (`acceptedPrivacyPolicy`, `acceptedDataProcessing`, `acceptedMarketing`) are never pre-checked (`[AuthModal.tsx:AuthModal]`).
- Registration and Google sign-up in `'register'` mode require both `acceptedPrivacyPolicy` and `acceptedDataProcessing` to be checked (`[AuthModal.tsx:handleRegister]`, `[AuthModal.tsx:handleGoogleSignIn]`).
- Passwords for registration and reset must be between 10 and 128 characters (`[AuthModal.tsx:handleRegister]`, `[AuthModal.tsx:handleReset]`).

## Side Effects
- Calls `login`, `register`, `forgotPassword`, `resetPassword`, `verifyEmail`, and `clearUrlAuthParams` from `AuthContext` (`[AuthModal.tsx:handleLogin]`, `[AuthModal.tsx:handleRegister]`, `[AuthModal.tsx:handleForgot]`, `[AuthModal.tsx:handleReset]`, `[AuthModal.tsx:AuthModal]`).
- Navigates `window.location.href` to `/api/auth/google` for OAuth authentication (`[AuthModal.tsx:handleGoogleSignIn]`).

## Verification
- Run: `npm run check`
