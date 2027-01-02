import {
  ArrowRight,
  ArrowUpLeft,
  Check,
  Copy,
  CornerDownRight,
  Download,
  FileText,
  Image as ImageIcon,
  Maximize2,
  MessageSquare,
  Pin,
  PinOff,
  Play,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { EFFORT_DETAILS, getModelDisplayName } from '../types/models';
import {
  Message,
  MessageAttachment,
  MessageImage,
} from '../types/threadmind';
import {
  extractPreviewArtifacts,
  PreviewArtifact,
} from '../utils/artifacts';
import { formatFileSize } from '../utils/attachments';
import { MarkdownRenderer } from './MarkdownRenderer';

function downloadDataUrl(dataUrl: string, image: MessageImage) {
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

interface MessageItemProps {
  message: Message;
  variant: 'main' | 'thread-parent' | 'thread-reply';
  replyCount?: number;
  isThreadActive?: boolean;
  isPreviewActive?: boolean;
  isHighlighted?: boolean;
  isSearchMatch?: boolean;
  isActiveSearchMatch?: boolean;
  isStreaming?: boolean;
  isGeneratingImage?: boolean;
  mediaCache?: Record<string, string>;
  onReplyInThread?: (messageId: string) => void;
  onTogglePin: (messageId: string) => void;
  onOpenSourceThread?: (threadParentId: string) => void;
  onPublishToMain?: (message: Message) => void;
  onOpenPreview?: (messageId: string, artifact: PreviewArtifact) => void;
  onOpenImagePreview?: (messageId: string, image: MessageImage) => void;
  onOpenBillingGuide?: () => void;
}

export function MessageItem({
  message,
  variant,
  replyCount = 0,
  isThreadActive = false,
  isPreviewActive = false,
  isHighlighted = false,
  isSearchMatch = false,
  isActiveSearchMatch = false,
  isStreaming = false,
  isGeneratingImage = false,
  mediaCache = {},
  onReplyInThread,
  onTogglePin,
  onOpenSourceThread,
  onPublishToMain,
  onOpenPreview,
  onOpenImagePreview,
  onOpenBillingGuide,
}: MessageItemProps) {
  const [justPublished, setJustPublished] = useState(false);
  const [copiedMessage, setCopiedMessage] = useState(false);

  const isUser = message.role === 'user';
  const isCompact = variant !== 'main';
  const imageDataUrl = message.image ? mediaCache[message.image.id] : undefined;
  const attachments = message.attachments ?? [];

  const artifacts = useMemo(() => {
    if (isUser || !message.content) return [];
    return extractPreviewArtifacts(message.content);
  }, [isUser, message.content]);

  const primaryArtifact = artifacts[artifacts.length - 1] ?? null;

  const canCopyMessage = message.content.trim().length > 0;

  const handleCopyMessage = async () => {
    if (!canCopyMessage) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedMessage(true);
      window.setTimeout(() => setCopiedMessage(false), 1600);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = message.content;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopiedMessage(true);
        window.setTimeout(() => setCopiedMessage(false), 1600);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  const handlePublish = () => {
    if (!onPublishToMain) return;
    onPublishToMain(message);
    setJustPublished(true);
    window.setTimeout(() => setJustPublished(false), 1800);
  };

  const handleInspectAttachmentImage = (att: MessageAttachment) => {
    if (!onOpenImagePreview) return;
    onOpenImagePreview(message.id, {
      id: att.id,
      mimeType: att.mimeType,
      aspectRatio: '1:1',
      prompt: att.name,
    });
  };

  const showAssistantModelMeta =
    !isUser && !isStreaming && !isGeneratingImage && !message.image && Boolean(message.model);

  const assistantModelLabel = showAssistantModelMeta
    ? message.effort
      ? `${getModelDisplayName(message.model)} · ${EFFORT_DETAILS[message.effort]?.shortLabel ?? message.effort}`
      : getModelDisplayName(message.model)
    : null;

  const hasFooterMeta =
    message.isPinned ||
    Boolean(message.sourceThreadId && onOpenSourceThread) ||
    (variant === 'main' && replyCount > 0 && Boolean(onReplyInThread)) ||
    Boolean(!isStreaming && primaryArtifact && onOpenPreview) ||
    Boolean(assistantModelLabel);

  const sourceLabel =
    message.sourceKind === 'published'
      ? 'Published from thread'
      : 'Summary from thread';

  return (
    <article
      id={`msg-${message.id}`}
      data-message-id={message.id}
      className={`group relative rounded-xl transition-colors duration-150 ${
        variant === 'main'
          ? 'px-4 pt-3.5 pb-4 sm:px-5 hover:bg-tm-hover'
          : variant === 'thread-parent'
            ? 'px-3.5 pt-3.5 pb-4 bg-tm-surface border border-tm-border hover:bg-tm-hover'
            : 'px-3 pt-3 pb-4 hover:bg-tm-hover'
      } ${
        isActiveSearchMatch
          ? 'bg-tm-accent-soft/45 ring-1 ring-tm-accent'
          : isSearchMatch
            ? 'bg-tm-accent-soft/20 ring-1 ring-tm-accent-border'
            : ''
      } ${isHighlighted ? 'animate-jump-highlight' : ''}`}
    >
      {/* Message Content: Right-aligned bubble for User, plain left-aligned prose/media for Assistant */}
      {isUser ? (
        <div className="flex flex-col items-end">
          <div
            className={`rounded-2xl rounded-br-md border border-tm-border bg-tm-bubble px-4 py-2.5 text-tm-text shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors duration-150 group-hover:border-tm-border-strong group-hover:bg-tm-bubble-hover ${
              isCompact ? 'max-w-[90%]' : 'max-w-[82%] sm:max-w-[76%]'
            }`}
          >
            {/* User-attached Images & Files */}
            {attachments.length > 0 && (
              <div
                className={`flex flex-wrap justify-end gap-2 ${
                  message.content ? 'mb-2.5' : ''
                }`}
              >
                {attachments.map((att) => {
                  const dataUrl = mediaCache[att.id];
                  if (att.kind === 'image') {
                    return (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => handleInspectAttachmentImage(att)}
                        className="group/attimg relative overflow-hidden rounded-lg border border-tm-border bg-tm-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent"
                        aria-label={`Inspect attached image ${att.name}`}
                      >
                        {dataUrl ? (
                          <img
                            src={dataUrl}
                            alt={att.name}
                            referrerPolicy="no-referrer"
                            className="block max-h-44 max-w-[220px] object-cover"
                          />
                        ) : (
                          <div className="flex h-20 w-28 items-center justify-center gap-1.5 px-2 text-[11.5px] text-tm-text-subtle">
                            <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{att.name}</span>
                          </div>
                        )}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={att.id}
                      className="flex max-w-[240px] items-center gap-2 rounded-lg border border-tm-border bg-tm-elevated px-2.5 py-1.5 text-left"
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
                    </div>
                  );
                })}
              </div>
            )}

            {message.content && (
              <MarkdownRenderer content={message.content} compact={isCompact} />
            )}
          </div>

          {hasFooterMeta && (
            <div className="mt-2 flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
              {message.isPinned && (
                <span className="inline-flex items-center gap-1 text-[12px] font-medium text-tm-accent-text whitespace-nowrap">
                  <Pin className="h-3 w-3" />
                  <span>Pinned</span>
                </span>
              )}

              {message.sourceThreadId && onOpenSourceThread && (
                <button
                  type="button"
                  onClick={() => onOpenSourceThread(message.sourceThreadId!)}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-tm-text-subtle transition-colors hover:text-tm-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
                >
                  <CornerDownRight className="h-3.5 w-3.5" />
                  <span>{sourceLabel}</span>
                </button>
              )}

              {variant === 'main' && replyCount > 0 && onReplyInThread && (
                <button
                  type="button"
                  onClick={() => onReplyInThread(message.id)}
                  className={`group/reply inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12.5px] font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap ${
                    isThreadActive
                      ? 'bg-tm-accent-soft text-tm-accent-text'
                      : 'text-tm-accent-text hover:bg-tm-accent-soft'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>
                    {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                  </span>
                  <ArrowRight className="h-3 w-3 opacity-0 -translate-x-0.5 transition-all duration-150 group-hover/reply:opacity-100 group-hover/reply:translate-x-0" />
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="min-w-0">
          {/* Generated Image Display */}
          {message.image && (
            <div className={message.content ? 'mb-3' : ''}>
              <div
                className={`overflow-hidden rounded-xl border border-tm-border bg-tm-surface ${
                  isCompact ? 'max-w-full' : 'max-w-[440px]'
                }`}
              >
                {imageDataUrl ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenImagePreview?.(message.id, message.image!)
                    }
                    className="group/img relative block w-full overflow-hidden bg-tm-surface text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-tm-accent"
                    aria-label="Inspect generated image"
                  >
                    <img
                      src={imageDataUrl}
                      alt={message.image.prompt}
                      referrerPolicy="no-referrer"
                      className="block max-h-[420px] w-full object-contain bg-tm-surface"
                    />
                    <span className="pointer-events-none absolute right-2.5 top-2.5 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-black/55 text-white opacity-0 transition-opacity duration-150 group-hover/img:opacity-100">
                      <Maximize2 className="h-3.5 w-3.5" />
                    </span>
                  </button>
                ) : (
                  <div className="flex h-48 w-full items-center justify-center gap-2 text-[13px] text-tm-text-subtle">
                    <ImageIcon className="h-4 w-4" />
                    <span>Image unavailable in this browser session</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-tm-border px-3 py-2 text-[12px] text-tm-text-subtle">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-medium text-tm-text-muted truncate">
                      {message.image.usedFallback
                        ? 'Vector fallback'
                        : 'Nano Banana'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {message.image.aspectRatio}
                    </span>
                  </div>

                  {imageDataUrl && (
                    <div className="flex items-center gap-2 shrink-0">
                      {onOpenImagePreview && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenImagePreview(message.id, message.image!)
                          }
                          className="font-medium text-tm-text-muted transition-colors hover:text-tm-accent-text whitespace-nowrap"
                        >
                          Inspect
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          downloadDataUrl(imageDataUrl, message.image!)
                        }
                        className="inline-flex items-center gap-1 font-medium text-tm-text-muted transition-colors hover:text-tm-accent-text whitespace-nowrap"
                      >
                        <Download className="h-3 w-3" />
                        <span>Download</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {message.image.usedFallback && message.image.fallbackReason && (
                <p className="mt-1.5 text-[12px] leading-relaxed text-tm-text-subtle">
                  {message.image.fallbackReason}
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
          )}

          {/* Prose / Streaming / Generating State */}
          {message.content ? (
            <MarkdownRenderer
              content={message.content}
              compact={isCompact}
              onOpenPreview={
                !isStreaming && onOpenPreview
                  ? (artifact) => onOpenPreview(message.id, artifact)
                  : undefined
              }
            />
          ) : isGeneratingImage ? (
            <div className="flex max-w-[360px] items-center gap-2.5 rounded-xl border border-tm-border bg-tm-surface px-4 py-5 text-[13.5px] text-tm-text-subtle">
              <ImageIcon className="h-4 w-4 animate-pulse text-tm-accent-text" />
              <span>Generating image…</span>
            </div>
          ) : isStreaming ? (
            <div className="flex items-center gap-1.5 py-1 text-[13.5px] text-tm-text-subtle">
              <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-tm-accent" />
              <span>Thinking…</span>
            </div>
          ) : null}

          {isStreaming && !isGeneratingImage && message.content && (
            <span
              aria-hidden="true"
              className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-tm-accent align-baseline"
            />
          )}

          {hasFooterMeta && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              {!isStreaming && primaryArtifact && onOpenPreview && (
                <button
                  type="button"
                  onClick={() => onOpenPreview(message.id, primaryArtifact)}
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap ${
                    isPreviewActive
                      ? 'border-tm-accent bg-tm-accent text-tm-accent-fg'
                      : 'border-tm-accent-border bg-tm-accent-soft text-tm-accent-text hover:bg-tm-accent-soft-hover'
                  }`}
                >
                  <Play className="h-3 w-3 fill-current" />
                  <span>Open preview · {primaryArtifact.title}</span>
                </button>
              )}

              {variant === 'main' && replyCount > 0 && onReplyInThread && (
                <button
                  type="button"
                  onClick={() => onReplyInThread(message.id)}
                  className={`group/reply inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 -ml-2 text-[12.5px] font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap ${
                    isThreadActive
                      ? 'bg-tm-accent-soft text-tm-accent-text'
                      : 'text-tm-accent-text hover:bg-tm-accent-soft'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>
                    {replyCount} {replyCount === 1 ? 'reply' : 'replies'}
                  </span>
                  <ArrowRight className="h-3 w-3 opacity-0 -translate-x-0.5 transition-all duration-150 group-hover/reply:opacity-100 group-hover/reply:translate-x-0" />
                </button>
              )}

              {message.sourceThreadId && onOpenSourceThread && (
                <button
                  type="button"
                  onClick={() => onOpenSourceThread(message.sourceThreadId!)}
                  className="inline-flex items-center gap-1.5 text-[12px] font-medium text-tm-text-subtle transition-colors hover:text-tm-accent-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
                >
                  <CornerDownRight className="h-3.5 w-3.5" />
                  <span>{sourceLabel}</span>
                </button>
              )}

              {message.isPinned && (
                <span className="inline-flex items-center gap-1 text-[12px] font-medium text-tm-accent-text whitespace-nowrap">
                  <Pin className="h-3 w-3" />
                  <span>Pinned</span>
                </span>
              )}

              {assistantModelLabel && (
                <span className="text-[12px] text-tm-text-subtle whitespace-nowrap">
                  {assistantModelLabel}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Floating crisp hover action toolbar — stays visible in viewport when message extends below the fold */}
      {!isStreaming && !isGeneratingImage && (
        <div className="mt-2 sm:pointer-events-none sm:absolute sm:inset-x-3 sm:top-2 sm:-bottom-2.5 sm:z-20 sm:mt-0 sm:flex sm:flex-col sm:items-end sm:justify-end">
          <div
            className={`tm-shadow-popover ml-auto flex w-fit items-center gap-0.5 rounded-xl border border-tm-border bg-tm-elevated/95 p-0.5 backdrop-blur-sm transition-opacity duration-150 opacity-100 sm:sticky sm:pointer-events-none sm:opacity-0 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100 sm:group-focus-within:pointer-events-auto sm:group-focus-within:opacity-100 ${
              variant === 'main' ? 'sm:bottom-6' : 'sm:bottom-3'
            }`}
          >
          {variant === 'main' && onReplyInThread && (
            <button
              type="button"
              onClick={() => onReplyInThread(message.id)}
              className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium text-tm-text-muted transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap shrink-0"
            >
              <MessageSquare className="h-3.5 w-3.5 text-tm-text-subtle" />
              <span>Reply in thread</span>
            </button>
          )}

          {variant === 'thread-reply' && onPublishToMain && (
            <button
              type="button"
              onClick={handlePublish}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap shrink-0 ${
                justPublished
                  ? 'bg-tm-accent-soft text-tm-accent-text'
                  : 'text-tm-text-muted hover:bg-tm-accent-soft hover:text-tm-accent-text'
              }`}
              title="Publish this message to the main chat"
            >
              {justPublished ? (
                <>
                  <Check className="h-3.5 w-3.5 text-tm-accent-text" />
                  <span>Published</span>
                </>
              ) : (
                <>
                  <ArrowUpLeft className="h-3.5 w-3.5 text-tm-text-subtle" />
                  <span>Publish to main</span>
                </>
              )}
            </button>
          )}

          {canCopyMessage && (
            <button
              type="button"
              onClick={handleCopyMessage}
              className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap shrink-0 ${
                copiedMessage
                  ? 'bg-tm-accent-soft text-tm-accent-text'
                  : 'text-tm-text-muted hover:bg-tm-hover hover:text-tm-text'
              }`}
              title="Copy message"
              aria-label="Copy message"
            >
              {copiedMessage ? (
                <>
                  <Check className="h-3.5 w-3.5 text-tm-accent-text" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-tm-text-subtle" />
                  <span>Copy</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onTogglePin(message.id)}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent whitespace-nowrap shrink-0 ${
              message.isPinned
                ? 'bg-tm-accent-soft text-tm-accent-text hover:bg-tm-accent-soft-hover'
                : 'text-tm-text-muted hover:bg-tm-hover hover:text-tm-text'
            }`}
          >
            {message.isPinned ? (
              <>
                <PinOff className="h-3.5 w-3.5" />
                <span>Unpin</span>
              </>
            ) : (
              <>
                <Pin className="h-3.5 w-3.5 text-tm-text-subtle" />
                <span>Pin</span>
              </>
            )}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
