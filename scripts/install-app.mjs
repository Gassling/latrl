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

function isWritableDir(dirPath) {
  try {
    fs.accessSync(dirPath, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

async function detectMacBuildTarget() {
  let arch = process.arch === 'arm64' ? 'arm64' : 'x86_64';
  try {
    const { stdout } = await execFileAsync('sysctl', ['-n', 'hw.optional.arm64'], {
      shell: false,
      timeout: 3000,
    });
    if (stdout.trim() === '1') {
      arch = 'arm64';
    }
  } catch {
    // Keep process.arch fallback
  }

  let minMacOs = '11.0';
  if (arch === 'x86_64') {
    try {
      const { stdout } = await execFileAsync('sw_vers', ['-productVersion'], {
        shell: false,
        timeout: 3000,
      });
      const parts = stdout.trim().split('.').map((n) => Number.parseInt(n, 10));
      if (parts[0] === 10 && Number.isFinite(parts[1]) && parts[1] <= 15) {
        minMacOs = '10.15';
      }
    } catch {
      // Keep 11.0 default
    }
  }

  return { arch, minMacOs, targetTriple: `${arch}-apple-macos${minMacOs}` };
}

async function hasXcodeCommandLineTools() {
  try {
    const { stdout } = await execFileAsync('xcode-select', ['-p'], {
      shell: false,
      timeout: 3000,
    });
    return Boolean(stdout.trim() && fs.existsSync(stdout.trim()));
  } catch {
    return false;
  }
}

async function resolveMacSdkPath() {
  try {
    const { stdout } = await execFileAsync('xcrun', ['--show-sdk-path'], {
      shell: false,
      timeout: 5000,
    });
    const sdk = stdout.trim();
    return sdk && fs.existsSync(sdk) ? sdk : null;
  } catch {
    return null;
  }
}

function escapeAppleScriptString(str) {
  return str.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
}

async function buildMacIconSet(pngSrc, resourcesDir) {
  if (!fs.existsSync(pngSrc)) return 'AppIcon.png';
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
      [1024, 'icon_512x512@2x.png'],
    ];
    for (const [sz, name] of iconSizes) {
      await execFileAsync(
        'sips',
        ['-z', String(sz), String(sz), pngSrc, '--out', path.join(iconsetDir, name)],
        { shell: false, timeout: 10000 }
      );
    }
    const icnsPath = path.join(resourcesDir, 'AppIcon.icns');
    await execFileAsync(
      'iconutil',
      ['-c', 'icns', iconsetDir, '-o', icnsPath],
      { shell: false, timeout: 10000 }
    );
    fs.rmSync(iconsetDir, { recursive: true, force: true });
    return 'AppIcon';
  } catch {
    return 'AppIcon.png';
  }
}

async function installMacApp() {
  const systemAppsDir = '/Applications';
  const userAppsDir = path.join(os.homedir(), 'Applications');
  const useSystemApps = fs.existsSync(systemAppsDir) && isWritableDir(systemAppsDir);
  const appsDir = useSystemApps ? systemAppsDir : userAppsDir;
  const displayAppsDir = useSystemApps ? '/Applications' : '~/Applications';

  const bundleDir = path.join(appsDir, 'LATRL.app');
  const contentsDir = path.join(bundleDir, 'Contents');
  const macosDir = path.join(contentsDir, 'MacOS');
  const resourcesDir = path.join(contentsDir, 'Resources');

  // Remove stale duplicate bundle in ~/Applications when installing to /Applications
  if (useSystemApps) {
    const legacyUserBundle = path.join(userAppsDir, 'LATRL.app');
    if (fs.existsSync(legacyUserBundle)) {
      try {
        fs.rmSync(legacyUserBundle, { recursive: true, force: true });
      } catch {
        // Non-fatal
      }
    }
  }

  // Recreate bundle cleanly so stale _CodeSignature or outdated resources never linger
  try {
    if (fs.existsSync(bundleDir)) {
      fs.rmSync(bundleDir, { recursive: true, force: true });
    }
  } catch {
    // Non-fatal: overwrite files in place if removal is blocked
  }

  const launcherScriptPath = path.join(projectRoot, 'scripts', 'desktop-launcher.mjs');
  const nodePath = process.execPath;
  const nodeBinDir = path.dirname(nodePath);
  const binPath = path.join(macosDir, 'LATRL');
  const nativeMarkerPath = path.join(resourcesDir, 'native-app');

  // Detect native CPU arch & explicit minimum macOS deployment target.
  // Passing -target prevents swiftc from stamping LC_BUILD_VERSION minos with a
  // newer Command Line Tools SDK version than the user's running macOS (which
  // triggers Launch Services error -10825 / kLSIncompatibleSystemVersionErr).
  const { minMacOs, targetTriple } = await detectMacBuildTarget();

  // Tier 1: Compile a native macOS Cocoa + WKWebView binary (runs as its own
  // standalone macOS app with LATRL Dock icon & menu bar, without Chrome).
  // Check xcode-select first so we never trigger a GUI prompt on Macs without CLT.
  const swiftSrcPath = path.join(projectRoot, 'scripts', 'macos', 'LatrlApp.swift');
  let builtNativeApp = false;
  let builtOsaApp = false;
  let bundleExecutable = 'LATRL';

  if (fs.existsSync(swiftSrcPath) && (await hasXcodeCommandLineTools())) {
    const tmpBinPath = path.join(os.tmpdir(), `latrl-bin-${Date.now()}`);
    try {
      const sdkPath = await resolveMacSdkPath();
      const swiftArgs = [
        '-O',
        '-swift-version',
        '5',
        '-target',
        targetTriple,
        ...(sdkPath ? ['-sdk', sdkPath] : []),
        '-framework',
        'Cocoa',
        '-framework',
        'WebKit',
        swiftSrcPath,
        '-o',
        tmpBinPath,
      ];
      await execFileAsync('swiftc', swiftArgs, {
        shell: false,
        timeout: 60000,
        env: {
          ...process.env,
          MACOSX_DEPLOYMENT_TARGET: minMacOs,
        },
      });
      if (fs.existsSync(tmpBinPath)) {
        fs.mkdirSync(macosDir, { recursive: true });
        fs.mkdirSync(resourcesDir, { recursive: true });
        fs.copyFileSync(tmpBinPath, binPath);
        fs.chmodSync(binPath, 0o755);
        fs.rmSync(tmpBinPath, { force: true });
        fs.writeFileSync(nativeMarkerPath, '1\n', 'utf-8');
        builtNativeApp = true;
      }
    } catch {
      try {
        if (fs.existsSync(tmpBinPath)) fs.rmSync(tmpBinPath, { force: true });
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  // Tier 2: Universal AppleScript Mach-O app via built-in /usr/bin/osacompile.
  // Works on every Apple Silicon and Intel Mac even without Xcode CLT, produces
  // a real Universal Mach-O applet that Launch Services always accepts, and
  // launches LATRL in an isolated standalone browser app window.
  if (!builtNativeApp) {
    try {
      const shellCmd = `export PATH="${nodeBinDir}:/opt/homebrew/bin:/usr/local/bin:$PATH"; export LATRL_FROM_APP_BUNDLE=1; "${nodePath}" "${launcherScriptPath}" >/dev/null 2>&1 &`;
      const appleScript = `do shell script "${escapeAppleScriptString(shellCmd)}"\n`;
      const tmpScriptPath = path.join(os.tmpdir(), `latrl-launcher-${Date.now()}.applescript`);
      fs.writeFileSync(tmpScriptPath, appleScript, 'utf-8');
      try {
        fs.mkdirSync(appsDir, { recursive: true });
        await execFileAsync('osacompile', ['-o', bundleDir, tmpScriptPath], {
          shell: false,
          timeout: 15000,
        });
        builtOsaApp = fs.existsSync(path.join(macosDir, 'applet'));
        if (builtOsaApp) {
          bundleExecutable = 'applet';
        }
      } finally {
        try {
          fs.rmSync(tmpScriptPath, { force: true });
        } catch {
          // Ignore
        }
      }
    } catch {
      builtOsaApp = false;
    }
  }

  fs.mkdirSync(macosDir, { recursive: true });
  fs.mkdirSync(resourcesDir, { recursive: true });

  // Write runtime config used by the native macOS WKWebView app
  const launcherConfig = {
    nodePath,
    projectRoot,
    port: Number(process.env.PORT) || 3000,
  };
  fs.writeFileSync(
    path.join(resourcesDir, 'launcher-config.json'),
    JSON.stringify(launcherConfig, null, 2) + '\n',
    'utf-8'
  );

  // Tier 3: Plain shell launcher fallback if neither swiftc nor osacompile succeeded.
  if (!builtNativeApp && !builtOsaApp) {
    try {
      if (fs.existsSync(nativeMarkerPath)) fs.unlinkSync(nativeMarkerPath);
    } catch {
      // Ignore
    }
    const binScript = [
      '#!/bin/bash',
      `export PATH="${nodeBinDir}:/opt/homebrew/bin:/usr/local/bin:$PATH"`,
      'export LATRL_FROM_APP_BUNDLE=1',
      `"${nodePath}" "${launcherScriptPath}" >/dev/null 2>&1 &`,
      '',
    ].join('\n');
    fs.writeFileSync(binPath, binScript, { mode: 0o755 });
  }

  // Build native multi-resolution .icns using built-in macOS sips + iconutil
  const pngSrc = path.join(projectRoot, 'public', 'pwa-512x512.png');
  const iconFileName = await buildMacIconSet(pngSrc, resourcesDir);
  if (builtOsaApp && iconFileName === 'AppIcon') {
    try {
      fs.copyFileSync(
        path.join(resourcesDir, 'AppIcon.icns'),
        path.join(resourcesDir, 'applet.icns')
      );
    } catch {
      // Non-fatal
    }
  }

  // Note: Never set LSUIElement=true, as it hides the app from Launchpad / App Drawer and Dock.
  const plistMinOs = builtNativeApp ? minMacOs : '10.15';
  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleExecutable</key>
  <string>${bundleExecutable}</string>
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
  <key>CFBundleSignature</key>
  <string>????</string>
  <key>CFBundleVersion</key>
  <string>0.1.0</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>LSApplicationCategoryType</key>
  <string>public.app-category.productivity</string>
  <key>LSMinimumSystemVersion</key>
  <string>${plistMinOs}</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
`;
  const plistPath = path.join(contentsDir, 'Info.plist');
  fs.writeFileSync(plistPath, infoPlist, 'utf-8');

  // Clear any quarantine extended attributes before signing & registering
  try {
    await execFileAsync('xattr', ['-cr', bundleDir], {
      shell: false,
      timeout: 5000,
    });
  } catch {
    // Non-fatal
  }

  // Ad-hoc sign real Mach-O bundles so macOS Gatekeeper & Launchpad trust them cleanly
  if (builtNativeApp || builtOsaApp) {
    try {
      await execFileAsync('codesign', ['--force', '--deep', '--sign', '-', bundleDir], {
        shell: false,
        timeout: 15000,
      });
    } catch {
      // Non-fatal if codesign is unavailable
    }
  }

  // Touch bundle & register immediately with macOS LaunchServices so Launchpad,
  // Applications, and Spotlight pick up LATRL and its icon right away.
  try {
    const now = new Date();
    fs.utimesSync(plistPath, now, now);
    fs.utimesSync(bundleDir, now, now);
  } catch {
    // Non-fatal
  }

  const lsregisterPath =
    '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
  if (fs.existsSync(lsregisterPath)) {
    try {
      await execFileAsync(lsregisterPath, ['-f', bundleDir], {
        shell: false,
        timeout: 10000,
      });
    } catch {
      // Non-fatal
    }
  }

  return {
    platform: 'darwin',
    locations: [`${displayAppsDir}/LATRL.app`],
    hint: `Open LATRL anytime from Applications, Launchpad, or Spotlight (⌘Space → LATRL), and drag ${displayAppsDir}/LATRL.app into your Dock to keep it handy.`,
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

async function ensureDependenciesInstalled() {
  const viteBin = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
  const tsxBin = path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  if (fs.existsSync(viteBin) && fs.existsSync(tsxBin)) return;
  const { runPublicNpmInstallAsync } = await import('./npm-public.mjs');
  await runPublicNpmInstallAsync(projectRoot, { timeout: 180000 });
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
