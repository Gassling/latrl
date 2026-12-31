import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import { useState } from 'react';

interface SetupGuideProps {
  mode?: 'setup' | 'billing';
  isChecking: boolean;
  onRecheck: () => void;
  onDismiss: () => void;
  dismissLabel?: string;
}

function CopyableCommand({
  command,
  label,
}: {
  command: string;
  label: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = command;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  return (
    <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-tm-border bg-tm-surface px-3 py-2">
      <div className="flex min-w-0 items-center gap-2 font-mono text-[12.5px] text-tm-text">
        <Terminal className="h-3.5 w-3.5 shrink-0 text-tm-text-subtle" />
        <code className="truncate">{command}</code>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-tm-border bg-tm-elevated px-2 text-[12px] font-medium text-tm-text-muted transition-colors hover:border-tm-border-strong hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap"
        aria-label={`Copy ${label}`}
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-tm-accent-text" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" />
            <span>Copy</span>
          </>
        )}
      </button>
    </div>
  );
}

export function SetupGuide({
  mode = 'setup',
  isChecking,
  onRecheck,
  onDismiss,
  dismissLabel = 'Explore interface anyway',
}: SetupGuideProps) {
  const isBilling = mode === 'billing';

  return (
    <div className="tm-surface-glow flex min-h-screen w-full items-center justify-center overflow-y-auto bg-tm-bg px-4 py-10 text-tm-text tm-scroll">
      <div className="w-full max-w-[620px]">
        <div className="font-display text-[12.5px] font-semibold tracking-[0.12em] text-tm-accent-text">
          LATRL
        </div>

        <h1 className="mt-2 font-display text-[clamp(1.6rem,2.8vw,2rem)] font-semibold leading-[1.18] tracking-[-0.03em] text-tm-text [text-wrap:balance]">
          {isBilling
            ? 'Add a paid plan for Nano Banana, Neon & Carbon'
            : 'One quick step before you start'}
        </h1>

        <p className="mt-2.5 text-[14.5px] leading-relaxed text-tm-text-subtle">
          {isBilling
            ? 'Photorealistic image generation (Nano Banana) and deeper reasoning models (Neon & Carbon) require a paid Gemini API plan on the key in your local .env file. Helium, Flash Lite, Build mode, and vector illustrations stay free.'
            : 'LATRL needs a Gemini API key saved in your local project folder to answer messages. Your key stays private on your computer and is never entered into the browser.'}
        </p>

        <ol className="mt-6 space-y-3">
          {/* Step 1 */}
          <li className="tm-shadow-card rounded-2xl border border-tm-border bg-tm-elevated p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tm-accent-soft font-display text-[12px] font-semibold text-tm-accent-text">
                1
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[14.5px] font-semibold text-tm-text">
                  {isBilling
                    ? 'Upgrade your API key to a paid plan in Google AI Studio'
                    : 'Get a free Gemini API key'}
                </h2>
                <p className="mt-1 text-[13.5px] leading-relaxed text-tm-text-subtle">
                  {isBilling ? (
                    <>
                      Open Google AI Studio API Keys, find the project tied to
                      your key, and click{' '}
                      <span className="font-medium text-tm-text">
                        Set up billing
                      </span>{' '}
                      (or create a new key under a billing-enabled project).
                      Enabling billing on your existing key&apos;s project works
                      immediately without changing{' '}
                      <code className="rounded bg-tm-inline-code-bg px-1 py-0.5 font-mono text-[12px] text-tm-inline-code-text">
                        .env
                      </code>
                      .
                    </>
                  ) : (
                    <>
                      Sign in with your Google account at Google AI Studio,
                      click{' '}
                      <span className="font-medium text-tm-text">
                        Create API key
                      </span>
                      , and copy the key (starts with{' '}
                      <code className="rounded bg-tm-inline-code-bg px-1 py-0.5 font-mono text-[12px] text-tm-inline-code-text">
                        AIza…
                      </code>
                      ).
                    </>
                  )}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-tm-accent px-3.5 text-[13px] font-medium text-tm-accent-fg transition-colors hover:bg-tm-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
                  >
                    <span>Open Google AI Studio</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <span className="text-[12px] text-tm-text-subtle">
                    API billing is pay-as-you-go · Separate from Google One
                  </span>
                </div>
              </div>
            </div>
          </li>

          {/* Step 2 */}
          <li className="tm-shadow-card rounded-2xl border border-tm-border bg-tm-elevated p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tm-accent-soft font-display text-[12px] font-semibold text-tm-accent-text">
                2
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[14.5px] font-semibold text-tm-text">
                  {isBilling
                    ? 'If you created a new key, save it to your local .env'
                    : 'Save it with the guided setup command'}
                </h2>
                <p className="mt-1 text-[13.5px] leading-relaxed text-tm-text-subtle">
                  {isBilling
                    ? 'Because your local desktop app reads GEMINI_API_KEY from your own computer (not AI Studio preview), run this in your latrl folder to update your private .env file:'
                    : 'In the terminal window where you opened LATRL, run this command and paste your key when prompted. It creates the private .env file automatically.'}
                </p>
                <CopyableCommand
                  command="npm run setup"
                  label="setup command"
                />
                <p className="mt-2 text-[12px] leading-relaxed text-tm-text-subtle">
                  Or manually edit{' '}
                  <code className="rounded bg-tm-inline-code-bg px-1 py-0.5 font-mono text-[11.5px] text-tm-inline-code-text">
                    GEMINI_API_KEY=&quot;your-key&quot;
                  </code>{' '}
                  inside{' '}
                  <code className="rounded bg-tm-inline-code-bg px-1 py-0.5 font-mono text-[11.5px] text-tm-inline-code-text">
                    .env
                  </code>{' '}
                  in the project root.
                </p>
              </div>
            </div>
          </li>

          {/* Step 3 */}
          <li className="tm-shadow-card rounded-2xl border border-tm-border bg-tm-elevated p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tm-accent-soft font-display text-[12px] font-semibold text-tm-accent-text">
                3
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-[14.5px] font-semibold text-tm-text">
                  {isBilling
                    ? 'Restart LATRL if you changed .env'
                    : 'Restart the app and continue'}
                </h2>
                <p className="mt-1 text-[13.5px] leading-relaxed text-tm-text-subtle">
                  {isBilling
                    ? 'If you enabled billing on your existing key, return to your chat and try generating an image right away. If you saved a new key to .env, restart LATRL so the local server loads it.'
                    : 'Restart the server so it loads your new .env file, then click Check connection below.'}
                </p>
                {!isBilling && (
                  <CopyableCommand
                    command="npm run dev"
                    label="start command"
                  />
                )}
              </div>
            </div>
          </li>
        </ol>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={isBilling ? onDismiss : onRecheck}
            disabled={!isBilling && isChecking}
            className="inline-flex h-9.5 items-center gap-2 rounded-xl bg-tm-accent px-4 text-[13.5px] font-medium text-tm-accent-fg transition-colors hover:bg-tm-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
          >
            {!isBilling && (
              <RefreshCw
                className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`}
              />
            )}
            <span>
              {isBilling
                ? 'Back to workspace'
                : isChecking
                  ? 'Checking…'
                  : 'Check connection'}
            </span>
          </button>

          {!isBilling && (
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-tm-text-subtle transition-colors hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
            >
              <span>{dismissLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
