import { AttachmentKind, MessageAttachment } from '../types/threadmind';

export const MAX_ATTACHMENTS_PER_MESSAGE = 5;
export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_TEXT_CHARS = 120_000;

export const ACCEPTED_FILE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
  '.txt',
  '.md',
  '.csv',
  '.json',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.py',
  '.html',
  '.css',
  '.sql',
  '.xml',
  '.yml',
  '.yaml',
  '.sh',
  '.log',
].join(',');

export interface PendingAttachment extends MessageAttachment {
  /** Data URL for image/pdf, or raw UTF-8 text content for text/code files */
  payload: string;
}

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'json',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'py',
  'rb',
  'go',
  'rs',
  'java',
  'kt',
  'c',
  'cpp',
  'h',
  'cs',
  'php',
  'html',
  'htm',
  'css',
  'scss',
  'svg',
  'sql',
  'xml',
  'yml',
  'yaml',
  'toml',
  'ini',
  'sh',
  'bash',
  'zsh',
  'log',
  'env',
]);

function generateAttachmentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `att-${crypto.randomUUID()}`;
  }
  return `att-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function detectAttachmentKind(file: File): AttachmentKind | null {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/webp' ||
    mime === 'image/gif'
  ) {
    return 'image';
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return 'pdf';
  }
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/typescript' ||
    TEXT_EXTENSIONS.has(ext)
  ) {
    return 'text';
  }
  return null;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(`Unable to read "${file.name}".`));
      }
    };
    reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

export async function readFilesAsPendingAttachments(
  files: File[],
  existingCount: number
): Promise<{ attachments: PendingAttachment[]; errors: string[] }> {
  const attachments: PendingAttachment[] = [];
  const errors: string[] = [];

  for (const file of files) {
    if (existingCount + attachments.length >= MAX_ATTACHMENTS_PER_MESSAGE) {
      errors.push(
        `You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`
      );
      break;
    }

    if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
      errors.push(`"${file.name}" exceeds the 10 MB limit.`);
      continue;
    }

    const kind = detectAttachmentKind(file);
    if (!kind) {
      errors.push(
        `"${file.name}" is not a supported file type (use images, PDFs, or text/code files).`
      );
      continue;
    }

    try {
      let payload: string;
      let mimeType = file.type;

      if (kind === 'text') {
        const rawText = await file.text();
        payload =
          rawText.length > MAX_TEXT_CHARS
            ? `${rawText.slice(0, MAX_TEXT_CHARS)}\n\n[Truncated for length]`
            : rawText;
        mimeType = mimeType || 'text/plain';
      } else {
        payload = await readFileAsDataUrl(file);
        if (kind === 'pdf') {
          mimeType = 'application/pdf';
        }
      }

      attachments.push({
        id: generateAttachmentId(),
        name: file.name,
        mimeType,
        size: file.size,
        kind,
        payload,
      });
    } catch (err) {
      errors.push(
        err instanceof Error ? err.message : `Could not read "${file.name}".`
      );
    }
  }

  return { attachments, errors };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function extractBase64FromDataUrl(dataUrl: string): string | null {
  const idx = dataUrl.indexOf(',');
  if (idx === -1) return null;
  return dataUrl.slice(idx + 1);
}
