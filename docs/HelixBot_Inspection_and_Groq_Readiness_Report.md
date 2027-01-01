# BioAnalyzer — HelixBot Inspection and Groq Integration Readiness Report

**Audit Date:** 2026-12-14  
**Scope:** Read-only source-code inspection of frontend (`BioAnalyzer-Publish-Workspace/expo`) and backend (`/home/arshav_/BioAnalyzer-Backend`)  
**Verdict:** **Ready after minor fixes**

---

## 1. Existing HelixBot Architecture

BioAnalyzer currently has a **split (disconnected) HelixBot implementation**:

1. **Frontend UI (`expo/App.tsx`)**: Renders a floating `"HelixBot"` button and modal chat drawer (`AIAssistant`), displaying a live context banner from `BioAnalyzerContextProvider` (`expo/src/context/BioAnalyzerContext.tsx`). However, `AIAssistant` is wired to a hardcoded unavailable placeholder (`AI_UNAVAILABLE_MSG`) and makes **no network calls**.
2. **Backend Service (`/home/arshav_/BioAnalyzer-Backend/api/`)**: Already implements a complete **Phase H3-A** authenticated FastAPI + provider-isolated HelixBot backend (`/api/v1/helixbot/health` and `/api/v1/helixbot/chat`), including strict Pydantic v2 validation, prompt-injection framing, raw-file rejection, per-user rate limiting, and a `HelixBotProvider` Protocol currently implemented by `GeminiInteractionsProvider`.

```
[Current Frontend]
  App.tsx: AIAssistant() ──(local hardcoded AI_UNAVAILABLE_MSG)──▶ UI Chat Bubble
  BioAnalyzerContext.tsx ──(DockingTab + MutantViewerTab only)───▶ Context Banner (UI only)

[Existing Disconnected Backend]
  FastAPI (/api/v1/helixbot/*) ─▶ HelixBotService ─▶ GeminiInteractionsProvider (unconfigured)
```

---

## 2. Exact Source Files and Functions

### Frontend (`BioAnalyzer-Publish-Workspace/expo`)
- `App.tsx`:
  - `AI_UNAVAILABLE_MSG` (line 537): Static placeholder string (`"AI functionality is temporarily unavailable while secure backend integration is pending."`).
  - `AIAssistant()` (lines 540–615): Floating action button (`helixbot-open-button`), modal drawer (`helixbot-drawer`), status subtitle (`AI ASSISTANT · BACKEND PENDING`), context banner (`helixbot-context-banner`), message list (`helixbot-messages`), text input (`helixbot-input`), and `send()` handler that appends the user message and static `AI_UNAVAILABLE_MSG`.
  - `HomeScreen()` (lines 5040–5200): Wraps the workspace in `<BioAnalyzerContextProvider activeTab={contextTab}>` and mounts `<AIAssistant />`.
  - `MutantViewerTab()` (line 2067) & `DockingTab()` (line 3174): Call `publishToolContext(...)` to publish structured analysis snapshots.
- `src/context/BioAnalyzerContext.tsx`:
  - `TOOL_METADATA`, `BioAnalyzerContextProvider`, `useBioAnalyzerContext`, `resolveHelixBotContext`, `serializeContextSnapshot`, `sanitizeDockingContext`, `sanitizeMutantContext`, `sanitizeGenericContext`, `enforceContextSizeLimit` (`MAX_CONTEXT_BYTES = 16 * 1024`).
- **Missing frontend service:** No `src/services/helixbotApi.ts` exists yet.

### Backend (`/home/arshav_/BioAnalyzer-Backend/api/`)
- `fastapi_app.py`: Mounts `helixbot_router`, configures CORS (`resolve_cors_origins`), security headers middleware, and unhandled exception handler.
- `helixbot_router.py`:
  - `GET /api/v1/helixbot/health` → `helixbot_health()` (authenticated via `require_authenticated_user`).
  - `POST /api/v1/helixbot/chat` → `helixbot_chat()` (authenticated via `require_authenticated_user`, maps `ContextTooLargeError` → `413`, `RateLimitExceededError` → `429`, `ValueError` → `400`, `ProviderError` → upstream-safe status).
