import type { PreviewArtifact } from '../utils/artifacts';
import type { ThinkingEffort } from './models';

export type MessageRole = 'user' | 'assistant';

export type ImageAspectRatio = '1:1' | '16:9' | '4:3' | '3:4' | '9:16';

export interface MessageImage {
  id: string;
  mimeType: string;
  aspectRatio: ImageAspectRatio;
  prompt: string;
  usedFallback?: boolean;
  fallbackReason?: string;
}

export type AttachmentKind = 'image' | 'pdf' | 'text';

export interface MessageAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  kind: AttachmentKind;
}

export interface Chat {
  id: string;
  title: string;
  createdAt: number;
}

export interface Message {
  id: string;
  chatId: string;
  parentId: string | null;
  role: MessageRole;
  content: string;
  image?: MessageImage;
  attachments?: MessageAttachment[];
  isPinned: boolean;
  sourceThreadId?: string;
  sourceKind?: 'summary' | 'published';
  model: string;
  effort?: ThinkingEffort;
  createdAt: number;
}

export interface ThreadSummary {
  parentMessage: Message;
  replyCount: number;
  lastReply: Message;
  lastActivityAt: number;
}

export type RightPanelState =
  | { mode: 'closed' }
  | { mode: 'threads' }
  | { mode: 'thread'; parentMessageId: string }
  | { mode: 'pinned' }
  | { mode: 'preview'; messageId: string; artifact: PreviewArtifact }
  | { mode: 'image'; messageId: string; image: MessageImage };

export const DEFAULT_MODEL = 'gemini-helium';
export const IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
