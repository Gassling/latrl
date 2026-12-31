import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const port = Number(process.env.PORT) || 3000;
const appUrl = `http://localhost:${port}`;

function isServerReady() {
  return new Promise((resolve) => {
    const req = http.get(`${appUrl}/api/health`, { timeout: 1200 }, (res) => {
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

function startBackgroundServer() {
  const tsxCli = path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const serverEntry = path.join(projectRoot, 'server.ts');
  const logPath = path.join(os.tmpdir(), 'latrl-server.log');
  const logFd = fs.openSync(logPath, 'a');

  const env = {
    ...process.env,
    PORT: String(port),
    LATRL_NO_OPEN: '1',
  };

  if (fs.existsSync(tsxCli)) {
    const child = spawn(process.execPath, [tsxCli, serverEntry], {
      cwd: projectRoot,
      env,
      shell: false,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', logFd, logFd],
    });
    child.unref();
    fs.closeSync(logFd);
    return;
  }

  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const child = spawn(npmBin, ['run', 'dev'], {
    cwd: projectRoot,
    env,
    shell: false,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', logFd, logFd],
  });
  child.unref();
  fs.closeSync(logFd);
}

function openStandaloneWindow() {
  const browserPath = getStandaloneBrowserCandidates().find((candidate) =>
    fs.existsSync(candidate)
  );

  if (browserPath) {
    const child = spawn(
      browserPath,
      [`--app=${appUrl}`, '--new-window', '--class=LATRL'],
      {
        shell: false,
        detached: true,
        stdio: 'ignore',
      }
    );
    child.unref();
    return;
  }

  // Fallback to default OS opener if no Chromium browser was found
  if (process.platform === 'darwin') {
    const child = spawn('open', [appUrl], {
      shell: false,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  } else if (process.platform === 'linux') {
    const child = spawn('xdg-open', [appUrl], {
      shell: false,
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  }
}

async function main() {
  const alreadyRunning = await isServerReady();
  if (!alreadyRunning) {
    startBackgroundServer();
    // Wait up to 25 seconds for the local server to finish booting
    for (let i = 0; i < 100; i += 1) {
      await sleep(250);
      if (await isServerReady()) {
        break;
      }
    }
  }
  openStandaloneWindow();
}

main().catch((err) => {
  console.error('LATRL desktop launcher error:', err);
  process.exit(1);
});
