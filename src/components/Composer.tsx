import {
  ArrowUp,
  Check,
  ChevronDown,
  Code2,
  FileText,
  Gauge,
  Image as ImageIcon,
  Plus,
  Square,
  X,
} from 'lucide-react';
import {
  ChangeEvent,
  ClipboardEvent,
  DragEvent,
  KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  EFFORT_DETAILS,
  getModelDefinition,
  TEXT_MODELS,
  TextModelId,
  ThinkingEffort,
} from '../types/models';
import { ImageAspectRatio } from '../types/threadmind';
import {
  ACCEPTED_FILE_TYPES,
  formatFileSize,
  PendingAttachment,
  readFilesAsPendingAttachments,
} from '../utils/attachments';

export type ComposerMode = 'chat' | 'build' | 'image';

const ASPECT_RATIOS: ImageAspectRatio[] = ['1:1', '16:9', '4:3', '3:4', '9:16'];

interface ComposerProps {
  placeholder: string;
  onSend: (content: string, attachments: PendingAttachment[]) => void;
  isStreaming: boolean;
  onStop?: () => void;
  disabled?: boolean;
  autoFocusKey?: string | null;
  compact?: boolean;
  mode?: ComposerMode;
  onChangeMode?: (mode: ComposerMode) => void;
  aspectRatio?: ImageAspectRatio;
  onChangeAspectRatio?: (ratio: ImageAspectRatio) => void;
  selectedModel?: TextModelId;
  onChangeModel?: (model: TextModelId) => void;
  thinkingEffort?: ThinkingEffort;
  onChangeThinkingEffort?: (effort: ThinkingEffort) => void;
}

