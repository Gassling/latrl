import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runPublicNpmInstallSync } from './npm-public.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const port = Number(process.env.PORT) || 3000;
const appUrl = `http://localhost:${port}`;
const logPath = path.join(os.tmpdir(), 'latrl-server.log');
const exitPath = path.join(os.tmpdir(), 'latrl-server.exit');

function checkHealthUrl(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 800 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function isServerReady() {
  if (await checkHealthUrl(`http://127.0.0.1:${port}/api/health`)) {
    return true;
  }
  return checkHealthUrl(`http://localhost:${port}/api/health`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getStandaloneBrowserCandidates() {
  if (process.platform === 'win32') {
    const programFiles = process.env['ProgramFiles'] ?? 'C:\\Program Files';
    const programFilesX86 =
      process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
    const localAppData = process.env['LOCALAPPDATA'] ?? '';
    return [
      path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      localAppData
        ? path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe')
        : '',
      path.join(
        programFiles,
        'BraveSoftware',
        'Brave-Browser',
        'Application',
        'brave.exe'
      ),
      localAppData
        ? path.join(
            localAppData,
            'BraveSoftware',
            'Brave-Browser',
            'Application',
            'brave.exe'
          )
        : '',
    ].filter(Boolean);
  }

  if (process.platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Arc.app/Contents/MacOS/Arc',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
  }

  if (process.platform === 'linux' && process.env.DISPLAY) {
    return [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/microsoft-edge',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/brave-browser',
    ];
  }

  return [];
}

function ensureDependenciesInstalled() {
  const requiredFiles = [
    path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
    path.join(projectRoot, 'node_modules', 'vite', 'package.json'),
    path.join(projectRoot, 'node_modules', 'vite-plugin-pwa', 'package.json'),
    path.join(projectRoot, 'node_modules', 'express', 'package.json'),
  ];

  const missing = requiredFiles.some((file) => !fs.existsSync(file));
  if (!missing) return;

  runPublicNpmInstallSync(projectRoot, {
    timeout: 180000,
    stdio: 'ignore',
  });
}

function startBackgroundServer() {
  try {
    if (fs.existsSync(exitPath)) fs.unlinkSync(exitPath);
  } catch {
    // Ignore
  }

  if (process.platform === 'win32') {
    // Use GUI-subsystem wscript.exe so Windows NEVER flashes a black Node.js console window
    const wscriptExe = path.join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'wscript.exe'
    );
    const vbsPath = path.join(projectRoot, 'scripts', 'run-server-hidden.vbs');
    const child = spawn(wscriptExe, ['//B', '//Nologo', vbsPath], {
      cwd: projectRoot,
      shell: false,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();
    return;
  }

  const runnerPath = path.join(projectRoot, 'scripts', 'run-server.mjs');
  const child = spawn(process.execPath, [runnerPath], {
    cwd: projectRoot,
    shell: false,
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

function findNativeMacAppBundle() {
  if (process.platform !== 'darwin') return null;
  const candidates = [
    '/Applications/LATRL.app',
    path.join(os.homedir(), 'Applications', 'LATRL.app'),
  ];
  for (const bundleDir of candidates) {
    if (fs.existsSync(path.join(bundleDir, 'Contents', 'Resources', 'native-app'))) {
      return bundleDir;
    }
  }
  return null;
}

function openStandaloneWindow(targetUrl) {
  // On macOS, prefer the native WKWebView LATRL.app bundle unless we were
  // already invoked by a fallback LATRL.app bundle shell script.
  if (process.platform === 'darwin' && process.env.LATRL_FROM_APP_BUNDLE !== '1') {
    const nativeBundle = findNativeMacAppBundle();
    if (nativeBundle && targetUrl.startsWith(`http://localhost:${port}`)) {
      const child = spawn('open', ['-a', nativeBundle], {
        shell: false,
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      return;
    }
  }

  const browserPath = getStandaloneBrowserCandidates().find((candidate) =>
    fs.existsSync(candidate)
  );

  if (browserPath) {
    const browserArgs = [`--app=${targetUrl}`, '--new-window', '--class=LATRL'];
    if (process.platform === 'darwin') {
      // On macOS, Chrome/Edge/Brave ignore --app when forwarding to an already
      // running default profile. A dedicated LATRL profile guarantees a clean
      // standalone app window with persistent localStorage.
      const profileDir = path.join(
        os.homedir(),
        'Library',
        'Application Support',
        'LATRL',
        'browser-profile'
      );
      try {
        fs.mkdirSync(profileDir, { recursive: true });
        browserArgs.unshift(
          `--user-data-dir=${profileDir}`,
          '--no-first-run',
          '--no-default-browser-check'
        );
      } catch {
        // Fall back to default flags if profile directory cannot be created
      }
    }
    const child = spawn(browserPath, browserArgs, {
      shell: false,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    return;
  }

  if (process.platform === 'win32') {
    const child = spawn('cmd.exe', ['/c', 'start', '', targetUrl], {
      shell: false,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
    });
    child.unref();
  } else if (process.platform === 'darwin') {
    const child = spawn('open', [targetUrl], {
      shell: false,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  } else if (process.platform === 'linux') {
    const child = spawn('xdg-open', [targetUrl], {
      shell: false,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  }
}

function escapeHtml(str) {
  return str
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function openStartupErrorPage(summary, logExcerpt) {
  const errorPagePath = path.join(os.tmpdir(), 'latrl-startup-error.html');
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>LATRL — Startup Check</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f4f7fb; color: #0f172a; margin: 0; padding: 32px; }
    .card { max-width: 680px; margin: 0 auto; background: #ffffff; border: 1px solid #d9e2ef; border-radius: 16px; padding: 24px 28px; box-shadow: 0 4px 18px rgba(15,23,42,0.06); }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 14px; line-height: 1.55; color: #475569; margin: 0 0 14px; }
    pre { background: #0f172a; color: #e2e8f0; border-radius: 10px; padding: 14px; overflow-x: auto; font-size: 12px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
    code { background: #eef3fb; color: #1e40af; padding: 2px 6px; border-radius: 6px; font-size: 12.5px; }
    ol { font-size: 13.5px; line-height: 1.6; color: #334155; padding-left: 20px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>LATRL could not start its local server</h1>
    <p>${escapeHtml(summary)}</p>
    <ol>
      <li>Open PowerShell / Terminal inside <code>${escapeHtml(projectRoot)}</code></li>
      <li>Run <code>npm install</code> (if npm 11 warns about esbuild scripts, also run <code>npm install-scripts approve esbuild</code> then <code>npm install</code>)</li>
      <li>Test with <code>npm run dev</code> to verify startup, then use the LATRL app icon anytime.</li>
    </ol>
    ${logExcerpt ? `<pre>${escapeHtml(logExcerpt)}</pre>` : ''}
  </div>
</body>
</html>`;
  fs.writeFileSync(errorPagePath, html, 'utf-8');
  openStandaloneWindow(pathToFileURL(errorPagePath).href);
}

async function main() {
  if (await isServerReady()) {
    openStandaloneWindow(appUrl);
    return;
  }

  try {
    ensureDependenciesInstalled();
  } catch (err) {
    openStartupErrorPage(
      'Missing packages could not be installed automatically.',
      err instanceof Error ? err.message : String(err)
    );
    return;
  }

  startBackgroundServer();

  // Poll every 100ms (up to 15s), exiting immediately if the server crashes
  let ready = false;
  let earlyExitCode = null;
  for (let i = 0; i < 150; i += 1) {
    await sleep(100);
    if (await isServerReady()) {
      ready = true;
      break;
    }
    if (fs.existsSync(exitPath)) {
      try {
        earlyExitCode = fs.readFileSync(exitPath, 'utf-8').trim();
      } catch {
        earlyExitCode = '1';
      }
      break;
    }
  }

  if (ready) {
    openStandaloneWindow(appUrl);
    return;
  }

  let logText = '';
  try {
    logText = fs.readFileSync(logPath, 'utf-8').trim().slice(-2500);
  } catch {
    logText = '';
  }

  openStartupErrorPage(
    earlyExitCode !== null
      ? `The local server exited early (code ${earlyExitCode}) before accepting connections.`
      : 'The local server took too long to respond on port 3000.',
    logText || `No log output was captured (checked ${logPath}).`
  );
}

main().catch((err) => {
  openStartupErrorPage(
    'Unexpected launcher error.',
    err instanceof Error ? err.message : String(err)
  );
  process.exit(1);
});
