# LATRL — Project Description & Technical Architecture

**Version:** `0.1.0-alpha`  
**Tagline:** *Think and build in threads.*  
**Repository:** `https://github.com/Gassling/latrl`

---

## 1. Product Overview

**LATRL** is a minimalist, local-first AI thinking and building workspace designed for non-linear work.

### The Problem
Standard AI chat interfaces force every exploration into a single linear scroll. Asking a clarifying side question, testing a variation, or inspecting a piece of generated code pollutes the main conversation history, pushes key decisions out of view, and makes complex multi-step work hard to navigate.

### The Solution
LATRL separates **primary narrative** from **exploratory tangents** and **durable constraints**:

- **Side-by-side nested threads** let you branch off any message to explore details with isolated context, without derailing the main conversation.
- **Active pinned context** turns any message into a persistent constraint injected into every subsequent main-chat and thread request.
- **Live Build & Image inspection** happen directly in a unified, resizable right-hand panel so ideation, code preview, and visual iteration live side-by-side.
- **Local-first storage** keeps all conversations, threads, pins, attachments, and generated media privately on the user's device, paired with a thin local Express proxy that protects the user's Gemini API key.

### Design Philosophy
- **Quiet by default:** Controls stay out of the way until needed (counts appear only when threads or pins exist; secondary actions reveal on hover).
- **Spatial continuity:** Main conversation on the left, active context/thread/preview on the right, collapsible navigation on the far left—zero modal clutter for core workflows.
- **Keyboard-first ergonomics:** Slim Enter-to-send composers (`Shift+Enter` for newlines), `⌘K` global search, `⌘F` in-chat search, and `⌘\` sidebar toggle.
- **Zero-bloat accessibility:** 7 carefully calibrated light and dark themes meeting WCAG AA contrast standards.

---

## 2. Core Features

### Non-Linear Threading
- **Branch from any message:** Click **Reply in thread** on any main-chat message to open a focused side panel anchored on that parent message.
- **Isolated thread context:** Requests made inside a thread only send the parent message, the thread's replies, and active chat pins—keeping token usage lean and answers tightly scoped.
- **Threads index & quick switcher:** When a chat has one or more threads, a quiet `Threads (N)` button appears in the header. Clicking it opens a chronological thread index sorted by latest activity, and inside any thread a `← All threads` switcher lets you jump between branches without scrolling the main chat.
- **Bringing conclusions back:**
  - **Summarize & post to main chat:** Uses Gemini to synthesize a 2–3 sentence takeaway from the thread and appends it to the main chat with a clickable link back to the source thread.
  - **Publish to main:** Promotes any individual thread reply directly into the main conversation while preserving attribution to its source thread.

### Active Pinned Context
- Any message—main chat or thread—can be pinned with one click.
- Pinned messages are collected in the **Pinned** right-panel drawer (with jump-to-message and one-click unpin) and automatically injected as active constraints into the system instruction for every chat turn, thread reply, summary, and image generation request in that chat.

### Build Mode & Sandboxed Live Preview
- Toggling **Build** instructs the model to return a complete, self-contained runnable document in a single fenced code block.
- LATRL detects previewable `html`, `htm`, `svg`, `jsx`, `tsx`, and `react` fenced blocks in any message and lets you inspect them side-by-side in the right panel.
- Includes **Preview / Code** tabs, **Desktop / Mobile** viewport framing, reload, copy code, download as `.html`, and an injected runtime error overlay inside the sandboxed iframe.
- While a preview is open, follow-up prompts automatically include the active artifact code so you can iterate conversationally without re-pasting code.

### Image Generation & Editing
- **Dedicated Image mode** (`1:1`, `16:9`, `4:3`, `3:4`, `9:16` aspect ratios) plus **automatic tool calling** (`generate_image`) during regular chat whenever the user asks to draw, illustrate, design, or edit a visual.
- Supports **reference-image editing** (automatically referencing an attached photo or the latest image in the current scope) and **full-panel image inspection** with download support.
- **Free-tier resilience:** Primary raster generation uses **Nano Banana** (`gemini-3.1-flash-lite-image`). If the user's API key is on a free tier or hits billing/quota restrictions, the server automatically falls back to generating an art-directed, strictly sanitized standalone SVG vector illustration via `gemini-3.5-flash-lite`.

### Multimodal Attachments
- Attach images, PDFs, or source code / text files via the `+` button, drag-and-drop, or clipboard paste.
- Images and PDFs are transmitted as native multimodal blocks; text/code files are safely framed as fenced context blocks.

### Models & Thinking Effort
Users can switch models and reasoning depth per workspace directly from the composer:

| Display Name | Model ID | Tier | Thinking Effort Levels | Default |
| --- | --- | --- | --- | --- |
| **Helium** | `gemini-helium` | Free & Paid | `minimal`, `low`, `medium`, `high` | `low` |
| **Flash Lite** | `gemini-3.5-flash-lite` | Free & Paid | `minimal`, `low`, `medium`, `high` | `minimal` |
| **Neon** | `gemini-4-neon` | Paid | `low`, `medium`, `high` | `medium` |
| **Carbon** | `gemini-4-carbon` | Paid | `low`, `medium`, `high` | `medium` |
| **Nano Banana** | `gemini-3.1-flash-lite-image` | Paid (SVG fallback on Free) | — | — |

### Search & Navigation
- **Global Search (`⌘K` / `Ctrl+K`):** Full-text search across chat titles, main messages, and nested thread replies, with instant jump-to-message and highlight pulse.
- **In-Chat Search (`⌘F` / `Ctrl+F`):** Scoped filter (`All`, `Main`, `Threads`, `Pinned`) with next/previous match stepping and auto-opening of threads containing matches.
- **Inline chat renaming:** Click the active chat title in the header to rename it in place.
- **Scroll-to-bottom indicator:** Floating button appears automatically in both main chat and thread views whenever scrolled up.

### Layout & Theming
- **Collapsible sidebar (`⌘\` / `Ctrl+\`):** Persisted in `localStorage` so users can switch between navigation and full-width writing/building.
- **Resizable right panel:** Draggable left-edge resize handle with separate persisted widths for reading modes (`threads` / `thread` / `pinned`) and canvas modes (`preview` / `image`); double-clicking resets to the default width.
- **7 WCAG AA Themes:** Cloud Light (default), Sunlit Sage, Warm Apricot, Coastal Teal, Midnight Slate, Monochrome, and Monochrome Dark.

### Local Desktop App, Self-Updater & Portfolio Demo
- **One-command installation** on Windows (`install.ps1`), macOS, and Linux (`install.sh`).
- **One-click in-app updates** backed by safe fast-forward Git pulls, automatic dependency installation when lockfiles change, production rebuilds, and desktop icon refreshes—always preserving `.env` and local browser storage.
- **Embeddable Portfolio Demo (`public/latrl-demo.html`):** A zero-dependency, single-file standalone interactive version of LATRL with seeded conversations, live theme switching, thread branching/summarization, pinning, simulated streaming replies, and a working interactive Focus Timer build preview. Works directly over `file://` or inside an `<iframe>`.

