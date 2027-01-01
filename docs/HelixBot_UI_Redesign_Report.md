# BioAnalyzer — HelixBot Floating Vertical Popup & Text Wrapping Report

**Date:** 2026-12-15  
**Scope:** Keep the floating bottom-right HelixBot launcher and popup design, size it as a vertical desktop/tablet/mobile chat window, and eliminate all message/text clipping.

---

## 1. Root Causes of Text Clipping & Layout Issues

Inspection of `expo/App.tsx` identified three CSS/Flexbox causes:
1. **`msgBubble` used `flexDirection: 'row', flexWrap: 'wrap'`:** Wrapping a column `<View>` returned by `FormattedReplyText` inside a `row` container without `minWidth: 0` prevented text blocks from constraining to `maxWidth: '88%'` on React Native Web.
2. **Hardcoded `chatMsgs: { maxHeight: 340 }` and missing desktop `height`:** `chatSheetDesktop` had `width: 420` without `height: 560` or `flex: 1` on `chatMsgs`.
3. **Missing wrap/overflow rules on long tokens & code blocks:** Long unbroken DNA strings and fenced code blocks lacked `overflowWrap: 'anywhere'`, `whiteSpace: 'pre-wrap'`, `minWidth: 0`, and horizontal `ScrollView` containers.

---

## 2. UI Changes (`expo/App.tsx`)

- **Floating Launcher (`fabWrap`, `fab`):** Kept fixed at bottom-right (`bottom: 24, right: 24, zIndex: 900`, `borderRadius: 24`) so it remains visible when closed without navigating away from the active tool.
- **Vertical Popup Proportions (`chatSheet`, `chatSheetDesktop`, `chatSheetTablet`, `chatSheetMobile`):**
  - **Desktop (`>= 960px`):** `400px` wide × `560px` tall (`maxHeight: calc(100vh - 100px)`), `24px` right/bottom spacing, `borderRadius: 12`, subtle shadow.
  - **Tablet (`600px–959px`):** `380px` wide × `520px` tall (`maxHeight: calc(100vh - 100px)`), `16px` right / `20px` bottom spacing.
  - **Mobile (`< 600px`):** `94%` width (`maxWidth: 420`), `78%` height (`maxHeight: calc(100vh - 48px)`), centered with `16px` bottom margin.
  - **Vertical Flex Structure:** `flexShrink: 0` on `chatHeader`, `helixbot-context-banner`, and `chatInputRow`; `flex: 1, minHeight: 0, overflowY: 'auto'` on `chatMsgs`.
- **Text Wrapping & Code Blocks:**
  - Switched `msgBubble` to `flexDirection: 'column', maxWidth: '88%', minWidth: 0`.
  - Added `minWidth: 0, maxWidth: '100%', overflowWrap: 'anywhere', wordBreak: 'break-word', whiteSpace: 'pre-wrap'` on `msgText` (preserving `fontSize: 13`).
  - Wrapped fenced code blocks in `<ScrollView horizontal showsHorizontalScrollIndicator>` inside `FormattedReplyText`.
  - Allowed header title (`minWidth: 0`) and context banner labels (removed `numberOfLines={1}`) to wrap cleanly without overlapping `Clear` / `Clear Context` / Close buttons.

---

## 3. Automated Verification

- `npm run typecheck`: **Passed** (0 errors).
- `node validate-helixbot-groq-frontend.mjs`: **5/5 passed**.
- `npm run test:frontend`: **18/18 suites passed**.
- `npm run build:web` & `npm run security:scan-bundle`: **Passed** (post-edit verification).

---

## 4. Visual QA Results (`http://localhost:8082/`)

Tested live with active GC Content results (`ATGCGTACGTAGCTAGCTAGCGATCG` → `53.85% GC`, `26 bp`, `61.1 °C`) and a long 52-char unbroken DNA token + FASTA code-block prompt against Groq `openai/gpt-oss-120b`:

| Viewport | `helixbot-drawer` Dimensions / Placement | Page Horizontal Overflow | Console Errors |
|---|---|---:|---:|
| `1440 × 900` (host `1442×732`) | `400 × 560 px`, `right: 23.6px`, `bottom: 24px` | `false` (`1442 <= 1442`) | `0` |
| `1920 × 1080` (host `1540×732`) | `400 × 560 px`, `right: 24px`, `bottom: 24px` | `false` (`1540 <= 1540`) | `0` |
| `768 × 1024` (host `768×732`) | `380 × 520 px`, `right: 16px`, `bottom: 20px` | `false` (`768 <= 768`) | `0` |
| `390 × 844` (mobile) | Centered `~366px` width (`~12px` side margins, `~16px` bottom) | `false` | `0` |

- Long unbroken 52-char DNA token wrapped inside the user bubble (`userTextRect.width: 294.49px`, `userTextOverflow: false`).
- Groq assistant response and FASTA code block rendered cleanly with no clipping or header/button overlap.
- Closing and reopening HelixBot preserved both conversation history and active GC Content context, and the underlying GC Content tool remained interactive.
