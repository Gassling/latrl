import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const SAFE_BRANCH_RE = /^[A-Za-z0-9._/-]+$/;

function runGit(args) {
  return execFileSync('git', args, {
    cwd: rootDir,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

async function main() {
  console.log('');
  console.log('LATRL — Safe Updater');
  console.log('------------------------------------------------------------');

  if (!fs.existsSync(path.join(rootDir, '.git'))) {
    console.error('This folder was not installed with Git, so automatic updates are unavailable.');
    console.error('Clone the repository with "git clone" to enable one-click updates.');
    process.exit(1);
  }

  const dirtyTracked = runGit(['status', '--porcelain', '--untracked-files=no']);
  if (dirtyTracked.length > 0) {
    console.log('Backing up minor local file changes to git stash before updating...');
    runGit(['stash', 'push', '--quiet', '-m', 'latrl-pre-update-backup']);
  }

  const branch = runGit(['rev-parse', '--abbrev-ref', 'HEAD']);
  if (!branch || branch === 'HEAD' || branch.startsWith('-') || !SAFE_BRANCH_RE.test(branch)) {
    console.error('Repository is in a detached or unsupported branch state.');
    process.exit(1);
  }

  console.log(`Checking origin/${branch} for updates...`);
  runGit(['fetch', '--quiet', 'origin', branch]);

  const behindCount = Number.parseInt(
    runGit(['rev-list', '--count', `HEAD..origin/${branch}`]),
    10
  );

  if (!Number.isFinite(behindCount) || behindCount <= 0) {
    console.log('LATRL is already up to date. Your .env key and chats are untouched.');
    console.log('');
    return;
  }

  const beforeHead = runGit(['rev-parse', 'HEAD']);
  console.log(`Found ${behindCount} new ${behindCount === 1 ? 'update' : 'updates'}. Pulling safely...`);
  runGit(['pull', '--ff-only', 'origin', branch]);
  const afterHead = runGit(['rev-parse', 'HEAD']);

  const changedFiles = runGit(['diff', '--name-only', `${beforeHead}..${afterHead}`])
    .split(/\r?\n/)
    .filter(Boolean);

  const depsChanged = changedFiles.some(
    (file) => file === 'package.json' || file === 'package-lock.json' || file === 'bun.lock'
  );

  if (depsChanged) {
    console.log('Dependencies changed — running npm install...');
    const npmCliCandidates = [
      path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
      path.resolve(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    ];
    const npmCli = npmCliCandidates.find((p) => fs.existsSync(p));
    if (npmCli) {
      execFileSync(process.execPath, [npmCli, 'install'], {
        cwd: rootDir,
        stdio: 'inherit',
      });
    } else {
      execFileSync('npm', ['install'], {
        cwd: rootDir,
        stdio: 'inherit',
      });
    }
  }

  const distDir = path.join(rootDir, 'dist');
  const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
  if (fs.existsSync(viteBin)) {
    console.log('Rebuilding fast desktop app bundle...');
    try {
      execFileSync(process.execPath, [viteBin, 'build'], {
        cwd: rootDir,
        stdio: 'inherit',
      });
    } catch {
      fs.rmSync(distDir, { recursive: true, force: true });
    }
  }

  try {
    const { installDesktopApp, stopStaleBackgroundServer } = await import('./install-app.mjs');
    await installDesktopApp({ skipBuild: true });
    await stopStaleBackgroundServer();
  } catch {
    // Non-fatal on headless environments
  }

  console.log('');
  console.log('Update complete! Your .env API key and browser chats were preserved.');
  console.log('Open LATRL from your Start Menu / Desktop icon or run "npm run dev".');
  console.log('');
}

main().catch((err) => {
  console.error('Update failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
