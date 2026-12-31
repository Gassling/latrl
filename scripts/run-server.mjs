import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const logPath = path.join(os.tmpdir(), 'latrl-server.log');
const exitPath = path.join(os.tmpdir(), 'latrl-server.exit');
const pidPath = path.join(os.tmpdir(), 'latrl-server.pid');

function getNewestMtimeMs(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let newest = stat.mtimeMs;
  for (const entry of fs.readdirSync(targetPath, { withFileTypes: true })) {
    const childPath = path.join(targetPath, entry.name);
    const childMtime = getNewestMtimeMs(childPath);
    if (childMtime > newest) newest = childMtime;
  }
  return newest;
}

function hasFreshProdBuild() {
  const distIndex = path.join(projectRoot, 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) return false;
  const distMtime = fs.statSync(distIndex).mtimeMs;
  const sourcePaths = [
    path.join(projectRoot, 'index.html'),
    path.join(projectRoot, 'package.json'),
    path.join(projectRoot, 'vite.config.ts'),
    path.join(projectRoot, 'public'),
    path.join(projectRoot, 'src'),
  ];
  for (const srcPath of sourcePaths) {
    if (getNewestMtimeMs(srcPath) > distMtime) {
      return false;
    }
  }
  return true;
}

try {
  if (fs.existsSync(exitPath)) fs.unlinkSync(exitPath);
} catch {
  // Ignore stale sentinel cleanup errors
}

fs.writeFileSync(logPath, '', 'utf-8');
const logFd = fs.openSync(logPath, 'a');

const tsxCli = path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const serverEntry = path.join(projectRoot, 'server.ts');

if (!fs.existsSync(tsxCli)) {
  fs.writeFileSync(
    logPath,
    'Missing node_modules/tsx. Please run "npm install" inside the latrl folder.\n',
    'utf-8'
  );
  fs.writeFileSync(exitPath, '1', 'utf-8');
  fs.closeSync(logFd);
  process.exit(1);
}

const useFastProd = hasFreshProdBuild();
const env = {
  ...process.env,
  PORT: process.env.PORT || '3000',
  LATRL_NO_OPEN: '1',
  ...(useFastProd ? { NODE_ENV: 'production' } : {}),
};

const child = spawn(process.execPath, [tsxCli, serverEntry], {
  cwd: projectRoot,
  env,
  shell: false,
  windowsHide: true,
  stdio: ['ignore', logFd, logFd],
});

if (child.pid) {
  try {
    fs.writeFileSync(pidPath, String(child.pid), 'utf-8');
  } catch {
    // Ignore
  }
}

child.on('error', (err) => {
  try {
    fs.appendFileSync(logPath, `\nFailed to spawn server: ${err.message}\n`);
    fs.writeFileSync(exitPath, '1', 'utf-8');
    if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
  } catch {
    // Ignore
  }
  fs.closeSync(logFd);
  process.exit(1);
});

child.on('exit', (code) => {
  try {
    fs.writeFileSync(exitPath, String(code ?? 1), 'utf-8');
    if (fs.existsSync(pidPath)) fs.unlinkSync(pidPath);
  } catch {
    // Ignore
  }
  fs.closeSync(logFd);
  process.exit(code ?? 0);
});
