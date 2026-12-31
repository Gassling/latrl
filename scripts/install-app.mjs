import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

async function createWindowsShortcut(shortcutPath, targetPath, args, workingDir, iconPath) {
  const psScript = [
    '$ws = New-Object -ComObject WScript.Shell',
    '$s = $ws.CreateShortcut($env:LATRL_SHORTCUT_PATH)',
    '$s.TargetPath = $env:LATRL_TARGET_PATH',
    '$s.Arguments = $env:LATRL_ARGS',
    '$s.WorkingDirectory = $env:LATRL_WORKDIR',
    '$s.IconLocation = "$($env:LATRL_ICON_PATH),0"',
    '$s.Description = "LATRL - Think and build in threads"',
    '$s.Save()',
  ].join('; ');

  await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
    {
      shell: false,
      windowsHide: true,
      timeout: 15000,
      env: {
        ...process.env,
        LATRL_SHORTCUT_PATH: shortcutPath,
        LATRL_TARGET_PATH: targetPath,
        LATRL_ARGS: args,
        LATRL_WORKDIR: workingDir,
        LATRL_ICON_PATH: iconPath,
      },
    }
  );
}

async function refreshWindowsIconCache() {
  try {
    const ie4uinit = path.join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'ie4uinit.exe'
    );
    if (fs.existsSync(ie4uinit)) {
      await execFileAsync(ie4uinit, ['-show'], {
        shell: false,
        windowsHide: true,
        timeout: 5000,
      });
    }
  } catch {
    // Non-fatal: Windows will still pick up the new icon automatically
  }
}

function prepareVersionedWindowsIcon(sourceIcoPath) {
  try {
    const bytes = fs.readFileSync(sourceIcoPath);
    const hash = crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 10);
    const iconCacheDir = path.join(
      process.env.LOCALAPPDATA || os.tmpdir(),
      'LATRL',
      'icons'
    );
    fs.mkdirSync(iconCacheDir, { recursive: true });
    const targetName = `latrl-${hash}.ico`;
    const targetPath = path.join(iconCacheDir, targetName);
    if (!fs.existsSync(targetPath)) {
      fs.writeFileSync(targetPath, bytes);
    }
    for (const file of fs.readdirSync(iconCacheDir)) {
      if (file.startsWith('latrl-') && file.endsWith('.ico') && file !== targetName) {
        try {
          fs.unlinkSync(path.join(iconCacheDir, file));
        } catch {
          // Ignore locked icon file from previous session
        }
      }
    }
    return targetPath;
  } catch {
    return sourceIcoPath;
  }
}

async function installWindowsApp() {
  const vbsPath = path.join(projectRoot, 'scripts', 'launch-latrl.vbs');
  const rawIcoPath = path.join(projectRoot, 'public', 'favicon.ico');
  const icoPath = prepareVersionedWindowsIcon(rawIcoPath);
  const wscriptExe = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'wscript.exe'
  );
  const args = `//B //Nologo "${vbsPath}"`;
  const created = [];

  const appData = process.env.APPDATA;
  if (appData) {
    const startMenuDir = path.join(
      appData,
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs'
    );
    if (fs.existsSync(startMenuDir)) {
      const startMenuShortcut = path.join(startMenuDir, 'LATRL.lnk');
      await createWindowsShortcut(
        startMenuShortcut,
        wscriptExe,
        args,
        projectRoot,
        icoPath
      );
      created.push('Start Menu (App Drawer)');
    }
  }

  const desktopCandidates = [
    path.join(os.homedir(), 'OneDrive', 'Desktop'),
    path.join(os.homedir(), 'Desktop'),
  ];
  const desktopDir = desktopCandidates.find((dir) => fs.existsSync(dir));
  if (desktopDir) {
    const desktopShortcut = path.join(desktopDir, 'LATRL.lnk');
    await createWindowsShortcut(
      desktopShortcut,
      wscriptExe,
      args,
      projectRoot,
      icoPath
    );
    created.push('Desktop');
  }

  await refreshWindowsIconCache();

  return {
    platform: 'win32',
    locations: created,
    hint: 'Press the Windows key and type "LATRL" (right-click it to Pin to taskbar), or double-click the LATRL icon on your Desktop.',
  };
}