- `helixbot_schemas.py`: Strict Pydantic v2 models (`ConfigDict(extra="forbid")`): `HelixBotChatRequest` (`MAX_MESSAGE_CHARS = 1500`, `MAX_HISTORY_TURNS = 12`, `MAX_CONTEXT_BYTES = 16 * 1024`), `HelixBotHistoryTurn`, `HelixBotContextSnapshotIn`, `HelixBotContextEnvelope`, `HelixBotChatResponse`, `HelixBotHealthResponse`.
- `helixbot_service.py`: `HelixBotService` (`chat`, `get_health`, `_acquire_user_slot`, `_release_user_slot`), `_validate_and_serialize_context`, `_sanitize_untrusted_value`, `_contains_raw_structure_payload`, `HELIXBOT_SYSTEM_INSTRUCTION`, `HELIXBOT_DISCLAIMER`.
- `helixbot_provider.py`: `HelixBotProvider` Protocol, `ProviderTurn`, `ProviderResult`, `ProviderError`, and `GeminiInteractionsProvider`.
- `validate_helixbot_h3.py`: Backend unit/integration validation script for Phase H3-A.

---

## 3. Current Working Functionality vs. Missing / Incomplete Functionality

| Capability | Status | Evidence / Notes |
|---|---|---|
| Opening/closing HelixBot drawer & context banner | **Implemented and working** | `AIAssistant` modal opens/closes and displays `resolved.headerIndicator` / `secondaryIndicator` from `BioAnalyzerContext`. |
| Mobile & desktop responsiveness | **Implemented and working** | `isDesktop = width >= 960` applies `chatSheetDesktop` (`width: 420`) on desktop and bottom sheet on mobile. |
| Sending & receiving AI messages (frontend) | **UI only / placeholder** | `send()` appends `AI_UNAVAILABLE_MSG` locally; does not call `/api/v1/helixbot/chat`. |
| Multi-turn conversations | **Partially implemented** | Backend `HelixBotChatRequest.history` supports up to `12` turns; frontend `msgs` state stores turns locally but never sends them to an API. |
| Maintaining conversation context (BioAnalyzer-aware) | **Partially implemented** | `DockingTab` and `MutantViewerTab` publish structured summaries to `BioAnalyzerContext`; backend accepts `HelixBotContextEnvelope`. All other 13 tools have `supportsDetailedContext: false` and do not publish results. |
| Loading indicators | **UI only / placeholder** | `const [loading] = useState(false)` in `App.tsx` line 550 has no setter and is never toggled. |
| Error handling (frontend) | **Not implemented** | No HTTP error, timeout, 401/429/503 display, or retry action in `AIAssistant`. |
| Clearing conversations | **Not implemented** | No "Clear Chat" button or reset handler in `AIAssistant`. |
| Displaying formatted responses & code | **Not implemented** | Replies render as a single plain `<Text>` element (`msgText`) without Markdown/code-block formatting. |
| Explaining mutations & protein structures | **Partially implemented** | Backend prompt guardrails + `MutantViewerTab` context snapshots exist; frontend chat is not connected to backend. |
| Interpreting molecular docking results | **Partially implemented** | Backend prompt guardrails + `DockingTab` context snapshots exist; frontend chat is not connected to backend. |
| Explaining DNA/RNA sequences & simple tool outputs | **Not implemented** | Sequence tools (`GCTab`, `PrimerTab`, `ORFTab`, `RETab`, `AlignTab`, `MotifTab`, etc.) do not publish summaries to `BioAnalyzerContext`. |

---

## 4. Existing AI Provider and Model

- **Configured Provider in Code:** Google Gemini Interactions API (`GeminiInteractionsProvider` in `api/helixbot_provider.py`), targeting `POST https://generativelanguage.googleapis.com/v1beta/interactions` via `httpx.AsyncClient`.
- **Default Model in Code:** `DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen"` (overridable via `GEMINI_MODEL` env var; API key read from `GOOGLE_API_KEY`).
- **Actual Runtime State:** Backend `/home/arshav_/BioAnalyzer-Backend/.env` currently defines only `SUPABASE_URL`, `SUPABASE_KEY`, and `BIOANALYZER_CORS_ORIGINS`. `GOOGLE_API_KEY` is **not set**, so `/api/v1/helixbot/health` reports `unconfigured` and `/chat` returns `503`.
- **Groq References:** **None** in frontend or backend.
- **Reusability:** Very high. `HelixBotService` depends only on the `HelixBotProvider` Protocol (`is_configured()`, `get_model_name()`, `generate(...)`), making provider replacement clean and isolated.

