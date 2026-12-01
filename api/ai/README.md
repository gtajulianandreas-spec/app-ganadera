# AI Chat API

## Overview

Vercel serverless `POST /api/ai/chat` endpoint for the MUUMORIA livestock technical assistant. Validates input, enforces CSRF and IP-based rate limits, blocks prompt-injection patterns, and queries the Gemini 2.5 Flash API with graceful fallback.

## Interface

- `[chat.ts:handler]` — Default-exported Vercel handler `(req: VercelRequest, res: VercelResponse) => Promise<void>` returning `{ ok: true, text }`, `{ ok: true, blocked: true, text }`, or `{ ok: true, fallback: true }`.
- `[chat.ts:AiChatSchema]` — Zod schema validating `prompt` (trimmed string, 1–400 chars), optional `mode` (`'auto' | 'farm_local' | 'external_consultant'`), and optional herd `snapshot` metrics.
- `[chat.ts:INJECTION_PATTERNS]` — Array of `RegExp` patterns used to detect prompt-injection and jailbreak attempts.

## Invariants

- Only `POST` requests are accepted (`405` otherwise) and `verifyCsrfProtection` must pass (`403` otherwise) `[chat.ts:handler]`.
- IP-hashed rate limiting (`ai_chat:${ipHash}`, 15 requests per 600s window, 300s block) is enforced before body parsing or external API calls, returning `429` with `Retry-After` when exceeded `[chat.ts:handler]`.
- Prompts matching `INJECTION_PATTERNS` are short-circuited with `200 { ok: true, blocked: true, ... }` without calling Gemini `[chat.ts:handler]`.
- Outbound Gemini `fetch` is bounded by a `9000` ms `AbortController` timeout; missing `GEMINI_API_KEY`, non-OK responses, empty candidate text, or thrown errors all return `200 { ok: true, fallback: true }` `[chat.ts:handler]`.

## Side Effects

- Reads and updates rate-limit counters via `checkRateLimit` `[chat.ts:handler]`.
- Sends an outbound HTTPS `POST` request to `generativelanguage.googleapis.com` (`gemini-2.5-flash:generateContent`) when `GEMINI_API_KEY` is configured `[chat.ts:handler]`.
- Sets the `Retry-After` response header on `429` and logs warnings via `console.warn` on fallback `[chat.ts:handler]`.

## Verification

Run: `npm run check`