async function installMacApp() {
  const appsDir = path.join(os.homedir(), 'Applications');
  const bundleDir = path.join(appsDir, 'LATRL.app');
  const contentsDir = path.join(bundleDir, 'Contents');
  const macosDir = path.join(contentsDir, 'MacOS');
  const resourcesDir = path.join(contentsDir, 'Resources');

  fs.mkdirSync(macosDir, { recursive: true });
  fs.mkdirSync(resourcesDir, { recursive: true });

  const launcherScriptPath = path.join(projectRoot, 'scripts', 'desktop-launcher.mjs');
  const nodePath = process.execPath;
  const binScript = [
    '#!/bin/bash',
    `export PATH="/usr/local/bin:/opt/homebrew/bin:$PATH"`,
    `"${nodePath}" "${launcherScriptPath}" >/dev/null 2>&1 &`,
    '',
  ].join('\n');

  const binPath = path.join(macosDir, 'LATRL');
  fs.writeFileSync(binPath, binScript, { mode: 0o755 });

  // Try building native .icns using built-in macOS sips + iconutil
  const pngSrc = path.join(projectRoot, 'public', 'pwa-512x512.png');
  let iconFileName = 'AppIcon.png';
  if (fs.existsSync(pngSrc)) {
    fs.copyFileSync(pngSrc, path.join(resourcesDir, 'AppIcon.png'));
    try {
      const iconsetDir = path.join(os.tmpdir(), `latrl-${Date.now()}.iconset`);
      fs.mkdirSync(iconsetDir, { recursive: true });
      const iconSizes = [
        [16, 'icon_16x16.png'],
        [32, 'icon_16x16@2x.png'],
        [32, 'icon_32x32.png'],
        [64, 'icon_32x32@2x.png'],
        [128, 'icon_128x128.png'],
        [256, 'icon_128x128@2x.png'],
        [256, 'icon_256x256.png'],
        [512, 'icon_256x256@2x.png'],
        [512, 'icon_512x512.png'],
      ];
      for (const [sz, name] of iconSizes) {
        await execFileAsync(
          'sips',
          ['-z', String(sz), String(sz), pngSrc, '--out', path.join(iconsetDir, name)],
          { shell: false, timeout: 10000 }
        );
      }
      await execFileAsync(
        'iconutil',
        ['-c', 'icns', iconsetDir, '-o', path.join(resourcesDir, 'AppIcon.icns')],
        { shell: false, timeout: 10000 }
      );
      fs.rmSync(iconsetDir, { recursive: true, force: true });
      iconFileName = 'AppIcon.icns';
    } catch {
      iconFileName = 'AppIcon.png';
    }
  }

  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>LATRL</string>
  <key>CFBundleIdentifier</key>
  <string>com.latrl.workspace</string>
  <key>CFBundleName</key>
  <string>LATRL</string>
  <key>CFBundleDisplayName</key>
  <string>LATRL</string>
  <key>CFBundleIconFile</key>
  <string>${iconFileName}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleVersion</key>
  <string>0.1.0</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
`;
  fs.writeFileSync(path.join(contentsDir, 'Info.plist'), infoPlist, 'utf-8');

  return {
    platform: 'darwin',
    locations: ['~/Applications/LATRL.app'],
    hint: 'Open LATRL anytime from Spotlight (⌘Space → LATRL) or drag ~/Applications/LATRL.app into your Dock.',
  };
}

async function installLinuxApp() {
  const appsDir = path.join(os.homedir(), '.local', 'share', 'applications');
  fs.mkdirSync(appsDir, { recursive: true });
  const desktopFile = path.join(appsDir, 'latrl.desktop');
  const launcherPath = path.join(projectRoot, 'scripts', 'desktop-launcher.mjs');
  const iconPath = path.join(projectRoot, 'public', 'pwa-512x512.png');

  const content = [
    '[Desktop Entry]',
    'Type=Application',
    'Name=LATRL',
    'Comment=Think and build in threads',
    `Exec="${process.execPath}" "${launcherPath}"`,
    `Icon=${iconPath}`,
    'Terminal=false',
    'Categories=Productivity;Utility;',
    'StartupWMClass=LATRL',
    '',
  ].join('\n');

  fs.writeFileSync(desktopFile, content, { mode: 0o755 });

  return {
    platform: 'linux',
    locations: ['Application Launcher (~/.local/share/applications/latrl.desktop)'],
    hint: 'Open LATRL anytime from your desktop app launcher and pin it to your dock/panel.',
  };
}

function resolveNpmInvocation() {
  const npmCliCandidates = [
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.resolve(
      path.dirname(process.execPath),
      '..',
      'lib',
      'node_modules',
      'npm',
      'bin',
      'npm-cli.js'
    ),
  ];
  const npmCli = npmCliCandidates.find((p) => fs.existsSync(p));
  if (npmCli) {
    return { cmd: process.execPath, prefixArgs: [npmCli] };
  }
  return { cmd: 'npm', prefixArgs: [] };
}

async function ensureDependenciesInstalled() {
  const viteBin = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const tsxBin = path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (fs.existsSync(viteBin) && fs.existsSync(tsxBin)) return;
  const { cmd, prefixArgs } = resolveNpmInvocation();
  await execFileAsync(cmd, [...prefixArgs, 'install', '--no-audit', '--no-fund'], {
    cwd: projectRoot,
    shell: false,
    windowsHide: true,
    timeout: 180000,
  });
}

async function buildFastProductionBundle() {
  await ensureDependenciesInstalled();
  const viteBin = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  if (!fs.existsSync(viteBin)) return;
  try {
    await execFileAsync(process.execPath, [viteBin, 'build'], {
      cwd: projectRoot,
      shell: false,
      windowsHide: true,
      timeout: 120000,
    });
  } catch {
    // Non-fatal: launcher cleanly falls back to dev mode if dist/ is not built
  }
}

export async function installDesktopApp({ skipBuild = false } = {}) {
  if (!skipBuild) {
    await buildFastProductionBundle();
  }
  if (process.platform === 'win32') {
    return installWindowsApp();
  }
  if (process.platform === 'darwin') {
    return installMacApp();
  }
  if (process.platform === 'linux') {
    return installLinuxApp();
  }
  throw new Error(`Desktop app shortcut installation is not supported on ${process.platform}.`);
}

function hasLocalEnvKey() {
  const envPath = path.join(projectRoot, '.env');
  if (!fs.existsSync(envPath)) return false;
  try {
    const content = fs.readFileSync(envPath, 'utf-8');
    const match = content.match(/^\s*GEMINI_API_KEY\s*=\s*(.+)\s*$/m);
    if (!match) return false;
    const val = match[1].trim().replace(/^["']|["']$/g, '');
    return Boolean(val && val !== 'MY_GEMINI_API_KEY');
  } catch {
    return false;
  }
}

async function promptForEnvKeyIfMissing() {
  if (
    process.argv.includes('--no-prompt') ||
    hasLocalEnvKey() ||
    !process.stdin.isTTY
  ) {
    return;
  }
  const readline = await import('node:readline/promises');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    console.log('');
    console.log('No GEMINI_API_KEY found in your local .env yet.');
    console.log('  1. Open https://aistudio.google.com/apikey');
    console.log('  2. Create or copy a Gemini API key (add a paid plan to unlock Nano Banana, Neon & Carbon)');
    console.log('');
    const raw = await rl.question(
      'Paste your Gemini API key now (or press Enter to skip for later): '
    );
    const cleaned = raw.trim().replace(/^["']|["']$/g, '');
    if (cleaned && cleaned !== 'MY_GEMINI_API_KEY') {
      const envPath = path.join(projectRoot, '.env');
      let existingLines = [];
      if (fs.existsSync(envPath)) {
        existingLines = fs
          .readFileSync(envPath, 'utf-8')
          .split(/\r?\n/)
          .filter((line) => !line.trim().startsWith('GEMINI_API_KEY='));
      }
      const nextContent = [
        ...existingLines.filter(
          (line, idx, arr) => !(idx === arr.length - 1 && line === '')
        ),
        `GEMINI_API_KEY="${cleaned}"`,
        '',
      ].join('\n');
      fs.writeFileSync(envPath, nextContent, { encoding: 'utf-8', mode: 0o600 });
      console.log('Saved GEMINI_API_KEY to local .env.');
    }
  } finally {
    rl.close();
  }
}

export async function stopStaleBackgroundServer() {
  const pidPath = path.join(os.tmpdir(), 'latrl-server.pid');
  if (fs.existsSync(pidPath)) {
    try {
      const pid = Number.parseInt(fs.readFileSync(pidPath, 'utf-8').trim(), 10);
      if (Number.isFinite(pid) && pid > 0 && pid !== process.pid) {
        process.kill(pid);
      }
      fs.unlinkSync(pidPath);
    } catch {
      // Process may already be stopped
    }
  }

  if (process.platform === 'win32') {
    try {
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          'Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $p = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq "node") { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }',
        ],
        { shell: false, windowsHide: true, timeout: 5000 }
      );
    } catch {
      // Non-fatal
    }
  }
}

// Run as CLI when invoked directly via `npm run install-app`
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  promptForEnvKeyIfMissing()
    .then(() => installDesktopApp())
    .then(async (result) => {
      await stopStaleBackgroundServer();
      console.log('');
      console.log(`✅ LATRL app icon installed to: ${result.locations.join(' and ')}`);
      console.log(`   ${result.hint}`);
      console.log('');
    })
    .catch((err) => {
      console.error('❌ Could not install LATRL desktop app:', err.message || err);
      process.exit(1);
    });
}