---

## 3. Technical Stack & Architectural Decisions

### Frontend
| Layer | Choice | Rationale |
| --- | --- | --- |
| **Framework** | React 19 + TypeScript | Mature component ergonomics, strict compile-time safety (`tsc --noEmit`), and predictable unidirectional state flow. |
| **Build Tool** | Vite 8 (`@vitejs/plugin-react`) | Fast cold starts and clean production bundling for local desktop launches. |
| **Styling** | Tailwind CSS v4 (`@tailwindcss/vite`) + CSS custom properties | Utility-first layout velocity paired with semantic `--tm-*` CSS variables so switching across all 7 themes is instant with zero runtime CSS-in-JS overhead. |
| **Markdown** | `react-markdown` + `remark-gfm` | Safe React-tree rendering (no `dangerouslySetInnerHTML`) with GitHub-flavored tables, lists, and custom fenced code block actions (Copy, Live Preview). |
| **Icons** | `lucide-react` | Crisp, consistent stroke icons with tree-shaking. |
| **PWA** | `vite-plugin-pwa` (Workbox) | Provides a Web App Manifest and icons for installability while intentionally avoiding precaching HTML/JS/CSS on `localhost` (`globPatterns: ['**/*.{woff2}']`) so local updates take effect immediately without stale cache issues. |

### Data Model & Local-First Persistence
- **Flat normalized message model (`src/types/threadmind.ts`):**
  - Every `Message` belongs to a `chatId` and has `parentId: string | null`.
  - Main-chat messages have `parentId === null`; thread replies reference their parent's `id`.
  - Keeping messages flat simplifies persistence, full-text search, pin filtering, and thread aggregation (`ThreadSummary`) without deep recursive tree mutations.
- **Split Browser Storage (`localStorage` + IndexedDB):**
  - Text workspace state (`chats`, `messages`, `activeChatId`) and lightweight UI preferences (theme, model, effort, collapsed sidebar, panel widths) are persisted synchronously in `localStorage` (`src/services/storage.ts`).
  - Binary/base64 image payloads are stored separately in IndexedDB (`latrl-media-v1`, `src/services/imageStore.ts`) keyed by image ID. This prevents large raster/SVG outputs from exhausting the ~5 MB `localStorage` quota while keeping initial JSON parsing fast.

