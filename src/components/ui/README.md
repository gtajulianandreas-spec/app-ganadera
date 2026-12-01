# UI Design System Primitives

## Overview
Provides reusable, theme-styled UI primitive components implementing the MUUMORIA warm cream, forest green, and terracotta visual language.

## Interface
- `Button`, `ButtonProps`, `ButtonVariant`, `ButtonSize` [`Button.tsx:Button`]: Action button supporting `primary`, `secondary`, `outline`, `ghost`, and `forest` variants, `sm`/`md`/`lg` sizes, and optional `leftIcon`/`rightIcon`.
- `Card`, `CardProps` [`Card.tsx:Card`]: Surface container with configurable `padding` (`none`, `sm`, `md`, `lg`).
- `Badge`, `BadgeProps`, `BadgeVariant` [`Badge.tsx:Badge`]: Status pill supporting `success`, `neutral`, `warning`, `danger`, `terracotta`, and `cream` variants.
- `Input`, `InputProps` [`Input.tsx:Input`]: Styled text input with optional `leftIcon`.
- `PageHeader`, `PageHeaderProps` [`PageHeader.tsx:PageHeader`]: Page title, optional subtitle, and action slot layout.
- `KpiStrip`, `KpiStripProps`, `KpiItem` [`KpiStrip.tsx:KpiStrip`]: Responsive 2-to-4 column KPI summary strip.
- `AiAssistantBar` [`AiAssistantBar.tsx:AiAssistantBar`]: Prompt submission bar for the AI livestock assistant.
- Barrel re-exports for all primitives and types [`index.ts:Button`].

## Invariants
- `AiAssistantBar` trims whitespace from the prompt, enforces `maxLength={400}`, and clears the input after submission [`AiAssistantBar.tsx:handleSubmit`].
- `KpiStrip` keys each KPI tile by `item.label` and lays out items in a 2-column (mobile) to 4-column (`lg`) grid [`KpiStrip.tsx:KpiStrip`].
- Default variants/sizes: `Button` defaults to `variant = 'secondary'` and `size = 'md'` [`Button.tsx:Button`]; `Badge` defaults to `variant = 'neutral'` [`Badge.tsx:Badge`]; `Card` defaults to `padding = 'md'` [`Card.tsx:Card`].

## Side Effects
- `AiAssistantBar` invokes `onSubmitPrompt(trimmed)` on form submission [`AiAssistantBar.tsx:handleSubmit`].
- `Button`, `Card`, `Badge`, `Input`, `PageHeader`, and `KpiStrip` are pure presentational components with no side effects.

## Verification
- Run: `npm run check`
