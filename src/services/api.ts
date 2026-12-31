import { ThinkingEffort } from '../types/models';
import { AttachmentKind, DEFAULT_MODEL, MessageRole } from '../types/threadmind';

export interface ContextAttachment {
  name: string;
  mimeType: string;
  kind: AttachmentKind;
  data: string;
}

export interface ContextTurn {
  role: MessageRole;
  content: string;
  attachments?: ContextAttachment[];
}

export interface StreamedImagePayload extends GenerateImageResponse {
  prompt: string;
}

export interface StreamChatParams {
  model?: string;
  thinkingLevel?: ThinkingEffort;
  pinnedMessages: string[];
  messages: ContextTurn[];
  isThread: boolean;
  buildMode?: boolean;
  activeArtifactCode?: string;
  aspectRatio?: '1:1' | '16:9' | '4:3' | '3:4' | '9:16';
  hasUploadedImage?: boolean;
  referenceImage?: {
    data: string;
    mimeType: string;
  };
  signal?: AbortSignal;
  onDelta: (textChunk: string) => void;
  onImageStart?: () => void;
  onImage?: (image: StreamedImagePayload) => void;
}

export async function streamGeminiReply({
  model = DEFAULT_MODEL,
  thinkingLevel,
  pinnedMessages,
  messages,
  isThread,
  buildMode = false,
  activeArtifactCode,
  aspectRatio,
  hasUploadedImage = false,
  referenceImage,
  signal,
  onDelta,
  onImageStart,
  onImage,
}: StreamChatParams): Promise<{
  model: string;
  effort?: ThinkingEffort;
  generatedImage?: boolean;
}> {
  const response = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      thinkingLevel,
      pinnedMessages,
      messages,
      isThread,
      buildMode,
      activeArtifactCode,
      aspectRatio,
      hasUploadedImage,
      referenceImage,
    }),
    signal,
  });

  if (!response.ok) {
    let errorMessage = `Request failed with status ${response.status}`;
    try {
      const payload = (await response.json()) as { error?: string };
      if (payload?.error) {
        errorMessage = payload.error;
      }
    } catch {
      // Fallback to status message
    }
    throw new Error(errorMessage);
  }

  if (!response.body) {
    throw new Error('Streaming response body was empty.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let resolvedModel = model;
  let resolvedEffort: ThinkingEffort | undefined = thinkingLevel;
  let generatedImage = false;

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) {
        continue;
      }
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) {
        continue;
      }
      let event: {
        type?: string;
        text?: string;
        message?: string;
        model?: string;
        effort?: ThinkingEffort;
        imageDataUrl?: string;
        mimeType?: string;
        aspectRatio?: '1:1' | '16:9' | '4:3' | '3:4' | '9:16';
        caption?: string;
        prompt?: string;
        usedFallback?: boolean;
        fallbackReason?: string;
      };
      try {
        event = JSON.parse(jsonStr) as typeof event;
      } catch {
        continue;
      }

      if (event.type === 'delta' && typeof event.text === 'string') {
        onDelta(event.text);
      } else if (event.type === 'image_start') {
        onImageStart?.();
      } else if (
        event.type === 'image' &&
        typeof event.imageDataUrl === 'string'
      ) {
        generatedImage = true;
        onImage?.({
          imageDataUrl: event.imageDataUrl,
          mimeType: event.mimeType || 'image/png',
          aspectRatio: event.aspectRatio || aspectRatio || '1:1',
          caption: event.caption || '',
          prompt: event.prompt || '',
          model: event.model || 'gemini-3.1-flash-lite-image',
          usedFallback: Boolean(event.usedFallback),
          fallbackReason: event.fallbackReason,
        });
      } else if (event.type === 'done') {
        if (event.model) {
          resolvedModel = event.model;
        }
        if (event.effort) {
          resolvedEffort = event.effort;
        }
      } else if (event.type === 'error') {
        throw new Error(event.message || 'Streaming error from Gemini API.');
      }
    }
  }

  return { model: resolvedModel, effort: resolvedEffort, generatedImage };
}

export interface SummarizeThreadParams {
  model?: string;
  pinnedMessages: string[];
  threadMessages: ContextTurn[];
}

export async function summarizeThread({
  model = DEFAULT_MODEL,
  pinnedMessages,
  threadMessages,
}: SummarizeThreadParams): Promise<{ summary: string; model: string }> {
  const response = await fetch('/api/chat/summarize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, pinnedMessages, threadMessages }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    summary?: string;
    model?: string;
    error?: string;
  };

  if (!response.ok || !payload.summary) {
    throw new Error(
      payload.error || `Failed to summarize thread (status ${response.status}).`
    );
  }

  return {
    summary: payload.summary,
    model: payload.model || model,
  };
}

