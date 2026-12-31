import { AppWindow, CheckCircle2, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'settings';
}

export function PWAInstallButton({
  variant = 'sidebar',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="flex items-center gap-2 text-[12.5px] text-tm-text">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-tm-accent-text" />
          <span className="font-medium">Running in standalone app window</span>
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    if (variant === 'settings') {
      return (
        <button
          type="button"
          onClick={install}
          className="inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-tm-accent px-3.5 text-[12.5px] font-medium text-tm-accent-fg transition-colors hover:bg-tm-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
        >
          <AppWindow className="h-3.5 w-3.5" />
          <span>Install as desktop app</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={install}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-[13px] text-tm-accent-text transition-colors hover:bg-tm-accent-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent"
      >
        <span className="font-medium whitespace-nowrap">Install app</span>
        <AppWindow className="h-3.5 w-3.5 shrink-0" />
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'settings'
              ? 'inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-tm-border bg-tm-surface px-3 text-[12.5px] font-medium text-tm-text transition-colors hover:border-tm-border-strong hover:bg-tm-hover whitespace-nowrap'
              : 'flex h-9 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-[13px] text-tm-text-muted transition-colors hover:bg-tm-hover hover:text-tm-text'
          }
        >
          <span className="font-medium whitespace-nowrap">
            Add to Home Screen
          </span>
          <AppWindow className="h-3.5 w-3.5 shrink-0 text-tm-text-subtle" />
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div className="tm-shadow-popover w-full max-w-sm rounded-2xl border border-tm-border bg-tm-elevated p-5 text-tm-text">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-[15px] font-semibold">
                  Install on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-tm-text-subtle hover:bg-tm-hover hover:text-tm-text"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-3 space-y-1.5 text-[13px] leading-relaxed text-tm-text-subtle">
                <li>
                  1. Tap the <strong className="text-tm-text">Share</strong>{' '}
                  button in Safari.
                </li>
                <li>
                  2. Scroll down and tap{' '}
                  <strong className="text-tm-text">Add to Home Screen</strong>.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 h-9 w-full rounded-xl bg-tm-accent text-[13px] font-medium text-tm-accent-fg transition-colors hover:bg-tm-accent-hover"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