export function Composer({
  placeholder,
  onSend,
  isStreaming,
  onStop,
  disabled = false,
  autoFocusKey,
  compact = false,
  mode = 'chat',
  onChangeMode,
  aspectRatio = '1:1',
  onChangeAspectRatio,
  selectedModel = 'gemini-helium',
  onChangeModel,
  thinkingEffort = 'low',
  onChangeThinkingEffort,
}: ComposerProps) {
  const [value, setValue] = useState('');
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [openMenu, setOpenMenu] = useState<'model' | 'effort' | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const activeModelDef = getModelDefinition(selectedModel);
  const activeEffortDetail = EFFORT_DETAILS[thinkingEffort];

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = compact ? 38 : 48;
    const maxHeight = compact ? 140 : 196;
    el.style.height = `${Math.max(minHeight, Math.min(el.scrollHeight, maxHeight))}px`;
  }, [value, compact]);

  useEffect(() => {
    if (autoFocusKey && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [autoFocusKey]);

  useEffect(() => {
    if (!openMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    const handleKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [openMenu]);

  // Close menus when switching into image mode
  useEffect(() => {
    if (mode === 'image') {
      setOpenMenu(null);
    }
  }, [mode]);

  const canSend =
    (value.trim().length > 0 || attachments.length > 0) &&
    !isStreaming &&
    !disabled;

  const ingestFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return;
    setAttachError(null);
    const { attachments: added, errors } = await readFilesAsPendingAttachments(
      fileList,
      attachments.length
    );
    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
    if (errors.length > 0) {
      setAttachError(errors[0]);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    await ingestFiles(files);
    textareaRef.current?.focus();
  };

  const handlePaste = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      await ingestFiles(files);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!disabled) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (disabled) return;
    const files = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
    await ingestFiles(files);
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
    setAttachError(null);
  };

  const submit = () => {
    if (!canSend) return;
    const text = value.trim();
    const staged = [...attachments];
    setValue('');
    setAttachments([]);
    setAttachError(null);
    setOpenMenu(null);
    onSend(text, staged);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const toggleMode = (target: 'build' | 'image') => {
    if (!onChangeMode) return;
    onChangeMode(mode === target ? 'chat' : target);
  };

  const isSpecialMode = mode === 'build' || mode === 'image';

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`rounded-2xl border bg-tm-elevated transition-all duration-150 ${
        compact
          ? 'shadow-[0_1px_4px_rgba(15,23,42,0.04)]'
          : 'tm-shadow-composer'
      } focus-within:border-tm-accent focus-within:ring-2 focus-within:ring-tm-accent/15 ${
        isDragOver
          ? 'border-tm-accent ring-2 ring-tm-accent/25'
          : isSpecialMode
            ? 'border-tm-accent-border'
            : 'border-tm-border hover:border-tm-border-strong'
      }`}
    >
      {/* Active Studio Mode Strip (Build or Image) */}
      {isSpecialMode && onChangeMode && (
        <div className="flex items-center justify-between gap-2 border-b border-tm-accent-border/70 bg-tm-accent-soft/55 px-3.5 py-1.5 text-[12px] rounded-t-[15px]">
          <div className="flex min-w-0 items-center gap-1.5 text-tm-accent-text">
            {mode === 'build' ? (
              <Code2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <ImageIcon className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="font-medium whitespace-nowrap">
              {mode === 'build' ? 'Build mode' : 'Image mode'}
            </span>
            <span aria-hidden="true" className="opacity-50">
              ·
            </span>
            <span className="truncate text-tm-text-muted">
              {mode === 'build'
                ? 'Live interactive preview'
                : 'Nano Banana visual studio'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onChangeMode('chat')}
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-tm-accent-text/80 transition-colors hover:bg-tm-accent-soft hover:text-tm-accent-text"
            aria-label={`Exit ${mode} mode`}
            title="Return to standard chat"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Hidden native file input */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_FILE_TYPES}
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Staged Attachment Preview Strip */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-tm-border px-3.5 py-2.5">
          {attachments.map((att) =>
            att.kind === 'image' ? (
              <div
                key={att.id}
                className="group/att relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-tm-border bg-tm-surface"
              >
                <img
                  src={att.payload}
                  alt={att.name}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                  className="absolute right-0.5 top-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md bg-black/70 text-white transition-opacity hover:bg-black focus-visible:outline-2 focus-visible:outline-tm-accent"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div
                key={att.id}
                className="flex max-w-[220px] items-center gap-2 rounded-xl border border-tm-border bg-tm-surface py-1.5 pl-2.5 pr-1.5"
              >
                <FileText className="h-4 w-4 shrink-0 text-tm-accent-text" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[12px] font-medium text-tm-text">
                    {att.name}
                  </div>
                  <div className="text-[11px] text-tm-text-subtle tabular-nums">
                    {att.kind === 'pdf' ? 'PDF' : 'File'} ·{' '}
                    {formatFileSize(att.size)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                  className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          )}
        </div>
      )}

      {/* Inline attachment validation feedback */}
      {attachError && (
        <div
          role="alert"
          className="mx-3 mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-tm-danger-border bg-tm-danger-bg px-3 py-1.5 text-[12px] text-tm-danger"
        >
          <span>{attachError}</span>
          <button
            type="button"
            onClick={() => setAttachError(null)}
            className="shrink-0 font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Tier: Spacious, unobstructed writing canvas */}
      <div className={compact ? 'px-3.5 pt-2.5 pb-1' : 'px-4 pt-3.5 pb-1.5'}>
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={placeholder}
          className={`w-full resize-none bg-transparent text-tm-text placeholder:text-tm-text-subtle outline-none tm-scroll ${
            compact
              ? 'min-h-[38px] max-h-[140px] text-[14px] leading-6'
              : 'min-h-[48px] max-h-[196px] text-[15px] leading-6'
          }`}
        />
      </div>

      {/* Bottom Tier: Balanced Action Bar */}
      <div
        className={`flex items-center justify-between gap-2 ${
          compact ? 'px-2.5 pb-2.5 pt-1' : 'px-3 pb-3 pt-1'
        }`}
      >
        {/* Left Controls: Attach + Mode Toggles */}
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={disabled || isStreaming}
            aria-label="Attach files or images"
            title="Attach files or images"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-tm-border bg-tm-surface text-tm-text-muted transition-colors hover:border-tm-border-strong hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
          </button>

          {onChangeMode && (
            <>
              <span
                aria-hidden="true"
                className="mx-1 h-4 w-px shrink-0 bg-tm-border"
              />

              <button
                type="button"
                onClick={() => toggleMode('build')}
                aria-pressed={mode === 'build'}
                title={
                  mode === 'build'
                    ? 'Build mode active: generates runnable code with live preview'
                    : 'Build runnable code with live preview'
                }
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap ${
                  mode === 'build'
                    ? 'border-tm-accent-border bg-tm-accent-soft text-tm-accent-text hover:bg-tm-accent-soft-hover'
                    : 'border-transparent bg-transparent text-tm-text-subtle hover:bg-tm-hover hover:text-tm-text'
                }`}
              >
                <Code2 className="h-3.5 w-3.5 shrink-0" />
                {!compact && <span className="hidden sm:inline">Build</span>}
              </button>

              <button
                type="button"
                onClick={() => toggleMode('image')}
                aria-pressed={mode === 'image'}
                title={
                  mode === 'image'
                    ? 'Image mode active: Nano Banana (with automatic free-tier fallback)'
                    : 'Generate images with Nano Banana'
                }
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap ${
                  mode === 'image'
                    ? 'border-tm-accent-border bg-tm-accent-soft text-tm-accent-text hover:bg-tm-accent-soft-hover'
                    : 'border-transparent bg-transparent text-tm-text-subtle hover:bg-tm-hover hover:text-tm-text'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                {!compact && <span className="hidden sm:inline">Image</span>}
              </button>
            </>
          )}
        </div>

        {/* Right Controls: Model + Effort Selectors + Primary Send/Stop */}
        <div
          ref={menuContainerRef}
          className="relative flex shrink-0 items-center gap-1.5"
        >
          {mode === 'image' ? (
            <span
              className="px-2 text-[12px] font-medium text-tm-text-muted whitespace-nowrap"
              title="Nano Banana (gemini-3.1-flash-lite-image) with automatic free-tier vector fallback"
            >
              Nano Banana
            </span>
          ) : (
            <>
              {/* Model Selector */}
              {onChangeModel && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenu((prev) => (prev === 'model' ? null : 'model'))
                    }
                    aria-haspopup="listbox"
                    aria-expanded={openMenu === 'model'}
                    title={`Model: ${activeModelDef.name} (${activeModelDef.id})`}
                    className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap shrink-0 ${
                      openMenu === 'model'
                        ? 'border-tm-border-strong bg-tm-hover text-tm-text'
                        : 'border-transparent text-tm-text-muted hover:bg-tm-hover hover:text-tm-text'
                    }`}
                  >
                    <span>{activeModelDef.name}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-tm-text-subtle transition-transform duration-150 ${
                        openMenu === 'model' ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {openMenu === 'model' && (
                    <div
                      role="listbox"
                      aria-label="Select model"
                      className="animate-popover-in tm-shadow-popover absolute bottom-full right-0 z-50 mb-2 w-[264px] rounded-xl border border-tm-border bg-tm-elevated p-1.5"
                    >
                      <div className="px-2.5 py-1.5 text-[11.5px] font-medium text-tm-text-subtle">
                        Model
                      </div>
                      {TEXT_MODELS.map((m) => {
                        const isSelected = m.id === selectedModel;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              onChangeModel(m.id);
                              setOpenMenu(null);
                            }}
                            className={`flex w-full items-start justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                              isSelected
                                ? 'bg-tm-accent-soft text-tm-accent-text'
                                : 'text-tm-text hover:bg-tm-hover'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-[13px] font-medium leading-tight">
                                <span>{m.name}</span>
                                {m.requiresPaid && (
                                  <>
                                    <span
                                      aria-hidden="true"
                                      className="text-tm-border-strong"
                                    >
                                      ·
                                    </span>
                                    <span className="text-[11px] font-normal text-tm-text-subtle">
                                      Paid
                                    </span>
                                  </>
                                )}
                              </div>
                              <div className="mt-0.5 text-[11.5px] leading-snug text-tm-text-subtle">
                                {m.tagline}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tm-accent-text" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Reasoning Effort Selector */}
              {onChangeThinkingEffort && (
                <div className="relative">
                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenu((prev) =>
                        prev === 'effort' ? null : 'effort'
                      )
                    }
                    aria-haspopup="listbox"
                    aria-expanded={openMenu === 'effort'}
                    title={`Thinking effort: ${activeEffortDetail.label} — ${activeEffortDetail.description}`}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap shrink-0 ${
                      openMenu === 'effort'
                        ? 'border-tm-border-strong bg-tm-hover text-tm-text'
                        : 'border-transparent text-tm-text-subtle hover:bg-tm-hover hover:text-tm-text'
                    }`}
                  >
                    <Gauge className="h-3.5 w-3.5 shrink-0" />
                    <span>{activeEffortDetail.shortLabel}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 opacity-70 transition-transform duration-150 ${
                        openMenu === 'effort' ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {openMenu === 'effort' && (
                    <div
                      role="listbox"
                      aria-label="Select thinking effort"
                      className="animate-popover-in tm-shadow-popover absolute bottom-full right-0 z-50 mb-2 w-[252px] rounded-xl border border-tm-border bg-tm-elevated p-1.5"
                    >
                      <div className="flex items-center justify-between px-2.5 py-1.5 text-[11.5px] text-tm-text-subtle">
                        <span className="font-medium">Thinking effort</span>
                        <span>{activeModelDef.name}</span>
                      </div>
                      {activeModelDef.supportedEfforts.map((level) => {
                        const detail = EFFORT_DETAILS[level];
                        const isSelected = level === thinkingEffort;
                        return (
                          <button
                            key={level}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              onChangeThinkingEffort(level);
                              setOpenMenu(null);
                            }}
                            className={`flex w-full items-start justify-between gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                              isSelected
                                ? 'bg-tm-accent-soft text-tm-accent-text'
                                : 'text-tm-text hover:bg-tm-hover'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-medium leading-tight">
                                {detail.label}
                              </div>
                              <div className="mt-0.5 text-[11.5px] leading-snug text-tm-text-subtle">
                                {detail.description}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tm-accent-text" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Primary Send / Stop Button */}
          {isStreaming && onStop ? (
            <button
              type="button"
              onClick={onStop}
              className="ml-0.5 inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl bg-tm-text text-tm-bg transition-all duration-150 hover:opacity-85 active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent"
              aria-label="Stop generating"
              title="Stop generating"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              className={`ml-0.5 inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-xl transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent ${
                canSend
                  ? 'bg-tm-accent text-tm-accent-fg shadow-[0_1px_3px_rgba(0,0,0,0.14)] hover:bg-tm-accent-hover active:scale-[0.95]'
                  : 'bg-tm-surface-2 text-tm-text-subtle cursor-not-allowed'
              }`}
              aria-label="Send message"
              title="Send message"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Inline aspect ratio selector only when Image mode is active */}
      {mode === 'image' && onChangeAspectRatio && (
        <div className="flex items-center justify-between gap-2 border-t border-tm-border px-3.5 py-2">
          <span className="text-[11.5px] text-tm-text-subtle whitespace-nowrap">
            Aspect ratio
          </span>
          <div
            role="radiogroup"
            aria-label="Image aspect ratio"
            className="flex items-center gap-1"
          >
            {ASPECT_RATIOS.map((ratio) => {
              const selected = ratio === aspectRatio;
              return (
                <button
                  key={ratio}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChangeAspectRatio(ratio)}
                  className={`rounded-lg px-2 py-0.5 text-[11.5px] font-medium tabular-nums transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-tm-accent-soft text-tm-accent-text'
                      : 'text-tm-text-subtle hover:bg-tm-hover hover:text-tm-text'
                  }`}
                >
                  {ratio}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