export interface GenerateImageParams {
  prompt: string;
  aspectRatio: '1:1' | '16:9' | '4:3' | '3:4' | '9:16';
  pinnedMessages: string[];
  recentContext: ContextTurn[];
  referenceImage?: {
    data: string;
    mimeType: string;
  };
  signal?: AbortSignal;
}

export interface GenerateImageResponse {
  imageDataUrl: string;
  mimeType: string;
  aspectRatio: '1:1' | '16:9' | '4:3' | '3:4' | '9:16';
  caption: string;
  model: string;
  usedFallback: boolean;
  fallbackReason?: string;
}

export async function generateImage({
  prompt,
  aspectRatio,
  pinnedMessages,
  recentContext,
  referenceImage,
  signal,
}: GenerateImageParams): Promise<GenerateImageResponse> {
  const response = await fetch('/api/chat/image', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      aspectRatio,
      pinnedMessages,
      recentContext,
      referenceImage,
    }),
    signal,
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<
    GenerateImageResponse & { error?: string }
  >;

  if (!response.ok || !payload.imageDataUrl) {
    throw new Error(
      payload.error || `Failed to generate image (status ${response.status}).`
    );
  }

  return {
    imageDataUrl: payload.imageDataUrl,
    mimeType: payload.mimeType || 'image/png',
    aspectRatio: payload.aspectRatio || aspectRatio,
    caption: payload.caption || '',
    model: payload.model || 'gemini-3.1-flash-lite-image',
    usedFallback: Boolean(payload.usedFallback),
    fallbackReason: payload.fallbackReason,
  };
}

export async function checkServerHealth(): Promise<{
  configured: boolean;
}> {
  try {
    const response = await fetch('/api/health');
    if (!response.ok) {
      return { configured: true };
    }
    const payload = (await response.json()) as { configured?: boolean };
    return {
      configured: payload.configured !== false,
    };
  } catch {
    return { configured: true };
  }
}

export interface UpdateStatus {
  supported: boolean;
  canApply: boolean;
  currentVersion: string;
  latestVersion: string | null;
  currentCommit: string | null;
  latestCommit: string | null;
  commitsBehind: number;
  hasUpdate: boolean;
  latestSummary: string | null;
  checkedAt: number;
  reason?: string;
}

export interface ApplyUpdateResult {
  updated: boolean;
  version: string;
  depsInstalled: boolean;
  needsServerRestart: boolean;
  preservedEnv: boolean;
}

export async function checkForAppUpdates(
  forceRefresh = false
): Promise<UpdateStatus | null> {
  try {
    const url = forceRefresh
      ? '/api/update/status?refresh=1'
      : '/api/update/status';
    const response = await fetch(url);
    if (!response.ok) return null;
    return (await response.json()) as UpdateStatus;
  } catch {
    return null;
  }
}

export async function applyAppUpdate(): Promise<ApplyUpdateResult> {
  const response = await fetch('/api/update/apply', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'LATRL-Updater',
    },
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<
    ApplyUpdateResult & { error?: string }
  >;

  if (!response.ok) {
    throw new Error(
      payload.error || `Update failed with status ${response.status}.`
    );
  }

  return {
    updated: Boolean(payload.updated),
    version: payload.version || '0.1.0-alpha',
    depsInstalled: Boolean(payload.depsInstalled),
    needsServerRestart: Boolean(payload.needsServerRestart),
    preservedEnv: Boolean(payload.preservedEnv),
  };
}

export interface DesktopShortcutStatus {
  supported: boolean;
  platform: string;
}

export interface DesktopShortcutInstallResult {
  platform: string;
  locations: string[];
  hint: string;
}

export async function getDesktopShortcutStatus(): Promise<DesktopShortcutStatus> {
  try {
    const response = await fetch('/api/desktop/status');
    if (!response.ok) return { supported: false, platform: 'unknown' };
    return (await response.json()) as DesktopShortcutStatus;
  } catch {
    return { supported: false, platform: 'unknown' };
  }
}

export async function installDesktopShortcut(): Promise<DesktopShortcutInstallResult> {
  const response = await fetch('/api/desktop/install-shortcut', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'LATRL-Desktop',
    },
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<
    DesktopShortcutInstallResult & { error?: string }
  >;

  if (!response.ok) {
    throw new Error(
      payload.error ||
        `Could not create app shortcut (status ${response.status}).`
    );
  }

  return {
    platform: payload.platform || 'unknown',
    locations: Array.isArray(payload.locations) ? payload.locations : [],
    hint: payload.hint || '',
  };
}

