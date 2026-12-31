import {
  CornerDownRight,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Pin,
  Search,
  X,
} from 'lucide-react';
import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Chat, Message } from '../types/threadmind';
import {
  buildHighlightedSegments,
  GlobalSearchResult,
  SearchFilter,
  searchWorkspace,
} from '../utils/search';

interface GlobalSearchModalProps {
  open: boolean;
  initialQuery?: string;
  initialScope?: 'all' | 'current';
  chats: Chat[];
  messages: Message[];
  activeChatId: string | null;
  onClose: () => void;
  onSelectChat: (chatId: string) => void;
  onJumpToResult: (message: Message) => void;
}

const FILTER_OPTIONS: Array<{ id: SearchFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'main', label: 'Main' },
  { id: 'threads', label: 'Threads' },
  { id: 'pinned', label: 'Pinned' },
  { id: 'media', label: 'Files & Images' },
];

function formatRelativeDate(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function HighlightedText({
  text,
  query,
  maxLength,
}: {
  text: string;
  query: string;
  maxLength?: number;
}) {
  const segments = useMemo(
    () => buildHighlightedSegments(text, query, maxLength),
    [text, query, maxLength]
  );

  return (
    <>
      {segments.map((seg, i) =>
        seg.match ? (
          <mark
            key={i}
            className="rounded-xs bg-tm-accent-soft px-0.5 font-medium text-tm-accent-text"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        )
      )}
    </>
  );
}

export function GlobalSearchModal({
  open,
  initialQuery = '',
  initialScope = 'all',
  chats,
  messages,
  activeChatId,
  onClose,
  onSelectChat,
  onJumpToResult,
}: GlobalSearchModalProps) {
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<'all' | 'current'>(initialScope);
  const [filter, setFilter] = useState<SearchFilter>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setScope(activeChatId ? initialScope : 'all');
    setFilter('all');
    setSelectedIndex(0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [open, initialQuery, initialScope, activeChatId]);

  const chatStats = useMemo(() => {
    const map = new Map<string, { messages: number; pinned: number }>();
    for (const m of messages) {
      const entry = map.get(m.chatId) ?? { messages: 0, pinned: 0 };
      entry.messages += 1;
      if (m.isPinned) entry.pinned += 1;
      map.set(m.chatId, entry);
    }
    return map;
  }, [messages]);

  const { chatMatches, messageMatches } = useMemo(
    () =>
      searchWorkspace({
        chats,
        messages,
        query,
        scope,
        activeChatId,
        filter,
      }),
    [chats, messages, query, scope, activeChatId, filter]
  );

  const isQueryEmpty = query.trim().length === 0;

  const flatResults: GlobalSearchResult[] = useMemo(() => {
    if (isQueryEmpty) {
      return chats.slice(0, 12).map((chat) => {
        const stats = chatStats.get(chat.id) ?? { messages: 0, pinned: 0 };
        return {
          kind: 'chat' as const,
          chat,
          score: 0,
          messageCount: stats.messages,
          pinnedCount: stats.pinned,
        };
      });
    }
    return [...chatMatches, ...messageMatches];
  }, [isQueryEmpty, chats, chatStats, chatMatches, messageMatches]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, scope, filter]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(
      `[data-result-index="${selectedIndex}"]`
    );
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  if (!open) return null;

  const activateResult = (item: GlobalSearchResult) => {
    onClose();
    if (item.kind === 'chat') {
      onSelectChat(item.chat.id);
    } else {
      onJumpToResult(item.message);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (flatResults.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % flatResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(
        (prev) => (prev - 1 + flatResults.length) % flatResults.length
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const chosen = flatResults[selectedIndex];
      if (chosen) {
        activateResult(chosen);
      }
    }
  };

  const totalMatches = chatMatches.length + messageMatches.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[10vh] backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label="Global workspace search"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="animate-popover-in tm-shadow-popover flex max-h-[76vh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-tm-border bg-tm-elevated">
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 border-b border-tm-border px-4 py-3">
          <Search className="h-4.5 w-4.5 shrink-0 text-tm-text-subtle" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              scope === 'current'
                ? 'Search messages, threads, and files in this chat…'
                : 'Search all chats, threads, pins, and files…'
            }
            aria-label="Search workspace"
            className="min-w-0 flex-1 bg-transparent text-[15px] text-tm-text placeholder:text-tm-text-subtle outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-1.5 py-0.5 font-mono text-[11px] text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text"
            aria-label="Close search"
          >
            ESC
          </button>
        </div>

        {/* Scope & Content Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-tm-border bg-tm-surface px-3.5 py-2">
          {/* Scope segmented control */}
          <div
            role="tablist"
            aria-label="Search scope"
            className="flex items-center rounded-lg border border-tm-border bg-tm-elevated p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'all'}
              onClick={() => setScope('all')}
              className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                scope === 'all'
                  ? 'bg-tm-accent-soft text-tm-accent-text'
                  : 'text-tm-text-subtle hover:text-tm-text'
              }`}
            >
              All chats
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'current'}
              disabled={!activeChatId}
              onClick={() => setScope('current')}
              className={`rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                scope === 'current'
                  ? 'bg-tm-accent-soft text-tm-accent-text'
                  : 'text-tm-text-subtle hover:text-tm-text'
              }`}
            >
              This chat
            </button>
          </div>

          {/* Content filter buttons */}
          <div className="flex items-center gap-0.5 overflow-x-auto">
            {FILTER_OPTIONS.map((opt) => {
              const active = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilter(opt.id)}
                  className={`rounded-lg px-2 py-1 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-tm-hover text-tm-text'
                      : 'text-tm-text-subtle hover:bg-tm-hover/60 hover:text-tm-text'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Results Stream */}
        <div
          ref={listRef}
          className="flex-1 overflow-y-auto p-2 tm-scroll"
          role="listbox"
          aria-label="Search results"
        >
          {isQueryEmpty ? (
            chats.length === 0 ? (
              <div className="px-4 py-12 text-center text-[13.5px] text-tm-text-subtle">
                No chats to search yet.
              </div>
            ) : (
              <div>
                <div className="px-2.5 pb-1.5 pt-1 text-[11.5px] font-medium text-tm-text-subtle">
                  Jump to chat
                </div>
                {flatResults.map((item, idx) => {
                  if (item.kind !== 'chat') return null;
                  const isSelected = idx === selectedIndex;
                  const isCurrent = item.chat.id === activeChatId;
                  return (
                    <button
                      key={item.chat.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-result-index={idx}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => activateResult(item)}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-tm-hover text-tm-text'
                          : 'text-tm-text-muted hover:bg-tm-hover'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <MessageSquare className="h-4 w-4 shrink-0 text-tm-text-subtle" />
                        <span className="truncate text-[13.5px] font-medium text-tm-text">
                          {item.chat.title}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 text-[12px] text-tm-text-subtle tabular-nums whitespace-nowrap">
                        {isCurrent && (
                          <>
                            <span className="font-medium text-tm-accent-text">
                              Current
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>
                          {item.messageCount}{' '}
                          {item.messageCount === 1 ? 'msg' : 'msgs'}
                        </span>
                        {item.pinnedCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.pinnedCount} pinned</span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : totalMatches === 0 ? (
            <div className="px-4 py-12 text-center">
              <p className="text-[14px] font-medium text-tm-text">
                No matches found
              </p>
              <p className="mt-1 text-[13px] text-tm-text-subtle">
                Try a different keyword
                {scope === 'current' ? ' or switch to All chats.' : '.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {chatMatches.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 pt-1 text-[11.5px] font-medium text-tm-text-subtle tabular-nums">
                    Chats · {chatMatches.length}
                  </div>
                  {chatMatches.map((item, idx) => {
                    const isSelected = idx === selectedIndex;
                    return (
                      <button
                        key={item.chat.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-result-index={idx}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => activateResult(item)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-tm-hover text-tm-text'
                            : 'text-tm-text-muted hover:bg-tm-hover'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <MessageSquare className="h-4 w-4 shrink-0 text-tm-accent-text" />
                          <span className="truncate text-[13.5px] font-medium text-tm-text">
                            <HighlightedText
                              text={item.chat.title}
                              query={query}
                              maxLength={80}
                            />
                          </span>
                        </div>
                        <span className="shrink-0 text-[12px] text-tm-text-subtle tabular-nums whitespace-nowrap">
                          {item.messageCount}{' '}
                          {item.messageCount === 1 ? 'msg' : 'msgs'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {messageMatches.length > 0 && (
                <div>
                  <div className="px-2.5 pb-1 pt-1 text-[11.5px] font-medium text-tm-text-subtle tabular-nums">
                    Messages · {messageMatches.length}
                  </div>
                  {messageMatches.map((item, rawIdx) => {
                    const idx = chatMatches.length + rawIdx;
                    const isSelected = idx === selectedIndex;
                    const isThread = item.message.parentId !== null;
                    return (
                      <button
                        key={item.message.id}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        data-result-index={idx}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => activateResult(item)}
                        className={`block w-full rounded-xl px-3 py-2.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-tm-hover'
                            : 'hover:bg-tm-hover'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[12px] text-tm-text-subtle">
                          <span className="max-w-[200px] truncate font-medium text-tm-text">
                            {item.chat.title}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {item.message.role === 'user' ? 'You' : 'Response'}
                          </span>
                          {isThread && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 text-tm-accent-text">
                                <CornerDownRight className="h-3 w-3" />
                                <span>Thread</span>
                              </span>
                            </>
                          )}
                          {item.message.isPinned && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5 text-tm-accent-text">
                                <Pin className="h-3 w-3" />
                                <span>Pinned</span>
                              </span>
                            </>
                          )}
                          {item.matchedIn === 'attachment' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <FileText className="h-3 w-3" />
                                <span>File</span>
                              </span>
                            </>
                          )}
                          {item.matchedIn === 'image' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <ImageIcon className="h-3 w-3" />
                                <span>Image</span>
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatRelativeDate(item.message.createdAt)}
                          </span>
                        </div>

                        <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-tm-text-muted">
                          <HighlightedText
                            text={item.snippetSource}
                            query={query}
                            maxLength={170}
                          />
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Quiet keyboard legend footer */}
        <div className="flex items-center justify-between gap-3 border-t border-tm-border bg-tm-surface px-4 py-2 text-[11.5px] text-tm-text-subtle">
          <div className="flex items-center gap-3">
            <span>
              <span className="font-mono">↑↓</span> Navigate
            </span>
            <span>
              <span className="font-mono">↵</span> Open
            </span>
            <span>
              <span className="font-mono">Esc</span> Close
            </span>
          </div>
          {!isQueryEmpty && totalMatches > 0 && (
            <span className="tabular-nums">
              {totalMatches} {totalMatches === 1 ? 'result' : 'results'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
