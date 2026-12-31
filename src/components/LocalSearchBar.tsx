import {
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  Globe,
  Search,
  X,
} from 'lucide-react';
import { KeyboardEvent, useEffect, useRef } from 'react';
import { Message } from '../types/threadmind';

export type LocalSearchScope = 'all' | 'main' | 'threads';

interface LocalSearchBarProps {
  query: string;
  onChangeQuery: (value: string) => void;
  scope: LocalSearchScope;
  onChangeScope: (scope: LocalSearchScope) => void;
  matches: Message[];
  activeIndex: number;
  onPrev: () => void;
  onNext: () => void;
  onPromoteToGlobal: () => void;
  onClose: () => void;
  focusNonce: number;
}

export function LocalSearchBar({
  query,
  onChangeQuery,
  scope,
  onChangeScope,
  matches,
  activeIndex,
  onPrev,
  onNext,
  onPromoteToGlobal,
  onClose,
  focusNonce,
}: LocalSearchBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusNonce]);

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey) {
        onPrev();
      } else {
        onNext();
      }
    }
  };

  const hasQuery = query.trim().length > 0;
  const activeMatch = matches[activeIndex] ?? null;

  return (
    <div
      role="search"
      aria-label="Search in current chat"
      className="shrink-0 border-b border-tm-border bg-tm-surface px-4 py-2 sm:px-6"
    >
      <div className="mx-auto flex max-w-[780px] flex-wrap items-center gap-2">
        {/* Search Input */}
        <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-tm-border bg-tm-elevated px-2.5 py-1.5 focus-within:border-tm-accent focus-within:ring-2 focus-within:ring-tm-accent/15">
          <Search className="h-3.5 w-3.5 shrink-0 text-tm-text-subtle" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => onChangeQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Find in this chat…"
            aria-label="Find in this chat"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-tm-text placeholder:text-tm-text-subtle outline-none"
          />
          {hasQuery && (
            <span className="shrink-0 text-[12px] text-tm-text-subtle tabular-nums whitespace-nowrap">
              {matches.length === 0
                ? '0 matches'
                : `${activeIndex + 1} of ${matches.length}`}
            </span>
          )}
          {activeMatch && activeMatch.parentId !== null && (
            <span
              className="hidden sm:inline-flex shrink-0 items-center gap-0.5 text-[11.5px] font-medium text-tm-accent-text whitespace-nowrap"
              title="Current match is inside a thread"
            >
              <CornerDownRight className="h-3 w-3" />
              <span>Thread</span>
            </span>
          )}
        </div>

        {/* Scope Filter (All | Main | Threads) */}
        <div
          role="tablist"
          aria-label="Local search scope"
          className="flex shrink-0 items-center rounded-lg border border-tm-border bg-tm-elevated p-0.5"
        >
          {(['all', 'main', 'threads'] as LocalSearchScope[]).map((opt) => {
            const active = scope === opt;
            const label =
              opt === 'all' ? 'All' : opt === 'main' ? 'Main' : 'Threads';
            return (
              <button
                key={opt}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeScope(opt)}
                className={`rounded-md px-2 py-1 text-[12px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-tm-accent-soft text-tm-accent-text'
                    : 'text-tm-text-subtle hover:text-tm-text'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Prev / Next Navigation + Promote to Global + Close */}
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onPrev}
            disabled={matches.length === 0}
            aria-label="Previous match"
            title="Previous match (Shift+Enter)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-muted transition-colors hover:bg-tm-hover hover:text-tm-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onNext}
            disabled={matches.length === 0}
            aria-label="Next match"
            title="Next match (Enter)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-muted transition-colors hover:bg-tm-hover hover:text-tm-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronDown className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onPromoteToGlobal}
            title="Search across all chats"
            className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-lg border border-tm-border bg-tm-elevated px-2.5 text-[12px] font-medium text-tm-text-muted transition-colors hover:border-tm-border-strong hover:bg-tm-hover hover:text-tm-text whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5 text-tm-text-subtle" />
            <span className="hidden sm:inline">All chats</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close find bar"
            title="Close (Esc)"
            className="ml-0.5 inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