### Backend Server & Gemini Integration (`server.ts`)
- **Single-process Express server (`tsx server.ts`):**
  - In development, Express mounts Vite in `middlewareMode` (`vite.middlewares`) on port `3000`.
  - In production / desktop mode (`NODE_ENV=production`), Express serves the prebuilt `dist/` bundle with strict `no-cache, no-store, must-revalidate` headers on HTML, service worker, and icon files.
  - Dual-stack binding on local desktops (`httpServer.listen(port)`) ensures compatibility on Windows where `localhost` often resolves to IPv6 `::1`, while binding explicitly to `0.0.0.0` in cloud/CI environments.
- **Gemini SDK (`@google/genai` Interactions API):**
  - All AI calls go through `ai.interactions.create(...)` with `store: false` so conversations are never stored server-side by the API.
  - **Streaming transport:** `/api/chat/stream` uses Server-Sent Events (SSE) emitting structured JSON events (`delta`, `image_start`, `image`, `done`, `error`), allowing seamless inline streaming for text and smooth transitions when the model invokes the `generate_image` tool mid-turn.
  - **Turn normalization:** `buildInteractionSteps` merges consecutive same-role messages and prepends a neutral framing user turn if a thread opens on an assistant message, guaranteeing strict `user_input` / `model_output` alternation.
  - **Context hygiene:** Main chat requests only include `parentId === null` messages; thread requests only include the parent message plus its replies; both receive the chat's active pinned messages inside `system_instruction`.

### Security & Isolation Choices
- **API key isolation:** `GEMINI_API_KEY` is read exclusively from `.env` on the Node.js server (`dotenv/config`). There is no client-side key storage or key-entry UI in the web app.
- **Live Preview sandboxing (`src/utils/artifacts.ts`):**
  - Generated HTML/SVG/React artifacts render inside a sandboxed `<iframe srcDoc>`.
  - Single-file React/TSX snippets are compiled client-side inside the iframe using `@babel/standalone` + React 18 UMD with an injected `window.error` / `unhandledrejection` overlay so broken generations fail gracefully inside the preview pane without crashing LATRL.
- **SVG sanitization (`sanitizeSvgMarkup`):** Free-tier fallback SVGs strip `<script>`, `<foreignObject>`, inline `on*` event attributes, and `javascript:` URIs before base64 encoding.
- **Hardened local management endpoints (`/api/update/apply`, `/api/desktop/install-shortcut`):**
  - Restricted strictly to loopback IPs (`127.0.0.1`, `::1`, `::ffff:127.0.0.1`), local `Host` headers, and requests with no `X-Forwarded-For` proxy header.
  - Mutations require both matching `Origin`/`Host` and a custom `X-Requested-With` header (`LATRL-Updater` / `LATRL-Desktop`) to block cross-site CSRF.
  - All Git and build commands use `child_process.execFile` with fixed argument arrays and branch name regex validation (`SAFE_BRANCH_RE`)—never shell string interpolation.

### Cross-Platform Desktop Packaging (`scripts/`)
A key architectural choice was **avoiding Electron** (~150+ MB runtime overhead) while still delivering a true standalone desktop app experience:

- **macOS (`scripts/macos/LatrlApp.swift` + `scripts/install-app.mjs`):**
  - Compiles a tiny (~100 KB) native Cocoa + `WKWebView` Swift wrapper directly on the user's machine via `swiftc -O -swift-version 5` into `/Applications/LATRL.app` (falling back to `~/Applications/LATRL.app` if `/Applications` is not writable).
  - Generates a complete 10-resolution macOS `.icns` icon (up to `1024×1024`), ad-hoc signs the bundle (`codesign`), and registers it with Launch Services (`lsregister`) so LATRL appears cleanly in Applications, Launchpad, Spotlight, and the Dock.
  - Provides native macOS menu bar shortcuts (`⌘C/V/X/A/Z`, zoom, reload, `⌘Q`), native `NSOpenPanel` file uploads, `WKDownloadDelegate` + `NSSavePanel` downloads, external link handoff to the default browser, and automatic local server boot/teardown tied to the app lifecycle.
  - If Xcode Command Line Tools (`swiftc`) are unavailable, gracefully falls back to an isolated browser app profile (`--user-data-dir=... --app=...`) so it still opens in a dedicated window rather than a Chrome tab.
- **Windows (`install.ps1`, `scripts/launch-latrl.vbs`, `scripts/run-server-hidden.vbs`):**
  - Installs prerequisites via `winget` if missing, builds a custom `.ico`, creates Start Menu and Desktop shortcuts, launches the Node server silently with no console window, and opens Edge/Chrome in chromeless `--app` mode.
