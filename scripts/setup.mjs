import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '..', '.env');

async function main() {
  const rl = readline.createInterface({ input, output });

  try {
    console.log('');
    console.log('LATRL — Guided Setup');
    console.log('------------------------------------------------------------');
    console.log('This helper creates your local .env file so you do not have');
    console.log('to edit hidden files manually.');
    console.log('');
    console.log('Where to get a free Gemini API key:');
    console.log('  1. Open https://aistudio.google.com/apikey');
    console.log('  2. Sign in with your Google account');
    console.log('  3. Click "Create API key" and copy the key (starts with AIza...)');
    console.log('');
    console.log('Tip: Free keys work right away with Helium, Flash Lite, and');
    console.log('Build mode. Paid models (Nano Banana, Neon, Carbon) require');
    console.log('billing enabled on that project in Google AI Studio.');
    console.log('------------------------------------------------------------');
    console.log('');

    const rawAnswer = await rl.question('Paste your Gemini API key and press Enter: ');
    const cleanedKey = rawAnswer.trim().replace(/^["']|["']$/g, '');

    if (!cleanedKey || cleanedKey === 'MY_GEMINI_API_KEY') {
      console.log('');
      console.log('No API key entered. Setup cancelled without changing .env.');
      process.exitCode = 1;
      return;
    }

    let existingLines = [];
    if (fs.existsSync(envPath)) {
      existingLines = fs
        .readFileSync(envPath, 'utf-8')
        .split(/\r?\n/)
        .filter((line) => !line.trim().startsWith('GEMINI_API_KEY='));
    }

    const nextContent = [
      ...existingLines.filter((line, idx, arr) => !(idx === arr.length - 1 && line === '')),
      `GEMINI_API_KEY="${cleanedKey}"`,
      '',
    ].join('\n');

    fs.writeFileSync(envPath, nextContent, { encoding: 'utf-8', mode: 0o600 });

    console.log('');
    console.log('Saved GEMINI_API_KEY to .env (kept private and ignored by Git).');

    const isLocalDesktop =
      !process.env.CI &&
      !process.env.APP_URL &&
      (process.platform === 'win32' ||
        process.platform === 'darwin' ||
        (process.platform === 'linux' && Boolean(process.env.DISPLAY)));

    if (isLocalDesktop) {
      const addShortcut = await rl.question(
        '\nAdd LATRL with its custom icon to your Start Menu / Applications & Desktop? (Y/n): '
      );
      if (!addShortcut.trim() || addShortcut.trim().toLowerCase().startsWith('y')) {
        try {
          const { installDesktopApp } = await import('./install-app.mjs');
          const installed = await installDesktopApp();
          console.log(`Added LATRL to: ${installed.locations.join(' and ')}`);
          console.log(installed.hint);
        } catch (installErr) {
          console.log(
            'Could not create desktop shortcut automatically (you can run "npm run install-app" anytime).'
          );
          if (installErr instanceof Error) {
            console.log(`Details: ${installErr.message}`);
          }
        }
      }
    }

    console.log('');
    console.log('Next step:');
    console.log('  Open LATRL from your Start Menu / Desktop icon, or run:  npm run dev');
    console.log('');
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error('Setup failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
