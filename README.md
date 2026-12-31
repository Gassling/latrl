# LATRL

**Think and build in threads.**

LATRL is a minimalist, local-first AI workspace for branching side questions into focused threads, pinning key decisions into context, building live interactive previews, and generating images—all stored privately in your browser.

---

## Quick Setup (About 3 Minutes)

No database, cloud account, or coding experience is required. Follow these steps to run LATRL on your own computer.

### Step 1 — Install Node.js and Git

You'll need two free tools installed on your computer (both only need to be installed once):

#### 1. Node.js (runs the app)
1. Go to **[nodejs.org](https://nodejs.org)**
2. Download and install the **LTS** version (recommended for most users)
3. Accept the default installer options

#### 2. Git (downloads the app and enables one-click updates)
- **Check if you already have it:** Open **Terminal** (Mac) or **Command Prompt / PowerShell** (Windows) and type `git --version`. If you see a version number (like `git version 2.x`), you're already set!
- **Mac:** If Git isn't installed yet, running `git --version` in Terminal will automatically pop up an Apple prompt to install **Command Line Developer Tools**—click **Install** and wait a minute for it to finish. (Or download the installer from **[git-scm.com/downloads/mac](https://git-scm.com/downloads/mac)**.)
- **Windows:** Go to **[git-scm.com/downloads/win](https://git-scm.com/downloads/win)**, download the installer, and click **Next** through the default options.
- **Linux:** Run `sudo apt install git` (Ubuntu/Debian) or `sudo dnf install git` (Fedora).

*(After installing Node.js or Git, close and reopen your Terminal / Command Prompt window so it picks up the new commands.)*

### Step 2 — Download LATRL

- **Recommended (enables one-click automatic updates):** Open **Terminal** (Mac) or **Command Prompt / PowerShell** (Windows) and paste:
  ```bash
  git clone https://github.com/Gassling/latrl.git
  cd latrl
  ```
- **Or without Git:** Click the green **Code** button on **[github.com/Gassling/latrl](https://github.com/Gassling/latrl)**, choose **Download ZIP**, and unzip the `latrl` folder anywhere on your computer *(note: one-click updates require installing with Git above)*.

### Step 3 — Get a Free Gemini API Key

LATRL connects to Google's Gemini models using an API key (a private password that lets your copy of the app talk to Gemini).

1. Open **[Google AI Studio — API Keys](https://aistudio.google.com/apikey)** and sign in with your Google account.
2. Click **Create API key**.
3. Copy the key that starts with `AIza...` (keep it private—don't share it publicly).

> **Note about Google One:** A consumer Google One AI plan only covers Google's own apps (such as gemini.google.com). Custom apps like LATRL use the **Gemini Developer API**, which has its own free tier and separate optional pay-as-you-go billing in Google AI Studio.

### Step 4 — Install, Add Your Key, and Launch

Open **Terminal** (Mac) or **Command Prompt / PowerShell** (Windows) inside the LATRL folder, then run these three commands one by one:

```bash
npm install
npm run setup
npm run dev
```

- `npm install` downloads the app's packages (only needed once).
- `npm run setup` saves your Gemini API key safely into a local `.env` file and offers to install the **LATRL** desktop app icon.
- `npm run dev` starts LATRL and **automatically opens it in its own standalone window** with the custom LATRL icon (no browser tabs or address bar).

#### Open LATRL Like a Normal App (Custom Icon in Start Menu / App Drawer / Taskbar)
Run this once (or click **Add to Start Menu & Desktop** inside **Settings → Desktop app**):
```bash
npm run install-app
```
- **Windows:** Adds **LATRL** with its custom blue icon to your **Start Menu (App Drawer)** and **Desktop**. Right-click it in the Start Menu and choose **Pin to taskbar** to keep it in your taskbar permanently. Clicking it starts LATRL silently in the background (no terminal window) and opens the standalone app window.
- **Mac:** Creates `~/Applications/LATRL.app` with the custom LATRL icon so you can open it from **Spotlight** or drag it into your **Dock**.
- **Linux:** Adds **LATRL** with its custom icon to your desktop app launcher.

You can also double-click `LATRL.bat` (Windows) or `LATRL.command` (Mac) anytime, or use **Install app** in the sidebar to install the PWA directly through Edge/Chrome. *(Prefer to open LATRL manually in a normal browser tab? Set `LATRL_NO_OPEN=1` before running `npm run dev` and visit **[http://localhost:3000](http://localhost:3000)**.)*

> **Prefer to create `.env` manually?** Copy `.env.example` to a new file named `.env` in the project root and set:
> ```env
> GEMINI_API_KEY="paste-your-key-here"
> ```

---

## Updating LATRL

When installed with `git clone`, LATRL automatically checks GitHub for new versions every time you launch it:

- If a new version is available, an **Update available** card appears in the sidebar and in **Settings**.
- Click **Update now** to pull the latest version and install any new packages automatically—your **`.env` API key** and all **previous chats, threads, pins, and images** are completely preserved.
- You can also update from your terminal anytime with:
  ```bash
  npm run update
  ```

---

## Free vs. Paid Models

| Mode / Model | Works on Free API Key? | Notes |
| --- | --- | --- |
| **Helium** (Default) | Yes | Fast, balanced everyday reasoning and Build mode |
| **Flash Lite** | Yes | Ultra-fast responses for quick iterations |
| **Image (Vector fallback)** | Yes | Automatically creates clean SVG illustrations on free keys |
| **Nano Banana** (Raster images) | Billing required | Photorealistic & illustrated image generation and editing |
| **Neon** & **Carbon** | Billing required | Deeper reasoning models with adjustable thinking effort |

To unlock **Nano Banana**, **Neon**, or **Carbon**, enable billing on your API key's project inside [Google AI Studio](https://aistudio.google.com/apikey).

---

## Privacy & Local Storage

- **Your chats stay on your device:** Conversations, threads, pinned messages, attached files, and generated images are saved locally in your browser (`localStorage` and IndexedDB).
- **Your API key stays on your machine:** `GEMINI_API_KEY` lives only in your local `.env` file (which is ignored by Git) and is used strictly by the local server proxy—never exposed to the browser.

---

## Key Features

- **Standalone Desktop App:** Launches automatically in a clean chromeless window with its own custom LATRL icon in your Start Menu / App Drawer, Desktop, and Taskbar/Dock.
- **Side-by-side Threads:** Hover over any message and click **Reply in thread** to explore tangents with isolated context, then summarize or publish key replies back to the main chat.
- **Pinned Context:** Pin important constraints or decisions so every future reply in that chat stays aligned.
- **Build Mode & Live Preview:** Toggle **Build** in the composer to generate interactive HTML/JS apps and inspect them side-by-side in a sandboxed preview.
- **Image Mode:** Generate and iteratively edit images (or attach reference images, PDFs, and code files with `+`).
- **Workspace & In-Chat Search:** Press `⌘K` / `Ctrl+K` to search across all chats, or `⌘F` / `Ctrl+F` to search inside the current chat and its threads.
- **Themes:** Switch between 7 WCAG AA color themes (including Cloud Light, Sunlit Sage, Warm Apricot, Coastal Teal, Midnight Slate, Monochrome, and Monochrome Dark).

---

## Troubleshooting

- **`npm warn` or `install-scripts` messages during `npm install`:** Deprecation warnings are normal and safe to ignore. If you're on npm 11+ and see an `allowScripts` notice for `esbuild` and the app fails to start, run `npm install-scripts approve esbuild` and then `npm install`.
- **`'tsx' is not recognized`:** Make sure you are inside the `latrl` folder (`cd latrl`) and ran `npm install` first.
- **Switching from terminal to the app icon (or restarting after an update):** When you open LATRL from the Start Menu / Desktop icon, it reuses the local server if it's already running or starts it silently in the background if not. If an update requires a server restart, close the terminal running `npm run dev` (or end the background `node` process) and open LATRL again.

