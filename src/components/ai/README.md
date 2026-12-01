# AI Cattle Advisory Assistant Modal

## Overview
Interactive conversational modal connecting farmers to an AI assistant with dual capabilities: answering questions about internal herd metrics (`farm_local`) and providing external veterinary/zootechnical advice (`external_consultant`), or automatically routing (`auto`).

## Interface
- `CattleAiChatModal` (`[CattleAiChatModal.tsx:CattleAiChatModal]`): Chat modal accepting `CattleAiChatModalProps` (`[CattleAiChatModal.tsx:CattleAiChatModalProps]`), supporting quick-prompt chips, mode switching (`auto`, `farm_local`, `external_consultant`), structured data cards, and tab navigation.

## Invariants
- Questions are capped at 400 characters and cannot be submitted while empty or while `isTyping` is true (`[CattleAiChatModal.tsx:handleSend]`, `[CattleAiChatModal.tsx:CattleAiChatModal]`).
- Chat state retains message history across turns within the modal session (`[CattleAiChatModal.tsx:CattleAiChatModal]`).

## Side Effects
- Queries `AiAssistantService.queryAssistant` on initial mount (with `initialPrompt` or `'hola'`) and on each user prompt (`[CattleAiChatModal.tsx:CattleAiChatModal]`, `[CattleAiChatModal.tsx:handleSend]`).
- Invokes `onNavigateToTab` and closes the modal when a structured `dataCard` action button is clicked (`[CattleAiChatModal.tsx:CattleAiChatModal]`).

## Verification
- Run: `npm run check`