---

## 5. Groq Integration Feasibility

**Feasibility: High (clean drop-in via `HelixBotProvider` Protocol).**

Target architecture:
`Expo Frontend (AIAssistant + helixbotApi.ts)` → `FastAPI (/api/v1/helixbot/chat)` → `HelixBotService` → `GroqProvider (httpx)` → `Groq Chat Completions API (https://api.groq.com/openai/v1/chat/completions)`.

Key design points:
- **Key isolation:** Store `GROQ_API_KEY` and `GROQ_MODEL` strictly in `/home/arshav_/BioAnalyzer-Backend/.env` (mode `0600`). Never place in `expo/.env` or `EXPO_PUBLIC_*`.
- **Transport:** Reuse existing `httpx.AsyncClient` (no extra SDK required, or optional official `groq` Python package). Send `Authorization: Bearer <GROQ_API_KEY>` in headers only.
- **Multi-turn mapping:** Map `HelixBotSystemInstruction` to `{"role": "system", "content": ...}`, `ProviderTurn` (`"user"` / `"model"`) to OpenAI-compatible `"user"` / `"assistant"` messages.
- **Error mapping:** Preserve `ProviderError` mappings for `401/403` → `503` (server auth failure without leaking key), `429` → `429` (rate limit), `httpx.TimeoutException` → `504`, `5xx`/transport → `503`.
- **Privacy:** Keep stateless execution (`store: False` equivalent—Groq chat completions are stateless per request) and do **not** store private chat messages in Supabase.
- **Schema update needed:** `HelixBotHealthResponse` in `api/helixbot_schemas.py` currently hardcodes `provider: Literal["gemini"] = "gemini"` and `api_protocol: Literal["interactions_v1beta"] = "interactions_v1beta"`; update to allow `"groq"` / `"openai_chat_completions"` (or configurable string).

### Currently Supported Groq Model Options (For Selection — Not Yet Selected)
- **`llama-3.3-70b-versatile`**: Strong scientific reasoning and instruction following for complex docking/mutation/sequence interpretation.
- **`llama-3.1-8b-instant`**: Very low latency and lower token cost for quick explanations of GC%, Tm, codons, and UI help.
- **`qwen/qwen3-32b`** or **`meta-llama/llama-4-scout-17b-16e-instruct`**: Balanced speed/reasoning alternatives available on Groq's OpenAI-compatible `/chat/completions` endpoint.

---

## 6. BioAnalyzer-Specific AI Capabilities

- **Already Supported in Context Layer:** `MutantViewerTab` and `DockingTab` publish structured `BioAnalyzerContextSnapshot` objects with explicit scientific guardrails (`MUTANT_SCIENTIFIC_GUARDRAIL`, `DOCKING_SCIENTIFIC_GUARDRAIL`), preventing claims of experimental validation (`dG`, `Kd`, `IC50`, `ddG`, pathogenicity).
- **Extension Needed for Sequence Tools:** Currently `gc`, `rc`, `trans`, `align`, `re`, `orf`, `primer`, `codon`, `mw`, `fasta`, `pdb`, `motif`, `phylo` have `supportsDetailedContext: false`. Publishing compact JSON summaries (e.g., GC%, Tm, length, primer ΔTm/pairScore, top ORFs, restriction digest fragments, alignment identity/score, motif hit counts — **never** raw multi-KB FASTA/PDB blobs) via `publishToolContext` will make HelixBot context-aware across all 15 tools.
- **Guardrail Enforcement:** `HELIXBOT_SYSTEM_INSTRUCTION` already instructs the model to separate observed metrics from assumptions/hypotheses and refuse to invent missing numbers or experimental validation.

---

## 7. Security & Privacy Findings

