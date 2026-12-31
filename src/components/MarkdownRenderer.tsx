import { Check, Copy, Play } from 'lucide-react';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  createPreviewArtifact,
  PreviewArtifact,
} from '../utils/artifacts';

interface CodeBlockProps {
  language: string;
  code: string;
  onOpenPreview?: (artifact: PreviewArtifact) => void;
}

function CodeBlock({ language, code, onOpenPreview }: CodeBlockProps) {
  const [copied, setCopied] = useState(false);
  const previewArtifact = onOpenPreview
    ? createPreviewArtifact(language, code)
    : null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = code;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-tm-code-border bg-tm-code-bg text-slate-100 shadow-[0_2px_10px_rgba(0,0,0,0.12)]">
      <div className="flex items-center justify-between gap-2 border-b border-tm-code-border bg-tm-code-header px-3.5 py-2">
        <span className="truncate font-mono text-[11.5px] text-slate-300">
          {language || 'code'}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {previewArtifact && onOpenPreview && (
            <button
              type="button"
              onClick={() => onOpenPreview(previewArtifact)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-tm-code-btn-bg px-2.5 py-0.5 text-[11.5px] font-medium text-tm-code-btn-fg transition-colors hover:bg-tm-code-btn-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
              aria-label="Open live preview"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>Preview</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
            aria-label="Copy code block"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
      </div>
      <pre className="overflow-x-auto p-4 text-[13px] leading-[1.65] tm-scroll">
        <code className="font-mono text-slate-100">{code}</code>
      </pre>
    </div>
  );
}

interface MarkdownRendererProps {
  content: string;
  compact?: boolean;
  onOpenPreview?: (artifact: PreviewArtifact) => void;
}

export function MarkdownRenderer({
  content,
  compact = false,
  onOpenPreview,
}: MarkdownRendererProps) {
  return (
    <div
      className={`text-tm-text break-words ${
        compact ? 'text-[14px] leading-[1.64]' : 'text-[15px] leading-[1.72]'
      }`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="mt-6 mb-2.5 text-[19.5px] font-semibold tracking-[-0.02em] text-tm-text first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="mt-5 mb-2 text-[17px] font-semibold tracking-[-0.015em] text-tm-text first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="mt-4 mb-1.5 text-[15px] font-semibold text-tm-text first:mt-0">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="mb-3 last:mb-0 text-tm-text">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="mb-3 list-disc space-y-1.5 pl-5 last:mb-0 marker:text-tm-text-subtle">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="mb-3 list-decimal space-y-1.5 pl-5 last:mb-0 marker:text-tm-text-subtle marker:font-medium">
              {children}
            </ol>
          ),
          li: ({ children }) => (
            <li className="pl-0.5 text-tm-text">{children}</li>
          ),
          strong: ({ children }) => (
            <strong className="font-semibold text-tm-text">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-tm-text-muted">{children}</em>
          ),
          blockquote: ({ children }) => (
            <blockquote className="my-3 rounded-lg border border-tm-border bg-tm-surface px-4 py-2.5 text-[14px] text-tm-text-muted">
              {children}
            </blockquote>
          ),
          hr: () => <hr className="my-4 border-tm-border" />,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-tm-accent-text underline decoration-current/35 underline-offset-2 transition-colors hover:decoration-current"
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="my-3.5 overflow-x-auto rounded-lg border border-tm-border">
              <table className="w-full border-collapse text-left text-[13.5px] tabular-nums">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="border-b border-tm-border bg-tm-surface text-tm-text-muted">
              {children}
            </thead>
          ),
          th: ({ children }) => (
            <th className="px-3.5 py-2 font-medium text-tm-text">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-t border-tm-border px-3.5 py-2 text-tm-text-muted">
              {children}
            </td>
          ),
          pre: ({ children }) => <>{children}</>,
          code: ({ className, children }) => {
            const match = /language-([\w-]+)/.exec(className || '');
            const text = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');
            if (isBlock) {
              return (
                <CodeBlock
                  language={match?.[1] || ''}
                  code={text}
                  onOpenPreview={onOpenPreview}
                />
              );
            }
            return (
              <code className="rounded bg-tm-inline-code-bg px-1.5 py-0.5 font-mono text-[13px] text-tm-inline-code-text">
                {children}
              </code>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
