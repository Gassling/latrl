import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export const PUBLIC_NPM_REGISTRY = 'https://registry.npmjs.org/';

export function resolveNpmInvocation() {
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

function buildPublicNpmContext() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'latrl-npm-'));
  const emptyUserConfig = path.join(tmpDir, 'user.npmrc');
  const emptyGlobalConfig = path.join(tmpDir, 'global.npmrc');
  fs.writeFileSync(emptyUserConfig, '', 'utf-8');
  fs.writeFileSync(emptyGlobalConfig, '', 'utf-8');

  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (/^npm_config_/i.test(key)) continue;
    env[key] = value;
  }

  env.NODE_OPTIONS = `--dns-result-order=ipv4first ${env.NODE_OPTIONS || ''}`.trim();
  env.npm_config_registry = PUBLIC_NPM_REGISTRY;
  env.npm_config_audit = 'false';
  env.npm_config_fund = 'false';
  env.npm_config_update_notifier = 'false';
  env.npm_config_fetch_timeout = '30000';
  env.npm_config_fetch_retries = '2';
  env.npm_config_fetch_retry_mintimeout = '2000';
  env.npm_config_fetch_retry_maxtimeout = '10000';

  const args = [
    'install',
    `--userconfig=${emptyUserConfig}`,
    `--globalconfig=${emptyGlobalConfig}`,
    `--registry=${PUBLIC_NPM_REGISTRY}`,
    '--no-audit',
    '--no-fund',
  ];

  const cleanup = () => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  };

  return { env, args, cleanup };
}

export async function runPublicNpmInstallAsync(cwd, options = {}) {
  const { cmd, prefixArgs } = resolveNpmInvocation();
  const { env, args, cleanup } = buildPublicNpmContext();
  try {
    await execFileAsync(cmd, [...prefixArgs, ...args], {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      timeout: options.timeout ?? 180000,
      maxBuffer: options.maxBuffer ?? 4 * 1024 * 1024,
    });
  } finally {
    cleanup();
  }
}

export function runPublicNpmInstallSync(cwd, options = {}) {
  const { cmd, prefixArgs } = resolveNpmInvocation();
  const { env, args, cleanup } = buildPublicNpmContext();
  try {
    execFileSync(cmd, [...prefixArgs, ...args], {
      cwd,
      env,
      shell: false,
      windowsHide: true,
      timeout: options.timeout ?? 180000,
      stdio: options.stdio ?? 'ignore',
    });
  } finally {
    cleanup();
  }
}
