import {
  ArrowDownToLine,
  Check,
  Loader2,
  PanelLeftClose,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { ApplyUpdateResult, UpdateStatus } from '../services/api';
import { Chat } from '../types/threadmind';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  chats: Chat[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onCreateChat: () => void;
  onRenameChat: (chatId: string, newTitle: string) => void;
  onDeleteChat: (chatId: string) => void;
  onOpenGlobalSearch: () => void;
  onOpenSettings: () => void;
  updateStatus?: UpdateStatus | null;
  isApplyingUpdate?: boolean;
  updateResult?: ApplyUpdateResult | null;
  onApplyUpdate?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  desktopCollapsed?: boolean;
  onToggleDesktopCollapse?: () => void;
}

interface ChatGroup {
  label: string;
  items: Chat[];
}

function groupChatsByRecency(chats: Chat[]): ChatGroup[] {
  const now = new Date();
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

  const today: Chat[] = [];
  const yesterday: Chat[] = [];
  const earlier: Chat[] = [];

  for (const chat of chats) {
    if (chat.createdAt >= startOfToday) {
      today.push(chat);
    } else if (chat.createdAt >= startOfYesterday) {
      yesterday.push(chat);
    } else {
      earlier.push(chat);
    }
  }

  const groups: ChatGroup[] = [];
  if (today.length > 0) groups.push({ label: 'Today', items: today });
  if (yesterday.length > 0) groups.push({ label: 'Yesterday', items: yesterday });
  if (earlier.length > 0) groups.push({ label: 'Earlier', items: earlier });
  return groups;
}

export function Sidebar({
  chats,
  activeChatId,
  onSelectChat,
  onCreateChat,
  onRenameChat,
  onDeleteChat,
  onOpenGlobalSearch,
  onOpenSettings,
  updateStatus,
  isApplyingUpdate = false,
  updateResult,
  onApplyUpdate,
  mobileOpen,
  onCloseMobile,
  desktopCollapsed = false,
  onToggleDesktopCollapse,
}: SidebarProps) {
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const chatGroups = useMemo(() => groupChatsByRecency(chats), [chats]);

  useEffect(() => {
    if (editingChatId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editingChatId]);

  const startRename = (chat: Chat) => {
    setConfirmDeleteId(null);
    setEditingChatId(chat.id);
    setDraftTitle(chat.title);
  };

  const commitRename = () => {
    if (!editingChatId) return;
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRenameChat(editingChatId, trimmed);
    }
    setEditingChatId(null);
    setDraftTitle('');
  };

  const cancelRename = () => {
    setEditingChatId(null);
    setDraftTitle('');
  };

  const handleRenameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      cancelRename();
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col border-r border-tm-border bg-tm-surface">
      {/* Brand header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <span className="font-display text-[16px] font-bold tracking-[0.12em] text-tm-text whitespace-nowrap">
          LATRL
        </span>
        {onToggleDesktopCollapse && (
          <button
            type="button"
            onClick={onToggleDesktopCollapse}
            className="hidden h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent lg:inline-flex"
            aria-label="Hide sidebar"
            title="Hide sidebar (⌘\)"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onCloseMobile}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary New Chat CTA + Recessed Global Search */}
      <div className="space-y-2 px-3 pb-3">
        <button
          type="button"
          onClick={() => {
            onCreateChat();
            onCloseMobile();
          }}
          className="flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-tm-accent pl-2.5 pr-3.5 text-[13.5px] font-medium leading-none text-tm-accent-fg shadow-[0_1px_2px_rgba(0,0,0,0.12)] transition-all duration-150 hover:bg-tm-accent-hover active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} />
          <span className="translate-y-[0.5px]">New chat</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenGlobalSearch();
          }}
          className="flex h-8.5 w-full items-center justify-between gap-2 rounded-xl border border-tm-border bg-tm-elevated/80 px-2.5 text-[13px] text-tm-text-subtle transition-colors hover:border-tm-border-strong hover:bg-tm-elevated hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span>Search all chats</span>
          </span>
          <span className="font-mono text-[11px] opacity-75">⌘K</span>
        </button>
      </div>

      {/* Grouped Chat List */}
      <div className="flex-1 overflow-y-auto px-2 pb-4 tm-scroll">
        {chats.length === 0 ? (
          <div className="px-3 py-6 text-[13px] text-tm-text-subtle">
            No chats yet. Start a new chat above.
          </div>
        ) : (
          <div className="space-y-4">
            {chatGroups.map((group) => (
              <div key={group.label}>
                <div className="px-2.5 pb-1.5 pt-1 text-[11.5px] font-medium text-tm-text-subtle">
                  {group.label}
                </div>
                <ul className="space-y-0.5" role="list">
                  {group.items.map((chat) => {
                    const isActive = chat.id === activeChatId;
                    const isEditing = editingChatId === chat.id;
                    const isConfirmingDelete = confirmDeleteId === chat.id;

                    if (isEditing) {
                      return (
                        <li key={chat.id} className="px-1 py-0.5">
                          <div className="flex items-center gap-1 rounded-xl border border-tm-accent bg-tm-elevated px-2.5 py-1.5 ring-2 ring-tm-accent/20">
                            <input
                              ref={inputRef}
                              type="text"
                              value={draftTitle}
                              onChange={(e) => setDraftTitle(e.target.value)}
                              onKeyDown={handleRenameKeyDown}
                              onBlur={commitRename}
                              aria-label="Chat title"
                              className="min-w-0 flex-1 bg-transparent text-[13.5px] text-tm-text outline-none"
                            />
                            <button
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                commitRename();
                              }}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-tm-accent-text hover:bg-tm-accent-soft"
                              aria-label="Save chat title"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    }

                    return (
                      <li key={chat.id}>
                        <div
                          className={`group relative flex items-center rounded-xl transition-all duration-150 ${
                            isActive
                              ? 'bg-tm-elevated text-tm-text shadow-[0_1px_3px_rgba(0,0,0,0.06)] ring-1 ring-tm-border'
                              : 'text-tm-text-muted hover:bg-tm-hover hover:text-tm-text'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(null);
                              onSelectChat(chat.id);
                              onCloseMobile();
                            }}
                            className={`min-w-0 flex-1 truncate py-2 pl-3 text-left text-[13.5px] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tm-accent ${
                              isConfirmingDelete ? 'pr-16' : 'pr-14'
                            } ${isActive ? 'font-medium text-tm-accent-text' : 'font-normal'}`}
                            title={chat.title}
                          >
                            {chat.title}
                          </button>

                          {/* Inline actions */}
                          {isConfirmingDelete ? (
                            <div className="absolute right-1.5 flex items-center gap-0.5 pl-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(null);
                                  onDeleteChat(chat.id);
                                }}
                                className="inline-flex h-6 items-center rounded-md bg-red-600 px-1.5 text-[11px] font-medium text-white transition-colors hover:bg-red-700 whitespace-nowrap"
                                aria-label={`Confirm delete ${chat.title}`}
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(null);
                                }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-tm-text-subtle hover:bg-tm-hover hover:text-tm-text"
                                aria-label="Cancel delete"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="absolute right-1.5 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startRename(chat);
                                }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text"
                                aria-label={`Rename ${chat.title}`}
                                title="Rename"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDeleteId(chat.id);
                                }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-danger"
                                aria-label={`Delete ${chat.title}`}
                                title="Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Subtle one-click update prompt (shown only when a GitHub update is available locally) */}
      {!updateBannerDismissed &&
        ((updateStatus?.hasUpdate && updateStatus.canApply) ||
          updateResult?.needsServerRestart) && (
          <div className="mx-2.5 mb-2 rounded-xl border border-tm-accent-border bg-tm-accent-soft px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[12.5px] font-semibold text-tm-accent-text">
                  {updateResult?.needsServerRestart
                    ? `Updated to v${updateResult.version}`
                    : 'Update available'}
                </div>
                {!updateResult?.needsServerRestart && updateStatus && (
                  <div className="mt-0.5 font-mono text-[11px] text-tm-text tabular-nums">
                    v{updateStatus.currentVersion}
                    {updateStatus.latestVersion ===
                      updateStatus.currentVersion && updateStatus.currentCommit
                      ? ` (${updateStatus.currentCommit})`
                      : ''}{' '}
                    → v
                    {updateStatus.latestVersion ?? updateStatus.currentVersion}
                    {updateStatus.latestVersion ===
                      updateStatus.currentVersion && updateStatus.latestCommit
                      ? ` (${updateStatus.latestCommit})`
                      : ''}
                  </div>
                )}
                <p className="mt-0.5 text-[11.5px] leading-snug text-tm-text-muted">
                  {updateResult?.needsServerRestart
                    ? 'Restart npm run dev to finish loading server changes.'
                    : 'Keeps all chats and your .env key intact.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUpdateBannerDismissed(true)}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-tm-text-subtle transition-colors hover:bg-tm-accent-soft-hover hover:text-tm-text"
                aria-label="Dismiss update notice"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            {!updateResult?.needsServerRestart && onApplyUpdate && (
              <button
                type="button"
                onClick={onApplyUpdate}
                disabled={isApplyingUpdate}
                className="mt-2 flex h-7.5 w-full items-center justify-center gap-1.5 rounded-lg bg-tm-accent px-2.5 text-[12px] font-medium text-tm-accent-fg transition-colors hover:bg-tm-accent-hover disabled:opacity-60 whitespace-nowrap"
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
        )}

      {/* Settings Footer */}
      <div className="shrink-0 space-y-0.5 border-t border-tm-border p-2.5">
        <PWAInstallButton variant="sidebar" />
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenSettings();
          }}
          className="flex h-9 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-[13px] text-tm-text-muted transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent"
        >
          <span className="font-medium whitespace-nowrap">Settings</span>
          <Settings className="h-3.5 w-3.5 shrink-0 text-tm-text-subtle" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent (collapsible) sidebar */}
      {!desktopCollapsed && (
        <aside className="hidden h-full shrink-0 lg:block lg:w-[264px]">
          {sidebarContent}
        </aside>
      )}

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Chats navigation"
        >
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px] transition-opacity"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 h-full w-[280px] max-w-[82vw] shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
