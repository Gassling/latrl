import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pin,
  PinOff,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { TextModelId, ThinkingEffort } from '../types/models';
import {
  ImageAspectRatio,
  Message,
  MessageAttachment,
  MessageImage,
  RightPanelState,
  ThreadSummary,
} from '../types/threadmind';
import { buildSandboxedSrcDoc, PreviewArtifact } from '../utils/artifacts';
import { PendingAttachment } from '../utils/attachments';
import { Composer, ComposerMode } from './Composer';
import { MessageItem } from './MessageItem';

function formatTimestamp(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function summarizeExcerpt(
  markdown: string,
  image?: MessageImage,
  attachments?: MessageAttachment[]
): string {
  if (!markdown.trim()) {
    if (image) return `Image: ${image.prompt}`;
    if (attachments && attachments.length > 0) {
      return `Attached: ${attachments.map((a) => a.name).join(', ')}`;
    }
  }
  return markdown
    .replace(/```[\s\S]*?```/g, '[code snippet]')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function buildDownloadFilename(artifact: PreviewArtifact): string {
  const slug = artifact.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const ext =
    artifact.kind === 'svg'
      ? 'svg'
      : artifact.kind === 'react'
        ? 'tsx'
        : 'html';
  return `${slug || 'latrl-preview'}.${ext}`;
}

function downloadImageFile(dataUrl: string, image: MessageImage) {
  const slug = image.prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const ext = image.mimeType.includes('svg')
    ? 'svg'
    : image.mimeType.includes('jpeg') || image.mimeType.includes('jpg')
      ? 'jpg'
      : image.mimeType.includes('webp')
        ? 'webp'
        : 'png';
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = `${slug || 'latrl-image'}.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

interface RightPanelProps {
  panelState: RightPanelState;
  onClose: () => void;
  // Thread view props
  parentMessage: Message | null;
  threadReplies: Message[];
  onSendThreadMessage: (
    content: string,
    attachments: PendingAttachment[]
  ) => void;
  isThreadStreaming: boolean;
  streamingMessageId: string | null;
  streamingKind: 'text' | 'image' | null;
  onStopStreaming: () => void;
  threadError: string | null;
  onSummarizeThread: () => void;
  isSummarizing: boolean;
  summarizeError: string | null;
  composerMode: ComposerMode;
  onChangeComposerMode: (mode: ComposerMode) => void;
  aspectRatio: ImageAspectRatio;
  onChangeAspectRatio: (ratio: ImageAspectRatio) => void;
  selectedModel: TextModelId;
  onChangeModel: (model: TextModelId) => void;
  thinkingEffort: ThinkingEffort;
  onChangeThinkingEffort: (effort: ThinkingEffort) => void;
  // Threads index & switcher props
  threadSummaries: ThreadSummary[];
  onOpenThread: (parentMessageId: string) => void;
  onShowAllThreads: () => void;
  // Pinned & shared media/message props
  pinnedMessages: Message[];
  imageCache: Record<string, string>;
  onTogglePin: (messageId: string) => void;
  onJumpToMessage: (message: Message) => void;
  onPublishToMain: (message: Message) => void;
  onOpenPreview: (messageId: string, artifact: PreviewArtifact) => void;
  onOpenImagePreview: (messageId: string, image: MessageImage) => void;
  onOpenBillingGuide?: () => void;
  highlightedMessageId: string | null;
  searchMatchIds?: Set<string>;
  activeSearchMatchId?: string | null;
  disableThreadAutoFocus?: boolean;
}

const READING_WIDTH_STORAGE_KEY = 'latrl.panelWidth.reading';
const PREVIEW_WIDTH_STORAGE_KEY = 'latrl.panelWidth.preview';
const DEFAULT_READING_WIDTH = 396;
const DEFAULT_PREVIEW_WIDTH = 500;
const MIN_PANEL_WIDTH = 320;
const MAX_PANEL_WIDTH = 780;

function readSavedPanelWidth(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed >= MIN_PANEL_WIDTH && parsed <= MAX_PANEL_WIDTH) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return fallback;
}

export function RightPanel({
  panelState,
  onClose,
  parentMessage,
  threadReplies,
  onSendThreadMessage,
  isThreadStreaming,
  streamingMessageId,
  streamingKind,
  onStopStreaming,
  threadError,
  onSummarizeThread,
  isSummarizing,
  summarizeError,
  composerMode,
  onChangeComposerMode,
  aspectRatio,
  onChangeAspectRatio,
  selectedModel,
  onChangeModel,
  thinkingEffort,
  onChangeThinkingEffort,
  threadSummaries,
  onOpenThread,
  onShowAllThreads,
  pinnedMessages,
  imageCache,
  onTogglePin,
  onJumpToMessage,
  onPublishToMain,
  onOpenPreview,
  onOpenImagePreview,
  onOpenBillingGuide,
  highlightedMessageId,
  searchMatchIds,
  activeSearchMatchId,
  disableThreadAutoFocus = false,
}: RightPanelProps) {
  const threadScrollRef = useRef<HTMLDivElement | null>(null);
  const threadBottomRef = useRef<HTMLDivElement | null>(null);
  const [showThreadScrollDown, setShowThreadScrollDown] = useState(false);
  const [previewTab, setPreviewTab] = useState<'preview' | 'code'>('preview');
  const [previewReloadKey, setPreviewReloadKey] = useState(0);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Resizable panel widths (remembered separately for reading vs visual panels)
  const [readingWidth, setReadingWidth] = useState<number>(() =>
    readSavedPanelWidth(READING_WIDTH_STORAGE_KEY, DEFAULT_READING_WIDTH)
  );
  const [previewWidth, setPreviewWidth] = useState<number>(() =>
    readSavedPanelWidth(PREVIEW_WIDTH_STORAGE_KEY, DEFAULT_PREVIEW_WIDTH)
  );
  const [isResizing, setIsResizing] = useState(false);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const previewArtifact =
    panelState.mode === 'preview' ? panelState.artifact : null;
  const inspectedImage = panelState.mode === 'image' ? panelState.image : null;
  const inspectedImageDataUrl = inspectedImage
    ? imageCache[inspectedImage.id]
    : undefined;

  const sandboxedSrcDoc = useMemo(() => {
    if (!previewArtifact) return '';
    return buildSandboxedSrcDoc(previewArtifact);
  }, [previewArtifact]);

  useEffect(() => {
    if (panelState.mode === 'preview') {
      setPreviewTab('preview');
      setPreviewReloadKey((k) => k + 1);
    } else if (panelState.mode !== 'image') {
      setPreviewExpanded(false);
    }
  }, [panelState.mode, previewArtifact?.code]);

  useEffect(() => {
    if (panelState.mode === 'thread' && !highlightedMessageId) {
      threadBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      setShowThreadScrollDown(false);
    }
  }, [panelState.mode, threadReplies.length, highlightedMessageId]);

  const handleThreadScroll = useCallback(() => {
    const el = threadScrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowThreadScrollDown(distance > 180);
  }, []);

  const scrollThreadToBottom = useCallback(() => {
    threadBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    setShowThreadScrollDown(false);
  }, []);

  const isVisualPanel =
    panelState.mode === 'preview' || panelState.mode === 'image';

  const handleResizePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || window.innerWidth < 768) return;
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = isVisualPanel ? previewWidth : readingWidth;
      if (previewExpanded) {
        setPreviewExpanded(false);
      }
      setIsResizing(true);
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';

      let latestWidth = startWidth;
      const handleMove = (moveEvent: PointerEvent) => {
        const delta = startX - moveEvent.clientX;
        const maxAllowed = Math.min(
          MAX_PANEL_WIDTH,
          Math.max(MIN_PANEL_WIDTH, window.innerWidth - 360)
        );
        latestWidth = Math.round(
          Math.min(maxAllowed, Math.max(MIN_PANEL_WIDTH, startWidth + delta))
        );
        if (isVisualPanel) {
          setPreviewWidth(latestWidth);
        } else {
          setReadingWidth(latestWidth);
        }
      };

      const handleUp = () => {
        setIsResizing(false);
        document.body.style.userSelect = '';
        document.body.style.cursor = '';
        window.removeEventListener('pointermove', handleMove);
        window.removeEventListener('pointerup', handleUp);
        window.removeEventListener('pointercancel', handleUp);
        try {
          localStorage.setItem(
            isVisualPanel ? PREVIEW_WIDTH_STORAGE_KEY : READING_WIDTH_STORAGE_KEY,
            String(latestWidth)
          );
        } catch {
          // Ignore storage write errors
        }
      };

      window.addEventListener('pointermove', handleMove);
      window.addEventListener('pointerup', handleUp);
      window.addEventListener('pointercancel', handleUp);
    },
    [isVisualPanel, previewExpanded, previewWidth, readingWidth]
  );

  const handleResetWidth = useCallback(() => {
    setPreviewExpanded(false);
    if (isVisualPanel) {
      setPreviewWidth(DEFAULT_PREVIEW_WIDTH);
      try {
        localStorage.removeItem(PREVIEW_WIDTH_STORAGE_KEY);
      } catch {
        // Ignore
      }
    } else {
      setReadingWidth(DEFAULT_READING_WIDTH);
      try {
        localStorage.removeItem(READING_WIDTH_STORAGE_KEY);
      } catch {
        // Ignore
      }
    }
  }, [isVisualPanel]);

  if (panelState.mode === 'closed') {
    return null;
  }

  const isThreadsListMode = panelState.mode === 'threads';
  const isThreadMode = panelState.mode === 'thread';
  const isPinnedMode = panelState.mode === 'pinned';
  const isPreviewMode = panelState.mode === 'preview';
  const isImageMode = panelState.mode === 'image';

  const handleCopyArtifact = async () => {
    if (!previewArtifact) return;
    try {
      await navigator.clipboard.writeText(previewArtifact.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = previewArtifact.code;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handleDownloadArtifact = () => {
    if (!previewArtifact) return;
    const blob = new Blob([previewArtifact.code], {
      type:
        previewArtifact.kind === 'svg'
          ? 'image/svg+xml;charset=utf-8'
          : 'text/html;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = buildDownloadFilename(previewArtifact);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const activeDesktopWidth = isVisualPanel ? previewWidth : readingWidth;
  const clampedDesktopWidth =
    typeof window !== 'undefined'
      ? Math.min(
          activeDesktopWidth,
          Math.max(MIN_PANEL_WIDTH, window.innerWidth - 360)
        )
      : activeDesktopWidth;

  const desktopWidthClass =
    (isPreviewMode || isImageMode) && previewExpanded
      ? 'md:w-[56vw] md:max-w-[820px]'
      : '';

  const desktopInlineStyle =
    isDesktopViewport && !((isPreviewMode || isImageMode) && previewExpanded)
      ? { width: `${clampedDesktopWidth}px` }
      : undefined;

  const panelKey = isThreadMode
    ? `thread-${panelState.parentMessageId}`
    : isThreadsListMode
      ? 'threads-index'
      : isPreviewMode
        ? `preview-${panelState.messageId}`
        : isImageMode
          ? `image-${panelState.messageId}`
          : 'pinned';

  return (
    <>
      {/* Subtle backdrop only on narrow mobile screens (< 768px) */}
      <div
        className="fixed inset-0 z-30 bg-black/30 backdrop-blur-[1px] md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        key={panelKey}
        style={desktopInlineStyle}
        aria-label={
          isThreadMode
            ? 'Thread panel'
            : isThreadsListMode
              ? 'All threads panel'
              : isPreviewMode
                ? 'Live preview panel'
                : isImageMode
                  ? 'Image preview panel'
                  : 'Pinned context panel'
        }
        className={`animate-panel-in fixed inset-y-0 right-0 z-40 flex h-full w-full max-w-[540px] flex-col border-l border-tm-border bg-tm-bg shadow-xl md:relative md:z-auto md:max-w-none md:shrink-0 md:shadow-none ${desktopWidthClass}`}
      >
        {/* Subtle desktop resize handle along left edge (double-click resets width) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize side panel"
          title="Drag to resize · Double-click to reset"
          onPointerDown={handleResizePointerDown}
          onDoubleClick={handleResetWidth}
          className="group/resizer hidden md:block absolute -left-1.5 inset-y-0 z-30 w-3 cursor-col-resize select-none"
        >
          <div
            className={`mx-auto h-full w-[2px] transition-colors duration-150 ${
              isResizing
                ? 'bg-tm-accent'
                : 'bg-transparent group-hover/resizer:bg-tm-accent/65'
            }`}
          />
        </div>

        {/* Single-purpose Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-tm-border bg-tm-bg/85 px-4 backdrop-blur-md sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {isThreadMode && threadSummaries.length >= 2 && (
              <button
                type="button"
                onClick={onShowAllThreads}
                className="-ml-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
                aria-label="All threads"
                title="All threads"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
            <h2 className="truncate font-display text-[15px] font-semibold tracking-tight text-tm-text">
              {isThreadMode
                ? 'Thread'
                : isThreadsListMode
                  ? 'Threads'
                  : isPreviewMode
                    ? previewArtifact?.title || 'Live preview'
                    : isImageMode
                      ? inspectedImage?.usedFallback
                        ? 'Vector illustration'
                        : 'Generated image'
                      : 'Pinned context'}
            </h2>
            {(isThreadMode || isThreadsListMode || isPinnedMode) && (
              <>
                <span aria-hidden="true" className="text-tm-border-strong text-xs">
                  ·
                </span>
                <span className="text-[12.5px] text-tm-text-subtle tabular-nums whitespace-nowrap">
                  {isThreadMode
                    ? `${threadReplies.length} ${threadReplies.length === 1 ? 'reply' : 'replies'}`
                    : isThreadsListMode
                      ? `${threadSummaries.length} ${threadSummaries.length === 1 ? 'thread' : 'threads'}`
                      : `${pinnedMessages.length} ${pinnedMessages.length === 1 ? 'item' : 'items'}`}
                </span>
              </>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {isPreviewMode && (
              <>
                <div className="mr-1 flex items-center rounded-lg border border-tm-border bg-tm-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewTab('preview')}
                    className={`inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-[12px] font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'preview'
                        ? 'bg-tm-elevated text-tm-text shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                        : 'text-tm-text-subtle hover:text-tm-text'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('code')}
                    className={`inline-flex h-6.5 items-center gap-1 rounded-md px-2 text-[12px] font-medium transition-colors whitespace-nowrap ${
                      previewTab === 'code'
                        ? 'bg-tm-elevated text-tm-text shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
                        : 'text-tm-text-subtle hover:text-tm-text'
                    }`}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>Code</span>
                  </button>
                </div>

                {previewTab === 'preview' ? (
                  <button
                    type="button"
                    onClick={() => setPreviewReloadKey((k) => k + 1)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
                    aria-label="Reload preview"
                    title="Reload preview"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCopyArtifact}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
                    aria-label="Copy source code"
                    title={copiedCode ? 'Copied!' : 'Copy source code'}
                  >
                    {copiedCode ? (
                      <Check className="h-3.5 w-3.5 text-tm-accent-text" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleDownloadArtifact}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
                  aria-label="Download file"
                  title="Download file"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            {isImageMode && inspectedImage && inspectedImageDataUrl && (
              <button
                type="button"
                onClick={() =>
                  downloadImageFile(inspectedImageDataUrl, inspectedImage)
                }
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
                aria-label="Download image"
                title="Download image"
              >
                <Download className="h-3.5 w-3.5" />
              </button>
            )}

            {(isPreviewMode || isImageMode) && (
              <button
                type="button"
                onClick={() => setPreviewExpanded((prev) => !prev)}
                className="hidden md:inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
                aria-label={previewExpanded ? 'Restore width' : 'Expand panel'}
                title={previewExpanded ? 'Restore width' : 'Expand panel'}
              >
                {previewExpanded ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
              aria-label="Close panel"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* ALL THREADS INDEX VIEW */}
        {isThreadsListMode && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 border-b border-tm-border px-5 py-3 text-[13px] leading-relaxed text-tm-text-subtle">
              Jump directly to any branched thread in this conversation without
              scrolling the main stream.
            </div>

            <div className="flex-1 overflow-y-auto tm-scroll">
              {threadSummaries.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-8 py-12 text-center">
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-tm-border bg-tm-surface text-tm-text-subtle">
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <p className="font-display text-[14.5px] font-semibold text-tm-text">
                    No threads in this chat yet
                  </p>
                  <p className="mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-tm-text-subtle">
                    Hover over any message and click{' '}
                    <span className="font-medium text-tm-text">
                      Reply in thread
                    </span>{' '}
                    to start a focused side branch.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-tm-border" role="list">
                  {threadSummaries.map((item) => {
                    const parentExcerpt = summarizeExcerpt(
                      item.parentMessage.content,
                      item.parentMessage.image,
                      item.parentMessage.attachments
                    );
                    const lastReplyExcerpt = summarizeExcerpt(
                      item.lastReply.content,
                      item.lastReply.image,
                      item.lastReply.attachments
                    );
                    return (
                      <li
                        key={item.parentMessage.id}
                        className="group/trow relative transition-colors hover:bg-tm-hover"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenThread(item.parentMessage.id)}
                          className="block w-full px-5 py-4 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tm-accent"
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2 text-[12px]">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <span className="font-display font-semibold text-tm-accent-text tabular-nums whitespace-nowrap">
                                {item.replyCount}{' '}
                                {item.replyCount === 1 ? 'reply' : 'replies'}
                              </span>
                              <span
                                aria-hidden="true"
                                className="text-tm-border-strong"
                              >
                                ·
                              </span>
                              <span className="text-tm-text-subtle tabular-nums whitespace-nowrap">
                                {formatTimestamp(item.lastActivityAt)}
                              </span>
                            </div>
                          </div>

                          <p className="line-clamp-2 pr-8 text-[13.5px] font-medium leading-[1.5] text-tm-text">
                            {parentExcerpt || 'Thread parent message'}
                          </p>

                          {lastReplyExcerpt && (
                            <p className="mt-1.5 line-clamp-1 text-[12.5px] leading-snug text-tm-text-subtle">
                              <span className="font-medium text-tm-text-muted">
                                {item.lastReply.role === 'user'
                                  ? 'You'
                                  : 'Response'}
                                :
                              </span>{' '}
                              {lastReplyExcerpt}
                            </p>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onJumpToMessage(item.parentMessage);
                          }}
                          className="absolute right-3.5 top-3.5 inline-flex h-7 w-7 items-center justify-center rounded-md border border-transparent text-tm-text-subtle opacity-0 transition-all hover:border-tm-border hover:bg-tm-elevated hover:text-tm-text group-hover/trow:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
                          aria-label="Show parent message in main chat"
                          title="Show in main chat"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* THREAD VIEW */}
        {isThreadMode && (
          <div className="relative flex min-h-0 flex-1 flex-col">
            {!parentMessage ? (
              <div className="flex flex-1 items-center justify-center p-6 text-center text-[13.5px] text-tm-text-subtle">
                This thread is no longer available.
              </div>
            ) : (
              <>
                <div className="relative min-h-0 flex-1">
                  <div
                    ref={threadScrollRef}
                    onScroll={handleThreadScroll}
                    className="h-full overflow-y-auto px-4 py-4 tm-scroll"
                  >
                    <MessageItem
                      message={parentMessage}
                      variant="thread-parent"
                      isHighlighted={highlightedMessageId === parentMessage.id}
                      isSearchMatch={searchMatchIds?.has(parentMessage.id)}
                      isActiveSearchMatch={
                        activeSearchMatchId === parentMessage.id
                      }
                      mediaCache={imageCache}
                      onTogglePin={onTogglePin}
                      onOpenPreview={onOpenPreview}
                      onOpenImagePreview={onOpenImagePreview}
                      onOpenBillingGuide={onOpenBillingGuide}
                    />

                    <div className="my-4 flex items-center gap-3 px-1">
                      <span className="text-[12px] font-medium text-tm-text-subtle tabular-nums whitespace-nowrap">
                        {threadReplies.length === 0
                          ? 'No replies yet'
                          : `${threadReplies.length} ${
                              threadReplies.length === 1 ? 'reply' : 'replies'
                            }`}
                      </span>
                      <div className="h-px flex-1 bg-tm-border" />
                    </div>

                    {threadReplies.length === 0 ? (
                      <div className="px-2 py-4 text-[13.5px] leading-relaxed text-tm-text-subtle">
                        Explore a side question or iterate on variations here.
                        This thread stays isolated from unrelated main-chat
                        messages while keeping your pinned constraints active.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {threadReplies.map((reply) => (
                          <MessageItem
                            key={reply.id}
                            message={reply}
                            variant="thread-reply"
                            isHighlighted={highlightedMessageId === reply.id}
                            isSearchMatch={searchMatchIds?.has(reply.id)}
                            isActiveSearchMatch={
                              activeSearchMatchId === reply.id
                            }
                            isStreaming={streamingMessageId === reply.id}
                            isGeneratingImage={
                              streamingMessageId === reply.id &&
                              streamingKind === 'image'
                            }
                            mediaCache={imageCache}
                            onTogglePin={onTogglePin}
                            onPublishToMain={onPublishToMain}
                            onOpenPreview={onOpenPreview}
                            onOpenImagePreview={onOpenImagePreview}
                            onOpenBillingGuide={onOpenBillingGuide}
                          />
                        ))}
                      </div>
                    )}

                    <div ref={threadBottomRef} className="h-4" />
                  </div>

                  {showThreadScrollDown && (
                    <button
                      type="button"
                      onClick={scrollThreadToBottom}
                      aria-label="Scroll to latest thread reply"
                      title="Jump to bottom"
                      className="tm-shadow-popover absolute bottom-3 left-1/2 z-20 inline-flex h-8.5 w-8.5 -translate-x-1/2 items-center justify-center rounded-full border border-tm-border bg-tm-elevated/95 text-tm-text-muted backdrop-blur-sm transition-all duration-150 hover:border-tm-border-strong hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="shrink-0 space-y-2.5 border-t border-tm-border bg-tm-surface p-4">
                  {(threadError || summarizeError) && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-tm-danger-border bg-tm-danger-bg px-3 py-2 text-[12.5px] text-tm-danger"
                    >
                      <span>{threadError || summarizeError}</span>
                      {onOpenBillingGuide &&
                        /billing|paid plan/i.test(
                          threadError || summarizeError || ''
                        ) && (
                          <button
                            type="button"
                            onClick={onOpenBillingGuide}
                            className="shrink-0 font-medium underline underline-offset-2 transition-opacity hover:opacity-80"
                          >
                            Add paid plan →
                          </button>
                        )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={onSummarizeThread}
                    disabled={
                      isSummarizing ||
                      isThreadStreaming ||
                      threadReplies.length === 0
                    }
                    className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-tm-border bg-tm-elevated px-3 text-[13px] font-medium text-tm-text transition-colors hover:border-tm-accent-border hover:bg-tm-accent-soft hover:text-tm-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
                  >
                    {isSummarizing ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-tm-accent-text" />
                        <span>Summarizing thread…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5 text-tm-accent-text" />
                        <span>Summarize &amp; post to main chat</span>
                      </>
                    )}
                  </button>

                  <Composer
                    placeholder={
                      composerMode === 'image'
                        ? 'Describe an image or variation…'
                        : composerMode === 'build'
                          ? 'Describe code to build in this thread…'
                          : 'Reply in thread'
                    }
                    onSend={onSendThreadMessage}
                    isStreaming={isThreadStreaming}
                    onStop={onStopStreaming}
                    disabled={isSummarizing}
                    autoFocusKey={
                      disableThreadAutoFocus ? null : parentMessage.id
                    }
                    mode={composerMode}
                    onChangeMode={onChangeComposerMode}
                    aspectRatio={aspectRatio}
                    onChangeAspectRatio={onChangeAspectRatio}
                    selectedModel={selectedModel}
                    onChangeModel={onChangeModel}
                    thinkingEffort={thinkingEffort}
                    onChangeThinkingEffort={onChangeThinkingEffort}
                    compact
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* PINNED VIEW */}
        {isPinnedMode && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="shrink-0 border-b border-tm-border px-5 py-3 text-[13px] leading-relaxed text-tm-text-subtle">
              Pinned messages are injected as active constraints for every AI
              response and image in this chat.
            </div>

            <div className="flex-1 overflow-y-auto tm-scroll">
              {pinnedMessages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-8 py-12 text-center">
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-tm-border bg-tm-surface text-tm-text-subtle">
                    <Pin className="h-4 w-4" />
                  </div>
                  <p className="font-display text-[14.5px] font-semibold text-tm-text">
                    No pinned context yet
                  </p>
                  <p className="mt-1.5 max-w-[260px] text-[13px] leading-relaxed text-tm-text-subtle">
                    Hover over any message in the main chat or a thread and
                    click <span className="font-medium text-tm-text">Pin</span>{' '}
                    to keep key decisions active.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-tm-border" role="list">
                  {pinnedMessages.map((msg) => {
                    const isUser = msg.role === 'user';
                    const isFromThread = msg.parentId !== null;
                    return (
                      <li
                        key={msg.id}
                        className="px-5 py-4 transition-colors hover:bg-tm-hover"
                      >
                        <div className="mb-1.5 flex items-center gap-2 text-[12px]">
                          <span
                            className={`font-display font-semibold ${
                              isUser ? 'text-tm-text' : 'text-tm-accent-text'
                            }`}
                          >
                            {isUser ? 'You' : 'Response'}
                          </span>
                          <span aria-hidden="true" className="text-tm-border-strong">
                            ·
                          </span>
                          <span className="text-tm-text-subtle tabular-nums">
                            {formatTimestamp(msg.createdAt)}
                          </span>
                          {isFromThread && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-tm-border-strong"
                              >
                                ·
                              </span>
                              <span className="text-tm-text-muted">In thread</span>
                            </>
                          )}
                        </div>

                        <p className="line-clamp-4 whitespace-pre-line text-[13.5px] leading-[1.58] text-tm-text-muted">
                          {summarizeExcerpt(
                            msg.content,
                            msg.image,
                            msg.attachments
                          )}
                        </p>

                        <div className="mt-3 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onJumpToMessage(msg)}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-tm-border bg-tm-elevated px-2.5 text-[12px] font-medium text-tm-text transition-colors hover:border-tm-accent-border hover:bg-tm-accent-soft hover:text-tm-accent-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap"
                          >
                            <span>Jump</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onTogglePin(msg.id)}
                            className="inline-flex h-7 items-center gap-1.5 rounded-md border border-tm-border bg-tm-elevated px-2.5 text-[12px] font-medium text-tm-text-muted transition-colors hover:border-tm-border-strong hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap"
                          >
                            <PinOff className="h-3.5 w-3.5 text-tm-text-subtle" />
                            <span>Unpin</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        )}

        {/* LIVE CODE PREVIEW VIEW */}
        {isPreviewMode && previewArtifact && (
          <div className="flex min-h-0 flex-1 flex-col">
            {previewTab === 'preview' ? (
              <div className="relative min-h-0 flex-1 bg-white">
                <iframe
                  key={`${panelState.messageId}-${previewReloadKey}`}
                  title={previewArtifact.title}
                  sandbox="allow-scripts allow-forms allow-modals"
                  srcDoc={sandboxedSrcDoc}
                  className={`h-full w-full border-0 bg-white ${
                    isResizing ? 'pointer-events-none' : ''
                  }`}
                />
              </div>
            ) : (
              <div className="flex-1 overflow-auto bg-slate-950 p-4 tm-scroll">
                <pre className="font-mono text-[12.5px] leading-[1.65] text-slate-100 whitespace-pre">
                  <code>{previewArtifact.code}</code>
                </pre>
              </div>
            )}

            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-tm-border bg-tm-surface px-4 py-2 text-[12px] text-tm-text-subtle">
              <span className="truncate">
                Sandboxed preview · Send a follow-up to refine this build
              </span>
              <span className="shrink-0 font-mono text-[11px] uppercase">
                {previewArtifact.language}
              </span>
            </div>
          </div>
        )}

        {/* IMAGE INSPECTOR VIEW */}
        {isImageMode && inspectedImage && (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex flex-1 items-center justify-center overflow-auto bg-tm-surface p-5 tm-scroll">
              {inspectedImageDataUrl ? (
                <img
                  src={inspectedImageDataUrl}
                  alt={inspectedImage.prompt}
                  referrerPolicy="no-referrer"
                  className="max-h-full max-w-full rounded-xl border border-tm-border object-contain shadow-sm"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-[13.5px] text-tm-text-subtle">
                  <ImageIcon className="h-5 w-5" />
                  <span>Image unavailable in this browser session</span>
                </div>
              )}
            </div>

            <div className="shrink-0 space-y-2 border-t border-tm-border bg-tm-bg px-5 py-3.5 text-[12.5px]">
              <p className="line-clamp-3 text-tm-text">{inspectedImage.prompt}</p>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-tm-text-subtle">
                <span className="font-medium text-tm-text-muted">
                  {inspectedImage.usedFallback
                    ? 'Free-tier vector fallback'
                    : 'Nano Banana (gemini-3.1-flash-lite-image)'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{inspectedImage.aspectRatio}</span>
                {!inspectedImage.usedFallback && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Send an Image prompt to edit this visual</span>
                  </>
                )}
              </div>
              {inspectedImage.usedFallback && inspectedImage.fallbackReason && (
                <p className="text-[12px] text-tm-text-subtle">
                  {inspectedImage.fallbackReason}
                  {onOpenBillingGuide && (
                    <>
                      {' '}
                      <button
                        type="button"
                        onClick={onOpenBillingGuide}
                        className="font-medium text-tm-accent-text hover:underline whitespace-nowrap"
                      >
                        Add paid plan →
                      </button>
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
