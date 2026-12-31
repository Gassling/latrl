export type ArtifactKind = 'html' | 'svg' | 'react';

export interface PreviewArtifact {
  language: string;
  kind: ArtifactKind;
  title: string;
  code: string;
}

const PREVIEWABLE_MAP: Record<string, ArtifactKind> = {
  html: 'html',
  htm: 'html',
  'html-preview': 'html',
  svg: 'svg',
  jsx: 'react',
  tsx: 'react',
  react: 'react',
};

export function getArtifactKind(language: string): ArtifactKind | null {
  const normalized = language.trim().toLowerCase();
  return PREVIEWABLE_MAP[normalized] ?? null;
}

export function deriveArtifactTitle(code: string, kind: ArtifactKind): string {
  if (kind === 'html') {
    const titleMatch = code.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleMatch?.[1]?.trim()) {
      return titleMatch[1].trim().slice(0, 48);
    }
    const h1Match = code.match(/<h1[^>]*>([^<]+)<\/h1>/i);
    if (h1Match?.[1]?.trim()) {
      return h1Match[1].trim().slice(0, 48);
    }
    return 'Interactive preview';
  }
  if (kind === 'svg') {
    const titleMatch = code.match(/<title[^>]*>([^<]+)<\/title>/i);
    if (titleMatch?.[1]?.trim()) {
      return titleMatch[1].trim().slice(0, 48);
    }
    return 'SVG graphic';
  }
  const fnMatch = code.match(
    /(?:export\s+default\s+)?function\s+([A-Z][A-Za-z0-9_]*)/
  );
  if (fnMatch?.[1]) {
    return `${fnMatch[1]} preview`;
  }
  return 'React preview';
}

export function createPreviewArtifact(
  language: string,
  code: string
): PreviewArtifact | null {
  const kind = getArtifactKind(language);
  if (!kind) return null;
  const trimmed = code.trim();
  if (!trimmed) return null;
  return {
    language: language.trim().toLowerCase(),
    kind,
    title: deriveArtifactTitle(trimmed, kind),
    code: trimmed,
  };
}

export function extractPreviewArtifacts(markdown: string): PreviewArtifact[] {
  const results: PreviewArtifact[] = [];
  const fenceRegex = /```([\w-]+)?\s*\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(markdown)) !== null) {
    const lang = match[1] ?? '';
    const body = match[2] ?? '';
    const artifact = createPreviewArtifact(lang, body);
    if (artifact) {
      results.push(artifact);
    }
  }

  return results;
}

const ERROR_OVERLAY_SCRIPT = `<script>
(function() {
  function showPreviewError(msg) {
    var existing = document.getElementById('__tm_preview_err');
    if (!existing) {
      existing = document.createElement('div');
      existing.id = '__tm_preview_err';
      existing.style.cssText = 'position:fixed;bottom:12px;left:12px;right:12px;z-index:2147483647;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:10px;padding:10px 14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.5;box-shadow:0 8px 24px rgba(0,0,0,0.12);white-space:pre-wrap;word-break:break-word;';
      document.body ? document.body.appendChild(existing) : document.documentElement.appendChild(existing);
    }
    existing.textContent = 'Preview error: ' + msg;
  }
  window.addEventListener('error', function(e) {
    showPreviewError(e.message || String(e.error || 'Unknown error'));
  });
  window.addEventListener('unhandledrejection', function(e) {
    showPreviewError(e.reason && e.reason.message ? e.reason.message : String(e.reason || 'Promise rejected'));
  });
})();
</script>`;

export function buildSandboxedSrcDoc(artifact: PreviewArtifact): string {
  if (artifact.kind === 'html') {
    const hasDocRoot = /<html[\s>]/i.test(artifact.code);
    if (hasDocRoot) {
      if (/<head[\s>]/i.test(artifact.code)) {
        return artifact.code.replace(
          /<head([^>]*)>/i,
          `<head$1>${ERROR_OVERLAY_SCRIPT}`
        );
      }
      return artifact.code.replace(
        /<html([^>]*)>/i,
        `<html$1><head>${ERROR_OVERLAY_SCRIPT}</head>`
      );
    }

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { margin: 0; padding: 20px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #ffffff; }
  </style>
  ${ERROR_OVERLAY_SCRIPT}
</head>
<body>
  ${artifact.code}
</body>
</html>`;
  }

  if (artifact.kind === 'svg') {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <style>
    html, body { height: 100%; margin: 0; }
    body { display: flex; align-items: center; justify-content: center; padding: 24px; box-sizing: border-box; background: #f8fafc; }
    svg { max-width: 100%; max-height: 100%; height: auto; }
  </style>
</head>
<body>
  ${artifact.code}
</body>
</html>`;
  }

  // React JSX/TSX single-file runner
  const transformedSource = artifact.code
    .replace(/^\s*import\s+[^;]+from\s+['"]react['"];?\s*$/gm, '')
    .replace(/^\s*import\s+[^;]+from\s+['"]react-dom(?:\/client)?['"];?\s*$/gm, '')
    .replace(/export\s+default\s+function\s+([A-Za-z0-9_]+)/, 'function $1\nconst __DefaultExport = $1;')
    .replace(/export\s+default\s+/, 'const __DefaultExport = ')
    .replace(/export\s+(const|function|class)\s+/g, '$1 ');

  const safeJsonCode = JSON.stringify(transformedSource).replace(
    /<\/script/gi,
    '<\\/script'
  );

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="https://cdn.tailwindcss.com"></script>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>
  <script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>
  <style>
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; background: #ffffff; }
  </style>
  ${ERROR_OVERLAY_SCRIPT}
</head>
<body>
  <div id="root"></div>
  <script>
    (function() {
      const { useState, useEffect, useMemo, useRef, useCallback, useReducer, useContext, createContext, Fragment } = React;
      window.useState = useState;
      window.useEffect = useEffect;
      window.useMemo = useMemo;
      window.useRef = useRef;
      window.useCallback = useCallback;
      window.useReducer = useReducer;
      window.useContext = useContext;
      window.createContext = createContext;
      window.Fragment = Fragment;
      try {
        const rawSource = ${safeJsonCode};
        const compiled = Babel.transform(rawSource, {
          presets: ['react', 'typescript'],
          filename: 'preview.tsx'
        }).code;
        const factory = new Function('React', 'useState', 'useEffect', 'useMemo', 'useRef', 'useCallback', 'useReducer', 'useContext', 'createContext', 'Fragment', compiled + '\\nreturn typeof __DefaultExport !== "undefined" ? __DefaultExport : (typeof App !== "undefined" ? App : null);');
        const RootComp = factory(React, useState, useEffect, useMemo, useRef, useCallback, useReducer, useContext, createContext, Fragment);
        if (!RootComp) {
          throw new Error('Export a default component or define function App() to preview.');
        }
        ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(RootComp));
      } catch (err) {
        const el = document.getElementById('root');
        el.innerHTML = '<div style="margin:20px;padding:14px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-family:monospace;font-size:12.5px;white-space:pre-wrap;">' + (err && err.message ? err.message : String(err)) + '</div>';
      }
    })();
  </script>
</body>
</html>`;
}