- **Linux (`install.sh`, `scripts/install-app.mjs`):**
  - Creates an XDG `.desktop` entry with custom icon and launches in standalone browser app mode.

---

## 4. Repository Structure

```text
latrl/
├── server.ts                       # Express server, Gemini Interactions API proxy, SSE streaming, safe local updater
├── index.html                      # SPA entry point & metadata
├── vite.config.ts                  # Vite 8 + React + Tailwind v4 + Workbox PWA config
├── install.sh / install.ps1        # One-command macOS/Linux & Windows installers
├── LATRL.command / LATRL.bat       # Double-clickable local launchers
├── README.md                       # Quickstart & user guide
├── PROJECT.md                      # Complete project description & technical architecture
├── public/
│   ├── icon.svg, pwa-*.png         # App & PWA icons
│   └── latrl-demo.html             # Self-contained single-file interactive portfolio demo
├── scripts/
│   ├── install-app.mjs             # Cross-platform desktop app & icon installer
│   ├── desktop-launcher.mjs        # Silent background server + standalone window launcher
│   ├── setup.mjs                   # Interactive .env API key setup helper
│   ├── update.mjs                  # CLI self-updater
│   ├── run-server.mjs              # Production/dev server runner for desktop launches
│   ├── npm-public.mjs              # Clean public-registry npm runner
│   ├── launch-latrl.vbs            # Windows silent launcher wrapper
│   ├── run-server-hidden.vbs       # Windows hidden Node server helper
│   └── macos/
│       └── LatrlApp.swift          # Native macOS Cocoa + WKWebView app wrapper
└── src/
    ├── App.tsx                     # Root workspace layout, state orchestration, streaming & shortcuts
    ├── index.css                   # Tailwind v4 entry + 7 WCAG AA theme variable definitions
    ├── types/
    │   ├── threadmind.ts           # Chat, Message, ThreadSummary, RightPanelState types
    │   ├── models.ts               # Gemini model catalog & thinking effort helpers
    │   └── theme.ts                # Theme definitions & persistence
    ├── services/
    │   ├── api.ts                  # Frontend SSE/REST client for /api/* routes
    │   ├── storage.ts              # localStorage workspace persistence
    │   ├── imageStore.ts           # IndexedDB media storage for generated/attached images
    │   └── previewSeed.ts          # Initial demo/preview helpers
    ├── utils/
    │   ├── artifacts.ts            # Fenced code block extraction & sandboxed iframe srcDoc builder
    │   ├── attachments.ts          # File reading, validation & base64 encoding
    │   └── search.ts               # Global & scoped in-chat search matching and snippets
    └── components/
        ├── Sidebar.tsx             # Collapsible chat list, search trigger, theme & update indicators
        ├── MessageItem.tsx         # Message rendering, hover actions, thread chips & preview triggers
        ├── Composer.tsx            # Unified slim Enter-to-send input, mode toggles, model/effort picker, attachments
        ├── RightPanel.tsx          # Resizable panel for Threads index, active Thread, Pinned, Live Preview, Image viewer
        ├── MarkdownRenderer.tsx    # GFM Markdown renderer with syntax-framed code blocks & preview buttons
        ├── GlobalSearchModal.tsx   # ⌘K workspace-wide search modal
        ├── LocalSearchBar.tsx      # ⌘F in-chat search bar with scope tabs
        ├── SettingsModal.tsx       # Theme picker, workspace reset, desktop install & update controls
        ├── SetupGuide.tsx          # First-run API key configuration screen
        └── PWAInstallButton.tsx    # Browser PWA install prompt button
```

---

## 5. Local Server API Reference

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/health` | `GET` | Returns server status, whether `GEMINI_API_KEY` is configured, default model, and local package version. |
| `/api/chat/stream` | `POST` | Streams text replies via SSE (`delta`, `image_start`, `image`, `done`, `error`) using Gemini Interactions API with pinned context, thread scoping, Build mode, and automatic `generate_image` tool execution. |
| `/api/chat/summarize` | `POST` | Synthesizes a concise 2–3 sentence summary of a side thread for posting back to the main chat. |
| `/api/chat/image` | `POST` | Dedicated image generation & reference-image editing endpoint (Nano Banana with automatic sanitized SVG free-tier fallback). |
| `/api/update/status` | `GET` | Checks Git `origin` (cached for 2 minutes) to report commits behind and latest version/summary. |
| `/api/update/apply` | `POST` | Localhost-only, origin-verified fast-forward `git pull`, conditional `npm install`, Vite rebuild, and desktop icon refresh. |
| `/api/desktop/status` | `GET` | Reports whether local desktop shortcut installation is supported on the current OS. |
| `/api/desktop/install-shortcut` | `POST` | Localhost-only, origin-verified trigger to install/refresh the native desktop app bundle and icon. |
