import {
  AlertCircle,
  ArrowDownToLine,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ApplyUpdateResult,
  DesktopShortcutInstallResult,
  DesktopShortcutStatus,
  getDesktopShortcutStatus,
  installDesktopShortcut,
  UpdateStatus,
} from '../services/api';
import {
  EFFORT_DETAILS,
  getModelDefinition,
  TEXT_MODELS,
  TextModelId,
  ThinkingEffort,
} from '../types/models';
import { ThemeId, THEMES } from '../types/theme';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  serverConfigured: boolean;
  isCheckingServer: boolean;
  onRecheckServer: () => void;
  onOpenSetupGuide: () => void;
  selectedModel: TextModelId;
  onChangeModel: (model: TextModelId) => void;
  thinkingEffort: ThinkingEffort;
  onChangeThinkingEffort: (effort: ThinkingEffort) => void;
  themeId: ThemeId;
  onChangeTheme: (themeId: ThemeId) => void;
  chatCount: number;
  messageCount: number;
  mediaCount: number;
  onExportBackup: () => void;
  onClearAllChats: () => void;
  updateStatus: UpdateStatus | null;
  isCheckingUpdate: boolean;
  isApplyingUpdate: boolean;
  updateResult: ApplyUpdateResult | null;
  updateError: string | null;
  onCheckForUpdates: () => void;
  onApplyUpdate: () => void;
}

