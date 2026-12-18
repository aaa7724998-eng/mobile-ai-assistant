# AGENTS.md — Engineering Rules for PocketAI (`mobile-ai-assistant`)

This repository is a mobile-first PWA BYOK multi-model SSE chat client built with React 19, Vite 8, Tailwind CSS v4, TypeScript, and Oxlint.

---

## 1. Commit & Privacy Hygiene
- **Single-purpose commits**: Keep each commit focused on one feature or fix.
- **Local-only BYOK privacy**: API keys and chat history live strictly in browser `localStorage` (`src/services/storage.ts`) with zero third-party relay servers. Never commit `.env`, API keys, or exported conversation JSON files.

## 2. Core Architectural Invariants
- **Explicit Compact Memory Keys**: In `src/services/agentHarness.ts`, `src/services/memoryCompactor.ts`, and `src/services/memoryExtractor.ts`, always use explicit self-explanatory English keys (`user_name=`, `lang=`, `style=`, `profile=`, `project=`, `note=`) — never ambiguous single-letter prefixes.
- **Progressive Disclosure for `SKILL.md`**: Inject only skill names and trigger descriptions into the default prompt; load full skill instructions on demand via `load_skill` or explicit `/` pinning (`src/config/skills.ts`, `src/components/AgentHubModal.tsx`).
- **Multi-Provider SSE & Usage Accounting**: Keep Gemini, OpenAI-compatible (with custom Base URL), and Anthropic Claude SSE streaming and abort handling consistent across `src/services/aiClient.ts` and `src/config/providers.ts`. Preserve Pacific-midnight daily request/token usage rollover in `src/services/usageTracker.ts`.
- **Mobile Ergonomics & Security**: Preserve `100dvh` / `safe-area-inset` responsive layout, `base: './'` in `vite.config.ts` for GitHub Pages deployment, and `DOMPurify` Markdown sanitization (`src/utils/markdown.ts`).

## 3. Verification Before Finishing
```bash
npm run lint && npm run build
```
- **Human-in-the-loop Gate**: Do not run `git push` automatically; pushing to `main` triggers `.github/workflows/deploy.yml`.
