# LATRL

**Think and build in threads.**

LATRL is a minimalist, local-first AI workspace for branching side questions into focused threads, pinning key decisions into context, building live interactive previews, and generating images—all stored privately in your browser.

---

## One-Command Install (Windows, macOS & Linux)

Paste **one command** into your terminal. It installs LATRL, asks for your Gemini API key once, adds the custom **LATRL** app icon to your Start Menu / Desktop / Applications, and launches the app automatically.

### Windows (PowerShell)
```powershell
irm https://raw.githubusercontent.com/Gassling/latrl/main/install.ps1 | iex
```
*(Automatically installs Git and Node.js via Windows `winget` if you don't have them yet.)*

### macOS & Linux (Terminal)
```bash
curl -fsSL https://raw.githubusercontent.com/Gassling/latrl/main/install.sh | bash
```
*(Requires [Node.js LTS](https://nodejs.org) and Git.)*

### What You Need Before You Start
A free **Gemini API key** from **[Google AI Studio](https://aistudio.google.com/apikey)** (sign in → **Create API key** → copy the key starting with `AIza...`). The installer will ask you to paste it once and saves it privately in your local `.env` file.

> **Note about Google One:** A consumer Google One AI plan only covers Google's own apps (such as gemini.google.com). Custom apps like LATRL use the **Gemini Developer API**, which has a free tier plus an optional pay-as-you-go paid plan in Google AI Studio.

---

## Opening & Updating LATRL Later

- **Open anytime:** Click the **LATRL** icon in your **Start Menu / Desktop** (Windows), **Applications / Launchpad / Spotlight** (macOS), or **App Launcher** (Linux). It starts silently in the background with no terminal window and opens in a clean standalone app window.
  - *macOS note:* The installer builds a lightweight native **LATRL.app** wrapper (using macOS WebKit) into `/Applications/LATRL.app` (or `~/Applications/LATRL.app` if `/Applications` is locked) so it has its own icon in Applications, Launchpad, and the Dock. If Xcode Command Line Tools aren't installed, it automatically falls back to an isolated standalone browser app window.
- **Update anytime (1 click or 1 command):**
  - Click **Update now** inside the LATRL sidebar or **Settings** whenever an update is available, **or**
  - Re-run the exact same one-line install command above (or run `npm run update` inside your `latrl` folder).
  - Your local `.env` API key and all browser chats, threads, pins, and images are always preserved.

<details>
<summary><strong>Manual setup (if you prefer cloning yourself)</strong></summary>

1. Install **[Node.js LTS](https://nodejs.org)** and **[Git](https://git-scm.com/downloads)**.
2. Clone and install:
   ```bash
   git clone https://github.com/Gassling/latrl.git
   cd latrl
   npm install
   npm run install-app
   ```
   `npm run install-app` prompts for your Gemini API key (if not in `.env` yet), builds the fast desktop bundle, and adds the **LATRL** icon to your Start Menu / Desktop / Applications.
3. Launch via the installed **LATRL** icon, double-click `LATRL.bat` (Windows) / `LATRL.command` (macOS), or run `npm run dev`.

</details>

---

## Free vs. Paid Models

| Mode / Model | Works on Free API Key? | Notes |
| --- | --- | --- |
| **Helium** (Default) | Yes | Fast, balanced everyday reasoning and Build mode |
| **Flash Lite** | Yes | Ultra-fast responses for quick iterations |
| **Image (Vector fallback)** | Yes | Automatically creates clean SVG illustrations on free keys |
| **Nano Banana** (Raster images) | Paid plan required | Photorealistic & illustrated image generation and editing |
| **Neon** & **Carbon** | Paid plan required | Deeper reasoning models with adjustable thinking effort |

To unlock **Nano Banana**, **Neon**, or **Carbon**, add a paid plan to your API key's project inside [Google AI Studio](https://aistudio.google.com/apikey).

---

## Privacy & Local Storage

- **Your chats stay on your device:** Conversations, threads, pinned messages, attached files, and generated images are saved locally in your browser (`localStorage` and IndexedDB).
- **Your API key stays on your machine:** `GEMINI_API_KEY` lives only in your local `.env` file (which is ignored by Git) and is used strictly by the local server proxy—never exposed to the browser.

---

## Key Features

- **Standalone Desktop App:** Launches in a clean native/standalone window with its own custom LATRL icon in your Applications / Launchpad (macOS), Start Menu / Desktop (Windows), or App Launcher (Linux).
- **Side-by-side Threads & Thread Switcher:** Hover over any message and click **Reply in thread** to explore tangents with isolated context, browse all threads in a chat from the header **Threads** button (and switch between them inside the panel), and summarize or publish key replies back to the main chat.
- **Pinned Context:** Pin important constraints or decisions so every future reply in that chat stays aligned.
- **Build Mode & Live Preview:** Toggle **Build** in the composer to generate interactive HTML/JS/React apps and inspect them side-by-side in a sandboxed preview.
- **Image Mode:** Generate and iteratively edit images (or attach reference images, PDFs, and code files with `+`).
- **Workspace Polish & Focus Layout:** Collapse the sidebar (`⌘\` / `Ctrl+\`), drag the left edge of the right panel to resize it (double-click to reset), click any chat title in the header to rename inline, and hover messages to copy or branch.
- **Workspace & In-Chat Search:** Press `⌘K` / `Ctrl+K` to search across all chats, or `⌘F` / `Ctrl+F` to search inside the current chat and its threads.
- **Themes:** Switch between 7 WCAG AA color themes (Cloud Light, Sunlit Sage, Warm Apricot, Coastal Teal, Midnight Slate, Monochrome, and Monochrome Dark).

### Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Enter` / `Shift+Enter` | Send message / insert a new line |
| `⌘K` / `Ctrl+K` | Global search across all chats and threads |
| `⌘F` / `Ctrl+F` | Search within the current chat |
| `⌘\` / `Ctrl+\` | Collapse or expand the sidebar |
| `Esc` | Close active search or dialog |

---

## Uninstalling LATRL

LATRL does not run any background launch agents or system services—uninstalling simply removes the app icon and the local `latrl` folder (which also deletes your local `.env` API key).

### macOS (Terminal)
Quit LATRL (`⌘Q`) first, then run:
```bash
rm -rf /Applications/LATRL.app ~/Applications/LATRL.app ~/latrl
```
*(Optional: to also delete saved local app data and preferences, run `rm -rf ~/Library/Application\ Support/LATRL ~/Library/WebKit/com.latrl.workspace ~/Library/Preferences/com.latrl.workspace.plist`.)*

### Windows (PowerShell)
Close LATRL first, then run:
```powershell
Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'node') { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
Remove-Item -Force -ErrorAction SilentlyContinue "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\LATRL.lnk", "$env:USERPROFILE\Desktop\LATRL.lnk", "$env:USERPROFILE\OneDrive\Desktop\LATRL.lnk"
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue "$env:LOCALAPPDATA\LATRL", "$env:USERPROFILE\latrl"
```

### Linux (Terminal)
Close LATRL first, then run:
```bash
rm -rf ~/.local/share/applications/latrl.desktop ~/latrl
```

*(If you installed LATRL into a custom folder instead of `~/latrl`, delete that folder too. If you opened LATRL in a regular browser, you can clear its saved chats by clearing site data for `http://localhost:3000`.)*

---

## Troubleshooting

- **`npm warn` or `install-scripts` messages during `npm install`:** Deprecation warnings are normal and safe to ignore. If you're on npm 11+ and see an `allowScripts` notice for `esbuild` and the app fails to start, run `npm install-scripts approve esbuild` and then `npm install`.
- **`'tsx' is not recognized`:** Make sure you are inside the `latrl` folder (`cd latrl`) and ran `npm install` first.
- **macOS didn't update the app icon or still opened in Chrome:** Re-run the macOS one-line install command (or `npm run install-app` inside your `latrl` folder) so macOS registers the native `LATRL.app` bundle in `/Applications`.
- **Switching from terminal to the app icon (or restarting after an update):** When you open LATRL from the app icon, it reuses the local server if it's already running or starts it silently in the background if not. If an update requires a server restart, quit LATRL (`⌘Q` on macOS) or close the terminal running `npm run dev` and open LATRL again.

---

## Project Overview & Architecture

For a complete breakdown of LATRL's product design, data model, Gemini integration, security decisions, and desktop packaging architecture, see **[PROJECT.md](./PROJECT.md)**.