export function SettingsModal({
  open,
  onClose,
  serverConfigured,
  isCheckingServer,
  onRecheckServer,
  onOpenSetupGuide,
  selectedModel,
  onChangeModel,
  thinkingEffort,
  onChangeThinkingEffort,
  themeId,
  onChangeTheme,
  chatCount,
  messageCount,
  mediaCount,
  onExportBackup,
  onClearAllChats,
  updateStatus,
  isCheckingUpdate,
  isApplyingUpdate,
  updateResult,
  updateError,
  onCheckForUpdates,
  onApplyUpdate,
}: SettingsModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [justExported, setJustExported] = useState(false);
  const [desktopStatus, setDesktopStatus] =
    useState<DesktopShortcutStatus | null>(null);
  const [isInstallingShortcut, setIsInstallingShortcut] = useState(false);
  const [shortcutResult, setShortcutResult] =
    useState<DesktopShortcutInstallResult | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }
    let cancelled = false;
    getDesktopShortcutStatus().then((status) => {
      if (!cancelled) setDesktopStatus(status);
    });
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const handleInstallNativeShortcut = async () => {
    if (isInstallingShortcut) return;
    setIsInstallingShortcut(true);
    setShortcutError(null);
    try {
      const result = await installDesktopShortcut();
      setShortcutResult(result);
    } catch (err) {
      setShortcutError(
        err instanceof Error
          ? err.message
          : 'Could not install the desktop app shortcut.'
      );
    } finally {
      setIsInstallingShortcut(false);
    }
  };

  if (!open) return null;

  const activeModelDef = getModelDefinition(selectedModel);

  const handleExport = () => {
    onExportBackup();
    setJustExported(true);
    window.setTimeout(() => setJustExported(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
    >
      <div className="animate-popover-in tm-shadow-popover flex max-h-[86vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-tm-border bg-tm-elevated text-tm-text">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-tm-border px-5 py-3.5">
          <div className="flex items-baseline gap-2">
            <h2 className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-tm-text">
              Settings
            </h2>
            <span className="font-mono text-[11.5px] text-tm-text-subtle tabular-nums">
              v{updateStatus?.currentVersion ?? '0.1.0-alpha'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Sections */}
        <div className="flex-1 divide-y divide-tm-border overflow-y-auto tm-scroll">
          {/* 1. Gemini API Connection */}
          <section className="px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-[13.5px] font-semibold text-tm-text">
                  Gemini connection
                </h3>
                <p className="mt-0.5 text-[12.5px] text-tm-text-subtle">
                  Configured on the local server via{' '}
                  <code className="rounded bg-tm-inline-code-bg px-1 py-0.5 font-mono text-[11.5px] text-tm-inline-code-text">
                    .env
                  </code>{' '}
                  — never stored in the browser.
                </p>
              </div>
              <button
                type="button"
                onClick={onRecheckServer}
                disabled={isCheckingServer}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-tm-border bg-tm-surface px-2.5 text-[12px] font-medium text-tm-text-muted transition-colors hover:border-tm-border-strong hover:text-tm-text disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isCheckingServer ? 'animate-spin' : ''}`}
                />
                <span>Recheck</span>
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tm-border bg-tm-surface px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-[13px]">
                {serverConfigured ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-tm-accent-text" />
                    <span className="font-medium text-tm-text">
                      API key connected
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="h-4 w-4 shrink-0 text-tm-danger" />
                    <span className="font-medium text-tm-danger">
                      No API key detected on server
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-3 text-[12px]">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSetupGuide();
                  }}
                  className="inline-flex items-center gap-1 font-medium text-tm-accent-text transition-colors hover:underline whitespace-nowrap"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  <span>Setup guide</span>
                </button>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-tm-text-muted transition-colors hover:text-tm-text whitespace-nowrap"
                >
                  <span>AI Studio keys</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </section>

          {/* 2. App Updates */}
          <section className="px-5 py-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-[13.5px] font-semibold text-tm-text">
                  App updates
                </h3>
                <p className="mt-0.5 text-[12.5px] text-tm-text-subtle">
                  Checks GitHub automatically on launch, or check manually anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={onCheckForUpdates}
                disabled={isCheckingUpdate || isApplyingUpdate}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-tm-border bg-tm-surface px-2.5 text-[12px] font-medium text-tm-text-muted transition-colors hover:border-tm-border-strong hover:text-tm-text disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`}
                />
                <span>
                  {isCheckingUpdate ? 'Checking…' : 'Check for updates'}
                </span>
              </button>
            </div>

            {/* Installed vs. Latest Version Readout */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-tm-border bg-tm-surface px-3 py-2">
                <div className="text-[11px] font-medium text-tm-text-subtle">
                  Installed version
                </div>
                <div className="mt-0.5 flex items-baseline gap-1.5 font-mono text-[13px] font-semibold text-tm-text tabular-nums">
                  <span>v{updateStatus?.currentVersion ?? '0.1.0-alpha'}</span>
                  {updateStatus?.currentCommit && (
                    <span className="text-[11px] font-normal text-tm-text-subtle">
                      ({updateStatus.currentCommit})
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-tm-border bg-tm-surface px-3 py-2">
                <div className="text-[11px] font-medium text-tm-text-subtle">
                  Latest version
                </div>
                <div className="mt-0.5 flex items-baseline gap-1.5 font-mono text-[13px] font-semibold tabular-nums">
                  {isCheckingUpdate ? (
                    <span className="font-sans text-[12.5px] font-normal text-tm-text-subtle">
                      Checking…
                    </span>
                  ) : updateStatus?.latestVersion ? (
                    <>
                      <span
                        className={
                          updateStatus.hasUpdate
                            ? 'text-tm-accent-text'
                            : 'text-tm-text'
                        }
                      >
                        v{updateStatus.latestVersion}
                      </span>
                      {updateStatus.latestCommit && (
                        <span className="text-[11px] font-normal text-tm-text-subtle">
                          ({updateStatus.latestCommit})
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="font-sans text-[12.5px] font-normal text-tm-text-subtle">
                      {updateStatus?.reason === 'offline-or-fetch-failed'
                        ? 'Offline'
                        : 'Unavailable'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-2.5 rounded-xl border border-tm-border bg-tm-surface px-3.5 py-2.5 text-[12.5px]">
              {isCheckingUpdate ? (
                <div className="flex items-center gap-2 text-tm-text-muted">
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-tm-accent-text" />
                  <span>Checking for new versions…</span>
                </div>
              ) : updateResult ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-tm-accent-text" />
                    <div>
                      <div className="font-medium text-tm-text">
                        Updated to v{updateResult.version}
                      </div>
                      <p className="mt-0.5 text-[12px] text-tm-text-subtle">
                        {updateResult.needsServerRestart
                          ? 'Your chats and .env API key were preserved. Restart "npm run dev" to finish loading server updates.'
                          : 'Your chats and .env API key were preserved. Reloading workspace…'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="inline-flex h-7.5 shrink-0 items-center rounded-lg bg-tm-accent px-2.5 text-[12px] font-medium text-tm-accent-fg transition-colors hover:bg-tm-accent-hover whitespace-nowrap"
                  >
                    Reload now
                  </button>
                </div>
              ) : updateStatus?.hasUpdate ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-tm-text">
                        Update ready:{' '}
                        <span className="font-mono text-[12px] text-tm-accent-text tabular-nums">
                          v{updateStatus.currentVersion}
                          {updateStatus.latestVersion ===
                            updateStatus.currentVersion &&
                          updateStatus.currentCommit
                            ? ` (${updateStatus.currentCommit})`
                            : ''}{' '}
                          → v
                          {updateStatus.latestVersion ??
                            updateStatus.currentVersion}
                          {updateStatus.latestVersion ===
                            updateStatus.currentVersion &&
                          updateStatus.latestCommit
                            ? ` (${updateStatus.latestCommit})`
                            : ''}
                        </span>
                      </div>
                      {updateStatus.latestSummary && (
                        <p className="mt-0.5 truncate text-[12px] text-tm-text-muted">
                          {updateStatus.latestSummary}
                        </p>
                      )}
                      <p className="mt-0.5 text-[11.5px] text-tm-text-subtle">
                        {updateStatus.commitsBehind}{' '}
                        {updateStatus.commitsBehind === 1
                          ? 'commit'
                          : 'commits'}{' '}
                        ahead · Preserves your chats and{' '}
                        <code className="rounded bg-tm-inline-code-bg px-1 py-0.5 font-mono text-[11px] text-tm-inline-code-text">
                          .env
                        </code>{' '}
                        API key.
                      </p>
                    </div>

                    {updateStatus.canApply && (
                      <button
                        type="button"
                        onClick={onApplyUpdate}
                        disabled={isApplyingUpdate}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-tm-accent px-3 text-[12px] font-medium text-tm-accent-fg transition-colors hover:bg-tm-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap"
                      >
                        {isApplyingUpdate ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Updating…</span>
                          </>
                        ) : (
                          <>
                            <ArrowDownToLine className="h-3.5 w-3.5" />
                            <span>Update now</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ) : updateStatus && !updateStatus.supported ? (
                <div className="space-y-1 text-tm-text-subtle">
                  <p>
                    One-click updates activate automatically when LATRL is
                    installed locally via{' '}
                    <code className="rounded bg-tm-inline-code-bg px-1 py-0.5 font-mono text-[11.5px] text-tm-inline-code-text">
                      git clone
                    </code>{' '}
                    from GitHub.
                  </p>
                  {updateStatus.checkedAt > 0 && (
                    <p className="text-[11.5px] tabular-nums opacity-80">
                      Last checked{' '}
                      {new Date(updateStatus.checkedAt).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </p>
                  )}
                </div>
              ) : updateStatus?.reason === 'offline-or-fetch-failed' ? (
                <p className="text-tm-text-subtle">
                  Could not reach GitHub to check for updates. Check your
                  connection and try again.
                </p>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 text-tm-text">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-tm-accent-text" />
                    <span className="font-medium">You&apos;re up to date</span>
                  </div>
                  {updateStatus?.checkedAt && (
                    <span className="text-[11.5px] text-tm-text-subtle tabular-nums">
                      Checked{' '}
                      {new Date(updateStatus.checkedAt).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  )}
                </div>
              )}

              {updateError && (
                <div
                  role="alert"
                  className="mt-2.5 flex items-start gap-2 rounded-lg border border-tm-danger-border bg-tm-danger-bg px-2.5 py-2 text-[12px] text-tm-danger"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{updateError}</span>
                </div>
              )}
            </div>
          </section>

          {/* 3. Default Model & Thinking Effort */}
          <section className="px-5 py-4">
            <h3 className="font-display text-[13.5px] font-semibold text-tm-text">
              Model &amp; thinking effort
            </h3>
            <p className="mt-0.5 text-[12.5px] text-tm-text-subtle">
              Helium and Flash Lite work on a free key. Neon, Carbon, and Nano
              Banana require billing enabled in Google AI Studio.
            </p>

            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {TEXT_MODELS.map((model) => {
                const isSelected = model.id === selectedModel;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => onChangeModel(model.id)}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent ${
                      isSelected
                        ? 'border-tm-accent-border bg-tm-accent-soft'
                        : 'border-tm-border bg-tm-surface hover:border-tm-border-strong hover:bg-tm-hover'
                    }`}
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span
                        className={`text-[13px] font-semibold ${
                          isSelected ? 'text-tm-accent-text' : 'text-tm-text'
                        }`}
                      >
                        {model.name}
                      </span>
                      <span className="text-[11px] text-tm-text-subtle">
                        {model.requiresPaid ? 'Billing' : 'Free tier'}
                      </span>
                    </div>
                    <span className="mt-0.5 text-[12px] leading-snug text-tm-text-subtle">
                      {model.tagline}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3.5">
              <div className="mb-1.5 text-[12px] font-medium text-tm-text-muted">
                Thinking effort for {activeModelDef.name}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {(['minimal', 'low', 'medium', 'high'] as ThinkingEffort[]).map(
                  (level) => {
                    const supported =
                      activeModelDef.supportedEfforts.includes(level);
                    const isSelected = thinkingEffort === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        disabled={!supported}
                        onClick={() => onChangeThinkingEffort(level)}
                        className={`h-8 rounded-lg border text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent disabled:cursor-not-allowed disabled:opacity-40 ${
                          isSelected
                            ? 'border-tm-accent bg-tm-accent text-tm-accent-fg'
                            : 'border-tm-border bg-tm-surface text-tm-text-muted hover:border-tm-border-strong hover:text-tm-text'
                        }`}
                      >
                        {EFFORT_DETAILS[level].shortLabel}
                      </button>
                    );
                  }
                )}
              </div>
            </div>
          </section>

          {/* 3. Appearance */}
          <section className="px-5 py-4">
            <h3 className="font-display text-[13.5px] font-semibold text-tm-text">
              Appearance
            </h3>
            <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {THEMES.map((theme) => {
                const selected = theme.id === themeId;
                return (
                  <button
                    key={theme.id}
                    type="button"
                    onClick={() => onChangeTheme(theme.id)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-[12.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent ${
                      selected
                        ? 'border-tm-accent-border bg-tm-accent-soft font-medium text-tm-accent-text'
                        : 'border-tm-border bg-tm-surface text-tm-text hover:border-tm-border-strong hover:bg-tm-hover'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="inline-flex h-3.5 w-6 shrink-0 overflow-hidden rounded border border-tm-border-strong/70"
                      >
                        <span
                          className="h-full flex-1"
                          style={{ backgroundColor: theme.swatches[0] }}
                        />
                        <span
                          className="h-full flex-1"
                          style={{ backgroundColor: theme.swatches[1] }}
                        />
                        <span
                          className="h-full flex-1"
                          style={{ backgroundColor: theme.swatches[2] }}
                        />
                      </span>
                      <span className="truncate">{theme.name}</span>
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 5. Desktop App */}
          <section className="px-5 py-4">
            <h3 className="font-display text-[13.5px] font-semibold text-tm-text">
              Desktop app
            </h3>
            <p className="mt-0.5 text-[12.5px] text-tm-text-subtle">
              Launch LATRL like a normal app with its own custom icon—starts the
              local server silently in the background and opens a standalone
              window.
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {desktopStatus?.supported && (
                <button
                  type="button"
                  onClick={handleInstallNativeShortcut}
                  disabled={isInstallingShortcut}
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-tm-accent px-3.5 text-[12.5px] font-medium text-tm-accent-fg transition-colors hover:bg-tm-accent-hover disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
                >
                  {isInstallingShortcut ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Adding app icon…</span>
                    </>
                  ) : (
                    <>
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      <span>
                        {desktopStatus.platform === 'win32'
                          ? 'Add to Start Menu & Desktop'
                          : desktopStatus.platform === 'darwin'
                            ? 'Add LATRL.app to Applications'
                            : 'Add to App Drawer'}
                      </span>
                    </>
                  )}
                </button>
              )}
              <PWAInstallButton variant="settings" />
            </div>

            {shortcutResult && (
              <div className="mt-2.5 rounded-xl border border-tm-border bg-tm-surface px-3.5 py-2.5 text-[12px]">
                <div className="flex items-center gap-1.5 font-medium text-tm-text">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-tm-accent-text" />
                  <span>
                    Added to {shortcutResult.locations.join(' and ')}
                  </span>
                </div>
                {shortcutResult.hint && (
                  <p className="mt-1 text-tm-text-subtle">
                    {shortcutResult.hint}
                  </p>
                )}
              </div>
            )}

            {shortcutError && (
              <div
                role="alert"
                className="mt-2.5 flex items-start gap-2 rounded-lg border border-tm-danger-border bg-tm-danger-bg px-2.5 py-2 text-[12px] text-tm-danger"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{shortcutError}</span>
              </div>
            )}

            {!desktopStatus?.supported && (
              <p className="mt-2 text-[11.5px] text-tm-text-subtle">
                On your computer, run{' '}
                <code className="rounded bg-tm-inline-code-bg px-1 py-0.5 font-mono text-[11px] text-tm-inline-code-text">
                  npm run install-app
                </code>{' '}
                to add LATRL with its custom icon to your Start Menu /
                Applications &amp; Desktop.
              </p>
            )}
          </section>

          {/* 6. Local Data & Backup */}
          <section className="px-5 py-4">
            <h3 className="font-display text-[13.5px] font-semibold text-tm-text">
              Local workspace data
            </h3>
            <p className="mt-0.5 text-[12.5px] text-tm-text-subtle tabular-nums">
              {chatCount} {chatCount === 1 ? 'chat' : 'chats'} · {messageCount}{' '}
              {messageCount === 1 ? 'message' : 'messages'}
              {mediaCount > 0
                ? ` · ${mediaCount} saved ${mediaCount === 1 ? 'file' : 'files'}`
                : ''}{' '}
              stored locally in this browser.
            </p>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-tm-border bg-tm-surface px-3 text-[12.5px] font-medium text-tm-text transition-colors hover:border-tm-border-strong hover:bg-tm-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap"
              >
                {justExported ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-tm-accent-text" />
                    <span>Backup downloaded</span>
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5 text-tm-text-subtle" />
                    <span>Export chats (JSON)</span>
                  </>
                )}
              </button>

              {confirmClear ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAllChats();
                      setConfirmClear(false);
                      onClose();
                    }}
                    className="inline-flex h-8.5 items-center gap-1.5 rounded-xl bg-red-600 px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-red-700 whitespace-nowrap"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Confirm clear all</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="inline-flex h-8.5 items-center rounded-xl border border-tm-border bg-tm-surface px-3 text-[12.5px] font-medium text-tm-text-muted transition-colors hover:bg-tm-hover hover:text-tm-text whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="inline-flex h-8.5 items-center gap-1.5 rounded-xl border border-tm-danger-border bg-tm-danger-bg px-3 text-[12.5px] font-medium text-tm-danger transition-colors hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Clear all chats</span>
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