1. **Backend Auth & Secrets (Pass):** `/api/v1/helixbot/*` requires Supabase JWT via `require_authenticated_user`. Backend `.env` has permissions `0600`. Logs record only `user_id`, `tool_key`, `availability`, token counts, and `latency_ms` (never prompts, context JSON, or keys).
2. **Input & Prompt-Injection Controls (Pass):** `HelixBotChatRequest` enforces `extra="forbid"`, `MAX_MESSAGE_CHARS = 1500`, `MAX_HISTORY_TURNS = 12`, `MAX_CONTEXT_BYTES = 16 KB`. `_contains_raw_structure_payload()` blocks raw PDB/SDF/PDBQT/FASTA blobs, `_SECRET_PATTERN` redacts tokens/keys, and `<BIOANALYZER_CONTEXT_JSON>` is framed as untrusted data.
3. **CORS & Headers (Pass):** `fastapi_app.py` rejects wildcard CORS origins, fails closed in production, and attaches `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`, and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` on `/api/*`.
4. **Rate Limiting Caveat (Minor):** `HelixBotService` enforces `15 requests / 60s` per user and `8` concurrent global requests in memory (`_user_timestamps`, `_active_users`). This is effective for a single Uvicorn worker; multi-worker production deployments would need Redis/shared storage.
5. **Frontend Transport:** Local dev uses HTTP (`127.0.0.1:8000` / hotspot LAN IP); production deployments must enforce HTTPS so Bearer JWTs and chat payloads are encrypted in transit.

---

## 8. Recommended Implementation Plan

1. **Backend Provider (`api/helixbot_provider.py`, `api/helixbot_schemas.py`, `api/helixbot_service.py`):**
   - Implement `GroqChatProvider` conforming to `HelixBotProvider` using `httpx` against `https://api.groq.com/openai/v1/chat/completions`, reading `GROQ_API_KEY` and `GROQ_MODEL`.
   - Select active provider in `HelixBotService` based on backend env configuration (`HELIXBOT_PROVIDER=groq` or `GROQ_API_KEY` presence) and generalize `HelixBotHealthResponse.provider` / `api_protocol`.
   - Add `GROQ_API_KEY` and `GROQ_MODEL` to `/home/arshav_/BioAnalyzer-Backend/.env` (keeping mode `0600`).
2. **Frontend Client (`expo/src/services/helixbotApi.ts`):**
   - Reuse the existing API base URL resolution and Supabase Bearer token pattern from `dockingApi.ts` / `mutationApi.ts` to call `POST /api/v1/helixbot/chat` with `AbortController` timeout and typed error handling.
3. **Frontend Chat UI (`expo/App.tsx` — `AIAssistant`):**
   - Replace `AI_UNAVAILABLE_MSG` with `sendHelixBotMessage(...)`, wire `loading` state, show error alerts + Retry, add a **Clear** chat button, display `disclaimer` / active model badge, and render basic formatted/monospace blocks cleanly.
4. **Expand Tool Context (Optional Phase H4):**
   - Enable `supportsDetailedContext: true` and `publishToolContext(...)` for the 11 sequence tools (summary metrics only, no raw FASTA blobs) so HelixBot can explain GC, primers, ORFs, restriction digests, and alignments directly.

---

## 9. Testing Plan

- **Backend Unit & Contract Tests:** Extend `api/validate_helixbot_h3.py` with `httpx.MockTransport` tests for `GroqChatProvider` covering: valid completion, token usage extraction, invalid key (`401`→`503`), rate limit (`429`), timeout (`504`), malformed JSON (`502`), and secret-free logging.
- **Frontend Unit Tests:** Add `expo/validate-helixbot-api.mjs` testing `helixbotApi.ts` request shaping, Bearer header injection, `history` windowing, `context` envelope attachment, and error handling; re-run `validate-helixbot-context.mjs`.
- **Live E2E Verification:** Verify `GET /api/v1/helixbot/health` returns `configured: true`, test multi-turn chat in Expo Web (`localhost:8082`) and Expo Go (`8081`) across Docking, Mutant Viewer, and general bioinformatics queries, and run `npm run security:scan-bundle` to confirm zero secrets in the frontend bundle.

---

## 10. Final Readiness Verdict

**Verdict: `Ready after minor fixes`**

The hardest architectural work—authenticated FastAPI routing, strict schema validation, prompt-injection sanitization, scientific guardrails, rate limiting, and `BioAnalyzerContext` state management—is **already implemented**. Only a `GroqChatProvider` adapter + env configuration on the backend and a lightweight `helixbotApi.ts` client + UI state wiring in `AIAssistant` are needed to activate live Groq-powered HelixBot conversations.
