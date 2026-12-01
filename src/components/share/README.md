# Pilot Sharing & WhatsApp Feedback Mechanism

## Overview
Facilitates peer evaluation by generating QR codes for 1-tap mobile installation, WhatsApp share links with pre-formatted invitation text, and a structured feedback generator capturing device diagnostics.

## Interface
- `ShareAndFeedbackModal` [`ShareAndFeedbackModal.tsx:ShareAndFeedbackModal`]: Dialog featuring QR code generation, WhatsApp message launcher, and diagnostic feedback rating form.
- `ShareAndFeedbackModalProps` [`ShareAndFeedbackModal.tsx:ShareAndFeedbackModalProps`]: Props contract accepting `farms`, `animals`, `currentFarmId`, and `onClose`.

## Invariants
- Dynamic share URLs reflect `window.location.href` when available, falling back to `https://muumoria.vercel.app` [`ShareAndFeedbackModal.tsx:ShareAndFeedbackModal`].
- Diagnostic payloads (`diagnostics`) include OS parsed from `navigator.userAgent`, screen resolution, local `animals.length`, and active farm name [`ShareAndFeedbackModal.tsx:ShareAndFeedbackModal`].

## Side Effects
- Copies invitation text to clipboard via `navigator.clipboard.writeText` [`ShareAndFeedbackModal.tsx:handleCopyLink`].
- Opens WhatsApp Web or native WhatsApp client via `window.open` with `https://wa.me/?text=...` [`ShareAndFeedbackModal.tsx:handleSendWhatsAppFeedback`].
- Loads QR code image from `https://api.qrserver.com/v1/create-qr-code/` [`ShareAndFeedbackModal.tsx:ShareAndFeedbackModal`].

## Verification
- Run: `npm run check`
