import {
  ArrowUpRight,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Minimize2,
  Pin,
  PinOff,
  RotateCw,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { TextModelId, ThinkingEffort } from '../types/models';
import {
  ImageAspectRatio,
  Message,
  MessageAttachment,
  MessageImage,
  RightPanelState,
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
  const threadBottomRef = useRef<HTMLDivElement | null>(null);
  const [previewTab, setPreviewTab] = useState<'preview' | 'code'>('preview');
  const [previewReloadKey, setPreviewReloadKey] = useState(0);
  const [previewExpanded, setPreviewExpanded] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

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
    }
  }, [panelState.mode, threadReplies.length, highlightedMessageId]);

  if (panelState.mode === 'closed') {
    return null;
  }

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

  const desktopWidthClass =
    isPreviewMode || isImageMode
      ? previewExpanded
        ? 'md:w-[56vw] md:max-w-[820px]'
        : 'md:w-[400px] lg:w-[460px] xl:w-[540px]'
      : 'md:w-[340px] lg:w-[376px] xl:w-[420px]';

  const panelKey = isThreadMode
    ? `thread-${panelState.parentMessageId}`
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
        aria-label={
          isThreadMode
            ? 'Thread panel'
            : isPreviewMode
              ? 'Live preview panel'
              : isImageMode
                ? 'Image preview panel'
                : 'Pinned context panel'
        }
        className={`animate-panel-in fixed inset-y-0 right-0 z-40 flex h-full w-full max-w-[540px] flex-col border-l border-tm-border bg-tm-bg shadow-xl md:static md:z-auto md:max-w-none md:shrink-0 md:shadow-none ${desktopWidthClass}`}
      >
        {/* Single-purpose Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-tm-border bg-tm-bg/85 px-4 backdrop-blur-md sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate font-display text-[15px] font-semibold tracking-tight text-tm-text">
              {isThreadMode
                ? 'Thread'
                : isPreviewMode
                  ? previewArtifact?.title || 'Live preview'
                  : isImageMode
                    ? inspectedImage?.usedFallback
                      ? 'Vector illustration'
                      : 'Generated image'
                    : 'Pinned context'}
            </h2>
            {(isThreadMode || isPinnedMode) && (
              <>
                <span aria-hidden="true" className="text-tm-border-strong text-xs">
                  ·
                </span>
                <span className="text-[12.5px] text-tm-text-subtle tabular-nums whitespace-nowrap">
                  {isThreadMode
                    ? `${threadReplies.length} ${threadReplies.length === 1 ? 'reply' : 'replies'}`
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

        {/* THREAD VIEW */}
        {isThreadMode && (
          <div className="flex min-h-0 flex-1 flex-col">
            {!parentMessage ? (
              <div className="flex flex-1 items-center justify-center p-6 text-center text-[13.5px] text-tm-text-subtle">
                This thread is no longer available.
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto px-4 py-4 tm-scroll">
                  <MessageItem
                    message={parentMessage}
                    variant="thread-parent"
                    isHighlighted={highlightedMessageId === parentMessage.id}
                    isSearchMatch={searchMatchIds?.has(parentMessage.id)}
                    isActiveSearchMatch={activeSearchMatchId === parentMessage.id}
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
                          isActiveSearchMatch={activeSearchMatchId === reply.id}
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
                          : 'Reply in thread…'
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
                  className="h-full w-full border-0 bg-white"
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
