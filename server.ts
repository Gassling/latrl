import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_MODEL = 'gemini-helium';
const FALLBACK_TEXT_MODEL = 'gemini-3.5-flash-lite';
const IMAGE_MODEL = 'gemini-3.1-flash-lite-image';

type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

const MODEL_THINKING_SUPPORT: Record<
  string,
  { supported: Set<ThinkingLevel>; defaultLevel: ThinkingLevel }
> = {
  'gemini-helium': {
    supported: new Set<ThinkingLevel>(['minimal', 'low', 'medium', 'high']),
    defaultLevel: 'low',
  },
  'gemini-4-neon': {
    supported: new Set<ThinkingLevel>(['low', 'medium', 'high']),
    defaultLevel: 'medium',
  },
  'gemini-4-carbon': {
    supported: new Set<ThinkingLevel>(['low', 'medium', 'high']),
    defaultLevel: 'medium',
  },
  'gemini-3.5-flash-lite': {
    supported: new Set<ThinkingLevel>(['minimal', 'low', 'medium', 'high']),
    defaultLevel: 'minimal',
  },
};

const ALLOWED_MODELS = new Set(Object.keys(MODEL_THINKING_SUPPORT));
const ALLOWED_ASPECT_RATIOS = new Set(['1:1', '16:9', '4:3', '3:4', '9:16']);

interface ContextAttachment {
  name: string;
  mimeType: string;
  kind: 'image' | 'pdf' | 'text';
  data: string;
}

interface ContextMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: ContextAttachment[];
}

interface ChatStreamBody {
  model?: string;
  thinkingLevel?: string;
  pinnedMessages?: string[];
  messages?: ContextMessage[];
  isThread?: boolean;
  buildMode?: boolean;
  activeArtifactCode?: string;
}

interface SummarizeBody {
  model?: string;
  pinnedMessages?: string[];
  threadMessages?: ContextMessage[];
}

interface ImageGenerateBody {
  prompt?: string;
  aspectRatio?: string;
  pinnedMessages?: string[];
  recentContext?: ContextMessage[];
  referenceImage?: {
    data: string;
    mimeType: string;
  };
}

function hasConfiguredApiKey(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Run "npm run setup" or add GEMINI_API_KEY to your .env file (see README.md), then restart the app.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function resolveModel(requested?: string): string {
  if (requested && ALLOWED_MODELS.has(requested)) {
    return requested;
  }
  return DEFAULT_MODEL;
}

function resolveThinkingLevel(
  model: string,
  requested?: string
): ThinkingLevel {
  const config = MODEL_THINKING_SUPPORT[model] ?? MODEL_THINKING_SUPPORT[DEFAULT_MODEL];
  if (
    requested &&
    (requested === 'minimal' ||
      requested === 'low' ||
      requested === 'medium' ||
      requested === 'high') &&
    config.supported.has(requested)
  ) {
    return requested;
  }
  return config.defaultLevel;
}

function buildSystemInstruction(
  pinnedMessages: string[],
  isThread: boolean,
  options?: { buildMode?: boolean; activeArtifactCode?: string }
): string {
  const baseLines = [
    'You are LATRL, a focused thinking workspace assistant.',
    'Give clear, thoughtful, well-structured answers using clean Markdown (headings, concise lists, and fenced code blocks with language tags when showing code).',
  ];

  if (isThread) {
    baseLines.push(
      'You are replying inside a focused side thread branched from a specific parent message. Stay tightly scoped to this thread while honoring any active pinned context.'
    );
  }

  if (options?.buildMode) {
    baseLines.push(
      [
        'BUILD / LIVE PREVIEW MODE IS ACTIVE:',
        'When the user asks you to build, design, or modify an interactive UI, app, game, chart, or visual component, output a COMPLETE, self-contained, immediately runnable single-file HTML document inside ONE fenced ```html code block starting with <!doctype html>.',
        'Include clean inline <style> and <script> (you may load Tailwind CSS via <script src="https://cdn.tailwindcss.com"></script> if helpful, or write clean modern CSS). Ensure all buttons, controls, and state work reliably without external API keys or broken image URLs.',
        'Keep surrounding commentary brief (1–2 sentences) so the live preview renders quickly.',
      ].join(' ')
    );
  }

  const artifactCode = options?.activeArtifactCode?.trim();
  if (artifactCode) {
    baseLines.push(
      `The user currently has the following live preview code open in the preview panel. If their request modifies, fixes, or extends this build, apply their changes and return the complete updated runnable single-file HTML document inside a single \`\`\`html code block:\n\n\`\`\`html\n${artifactCode.slice(0, 24000)}\n\`\`\``
    );
  }

  const cleanPins = pinnedMessages
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0);

  if (cleanPins.length > 0) {
    const formattedPins = cleanPins.map((pin) => `- ${pin}`).join('\n');
    baseLines.push(
      `The user has pinned the following key decisions and context for this chat. Treat them as active constraints and reference them when relevant:\n\n${formattedPins}`
    );
  }

  return baseLines.join('\n\n');
}

type InteractionContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type: string; data: string }
  | { type: 'document'; mime_type: string; data: string };

type InteractionStep =
  | { type: 'user_input'; content: Array<InteractionContentBlock> }
  | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> };

function buildMessageContentBlocks(msg: ContextMessage): InteractionContentBlock[] {
  const blocks: InteractionContentBlock[] = [];
  const attachments = Array.isArray(msg.attachments) ? msg.attachments : [];

  for (const att of attachments) {
    if (!att || typeof att.data !== 'string' || att.data.length === 0) continue;
    if (att.kind === 'image' && typeof att.mimeType === 'string' && att.mimeType.startsWith('image/')) {
      blocks.push({
        type: 'image',
        mime_type: att.mimeType,
        data: att.data,
      });
    } else if (att.kind === 'pdf') {
      blocks.push({
        type: 'document',
        mime_type: 'application/pdf',
        data: att.data,
      });
    } else if (att.kind === 'text') {
      const safeName = typeof att.name === 'string' ? att.name.slice(0, 120) : 'attachment.txt';
      blocks.push({
        type: 'text',
        text: `Attached file "${safeName}":\n\`\`\`\n${att.data.slice(0, 120000)}\n\`\`\``,
      });
    }
  }

  const trimmed = typeof msg.content === 'string' ? msg.content.trim() : '';
  if (trimmed.length > 0) {
    blocks.push({ type: 'text', text: trimmed });
  } else if (blocks.length > 0 && msg.role === 'user') {
    blocks.push({
      type: 'text',
      text: 'Please analyze and respond to the attached file(s).',
    });
  }

  return blocks;
}

function buildInteractionSteps(messages: ContextMessage[]): InteractionStep[] {
  const valid = messages
    .filter(
      (m): m is ContextMessage =>
        Boolean(m) &&
        (m.role === 'user' || m.role === 'assistant') &&
        ((typeof m.content === 'string' && m.content.trim().length > 0) ||
          (Array.isArray(m.attachments) && m.attachments.length > 0))
    )
    .map((m) => ({
      role: m.role,
      content: typeof m.content === 'string' ? m.content.trim() : '',
      attachments: Array.isArray(m.attachments) ? m.attachments : [],
    }));

  if (valid.length === 0) {
    return [];
  }

  // Merge consecutive messages with the same role so turn alternation stays strictly valid
  const merged: Array<{
    role: 'user' | 'assistant';
    blocks: InteractionContentBlock[];
  }> = [];

  for (const msg of valid) {
    const msgBlocks =
      msg.role === 'user'
        ? buildMessageContentBlocks(msg)
        : msg.content
          ? [{ type: 'text' as const, text: msg.content }]
          : [];
    if (msgBlocks.length === 0) continue;

    const prev = merged[merged.length - 1];
    if (prev && prev.role === msg.role) {
      prev.blocks.push(...msgBlocks);
    } else {
      merged.push({ role: msg.role, blocks: [...msgBlocks] });
    }
  }

  if (merged.length === 0) {
    return [];
  }

  // If the first message is from the assistant (e.g., a thread opened on an AI response),
  // prepend a brief neutral framing user turn so the sequence begins with user_input.
  if (merged[0].role === 'assistant') {
    merged.unshift({
      role: 'user',
      blocks: [
        {
          type: 'text',
          text: 'We are starting a focused side thread anchored on your following message.',
        },
      ],
    });
  }

  return merged.map((turn) =>
    turn.role === 'user'
      ? {
          type: 'user_input' as const,
          content: turn.blocks,
        }
      : {
          type: 'model_output' as const,
          content: turn.blocks
            .filter(
              (b): b is { type: 'text'; text: string } => b.type === 'text'
            )
            .map((b) => ({ type: 'text' as const, text: b.text })),
        }
  );
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('gemini_api_key is not configured')
  ) {
    return {
      status: 403,
      message:
        'Gemini API access failed. Please verify your API key in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini API rate limit reached. Please wait a moment and try again.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: `The requested Gemini model was not found (${raw}).`,
    };
  }
  return {
    status: 500,
    message: raw || 'An unexpected error occurred while calling Gemini.',
  };
}

function isPaidTierOrQuotaError(err: unknown): boolean {
  const raw = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    raw.includes('resource_exhausted') ||
    raw.includes('429') ||
    raw.includes('permission_denied') ||
    raw.includes('403') ||
    raw.includes('not_found') ||
    raw.includes('404') ||
    raw.includes('billing') ||
    raw.includes('paid') ||
    raw.includes('quota') ||
    raw.includes('tier')
  );
}

function getSvgDimensions(aspectRatio: string): { width: number; height: number } {
  switch (aspectRatio) {
    case '16:9':
      return { width: 960, height: 540 };
    case '4:3':
      return { width: 800, height: 600 };
    case '3:4':
      return { width: 600, height: 800 };
    case '9:16':
      return { width: 540, height: 960 };
    default:
      return { width: 720, height: 720 };
  }
}

function sanitizeSvgMarkup(raw: string, aspectRatio: string): string | null {
  const match = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!match) return null;
  let svg = match[0];

  // Strip scripts, foreignObject, and inline event handlers for strict safety
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');

  if (!/xmlns\s*=/i.test(svg)) {
    svg = svg.replace(/<svg/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  if (!/viewBox\s*=/i.test(svg)) {
    const { width, height } = getSvgDimensions(aspectRatio);
    svg = svg.replace(/<svg/i, `<svg viewBox="0 0 ${width} ${height}"`);
  }

  return svg;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      configured: hasConfiguredApiKey(),
      defaultModel: DEFAULT_MODEL,
    });
  });

  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as ChatStreamBody;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const pinnedMessages = Array.isArray(body.pinnedMessages)
      ? body.pinnedMessages
      : [];
    const isThread = Boolean(body.isThread);
    const buildMode = Boolean(body.buildMode);
    const activeArtifactCode =
      typeof body.activeArtifactCode === 'string'
        ? body.activeArtifactCode
        : undefined;
    const model = resolveModel(body.model);
    const thinkingLevel = resolveThinkingLevel(model, body.thinkingLevel);

    const steps = buildInteractionSteps(rawMessages);
    if (steps.length === 0) {
      res.status(400).json({ error: 'At least one non-empty message is required.' });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = createGeminiClient();
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    const systemInstruction = buildSystemInstruction(pinnedMessages, isThread, {
      buildMode,
      activeArtifactCode,
    });

    // Prepare Server-Sent Events stream
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const writeEvent = (payload: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      const stream = await ai.interactions.create({
        model,
        input: steps,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: thinkingLevel,
        },
        stream: true,
        store: false,
      });

      for await (const event of stream) {
        if (clientClosed) {
          break;
        }
        if (
          event.event_type === 'step.delta' &&
          event.delta &&
          event.delta.type === 'text' &&
          typeof event.delta.text === 'string' &&
          event.delta.text.length > 0
        ) {
          writeEvent({ type: 'delta', text: event.delta.text });
        }
      }

      writeEvent({ type: 'done', model, effort: thinkingLevel });
      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      const isPaidModel = model === 'gemini-4-neon' || model === 'gemini-4-carbon';
      const friendlyMessage =
        isPaidModel && isPaidTierOrQuotaError(err)
          ? `${model === 'gemini-4-neon' ? 'Neon' : 'Carbon'} requires a billing-enabled API key in Settings > Secrets, or switch to Helium or Flash Lite.`
          : formatted.message;
      writeEvent({ type: 'error', message: friendlyMessage });
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/chat/summarize', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as SummarizeBody;
    const threadMessages = Array.isArray(body.threadMessages)
      ? body.threadMessages
      : [];
    const pinnedMessages = Array.isArray(body.pinnedMessages)
      ? body.pinnedMessages
      : [];
    const model = resolveModel(body.model);

    const validMessages = threadMessages.filter(
      (m): m is ContextMessage =>
        Boolean(m) &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    );

    if (validMessages.length === 0) {
      res.status(400).json({ error: 'Thread must contain at least one message to summarize.' });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = createGeminiClient();
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    const transcript = validMessages
      .map((m, idx) => {
        const speaker = m.role === 'user' ? 'User' : 'Assistant';
        const label = idx === 0 ? `${speaker} (Parent message)` : speaker;
        return `${label}:\n${m.content.trim()}`;
      })
      .join('\n\n---\n\n');

    const prompt = `Summarize the key conclusion, decision, or takeaway from this thread in 2–3 concise sentences.\n\nThread transcript:\n\n${transcript}`;
    const systemInstruction = buildSystemInstruction(pinnedMessages, false);

    try {
      const interaction = await ai.interactions.create({
        model,
        input: prompt,
        system_instruction: systemInstruction,
        store: false,
      });

      const summary = interaction.output_text?.trim();
      if (!summary) {
        res.status(502).json({ error: 'Gemini returned an empty summary.' });
        return;
      }

      res.json({ summary, model });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/chat/image', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as ImageGenerateBody;
    const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    if (!rawPrompt) {
      res.status(400).json({ error: 'A prompt is required to generate an image.' });
      return;
    }

    const aspectRatio =
      typeof body.aspectRatio === 'string' && ALLOWED_ASPECT_RATIOS.has(body.aspectRatio)
        ? body.aspectRatio
        : '1:1';
    const pinnedMessages = Array.isArray(body.pinnedMessages)
      ? body.pinnedMessages
          .map((p) => (typeof p === 'string' ? p.trim() : ''))
          .filter((p) => p.length > 0)
      : [];
    const recentContext = Array.isArray(body.recentContext)
      ? body.recentContext
          .filter(
            (m): m is ContextMessage =>
              Boolean(m) &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0
          )
          .slice(-4)
      : [];

    let ai: GoogleGenAI;
    try {
      ai = createGeminiClient();
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    const promptSections: string[] = [];
    if (pinnedMessages.length > 0) {
      promptSections.push(
        `Active pinned constraints for this chat (honor these style/context decisions when relevant):\n${pinnedMessages
          .map((p) => `- ${p}`)
          .join('\n')}`
      );
    }
    if (recentContext.length > 0) {
      const contextSummary = recentContext
        .map(
          (m) =>
            `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content
              .trim()
              .slice(0, 320)}`
        )
        .join('\n');
      promptSections.push(`Recent conversation context:\n${contextSummary}`);
    }
    promptSections.push(`Image request: ${rawPrompt}`);
    const enrichedPrompt = promptSections.join('\n\n');

    const hasReference =
      body.referenceImage &&
      typeof body.referenceImage.data === 'string' &&
      body.referenceImage.data.length > 0 &&
      typeof body.referenceImage.mimeType === 'string' &&
      body.referenceImage.mimeType.startsWith('image/') &&
      body.referenceImage.mimeType !== 'image/svg+xml';

    // 1. Primary path: Nano Banana (gemini-3.1-flash-lite-image) for paid API keys
    try {
      const input = hasReference
        ? [
            {
              type: 'image' as const,
              data: body.referenceImage!.data,
              mime_type: body.referenceImage!.mimeType,
            },
            {
              type: 'text' as const,
              text: enrichedPrompt,
            },
          ]
        : enrichedPrompt;

      const interaction = await ai.interactions.create({
        model: IMAGE_MODEL,
        input,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio as '1:1' | '16:9' | '4:3' | '3:4' | '9:16',
        },
        store: false,
      });

      let imageData = interaction.output_image?.data;
      let mimeType = interaction.output_image?.mime_type || 'image/png';
      let caption = interaction.output_text?.trim() || '';

      if (!imageData) {
        for (const step of interaction.steps ?? []) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'image' && block.data && !imageData) {
                imageData = block.data;
                mimeType = block.mime_type || 'image/png';
              } else if (block.type === 'text' && block.text && !caption) {
                caption = block.text.trim();
              }
            }
          }
        }
      }

      if (imageData) {
        res.json({
          imageDataUrl: `data:${mimeType};base64,${imageData}`,
          mimeType,
          aspectRatio,
          caption,
          model: IMAGE_MODEL,
          usedFallback: false,
        });
        return;
      }

      throw new Error('Nano Banana did not return image data.');
    } catch (primaryErr) {
      // 2. Graceful free-tier fallback: generate a bespoke art-directed SVG via gemini-3.5-flash-lite
      if (!isPaidTierOrQuotaError(primaryErr)) {
        const formatted = formatGeminiError(primaryErr);
        res.status(formatted.status).json({ error: formatted.message });
        return;
      }

      try {
        const { width, height } = getSvgDimensions(aspectRatio);
        const svgInteraction = await ai.interactions.create({
          model: FALLBACK_TEXT_MODEL,
          input: `Create a clean, art-directed, richly composed standalone SVG illustration for the following request. Use layered vector shapes, subtle gradients, balanced composition, and crisp geometry. Output ONLY a single valid <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">...</svg> element with no markdown fences or explanation.\n\n${enrichedPrompt}`,
          system_instruction:
            'You are a skilled editorial vector illustrator. Output only clean, safe, self-contained SVG markup without scripts or external image links.',
          store: false,
        });

        const rawSvg = svgInteraction.output_text ?? '';
        const cleanSvg = sanitizeSvgMarkup(rawSvg, aspectRatio);
        if (!cleanSvg) {
          res.status(502).json({
            error:
              'Nano Banana requires a billing-enabled API key in Settings > Secrets, and the vector fallback could not render this prompt.',
          });
          return;
        }

        const svgBase64 = Buffer.from(cleanSvg, 'utf-8').toString('base64');
        res.json({
          imageDataUrl: `data:image/svg+xml;base64,${svgBase64}`,
          mimeType: 'image/svg+xml',
          aspectRatio,
          caption: '',
          model: FALLBACK_TEXT_MODEL,
          usedFallback: true,
          fallbackReason:
            'Nano Banana requires a billing-enabled API key — generated a free-tier vector illustration instead.',
        });
        return;
      } catch (fallbackErr) {
        const formatted = formatGeminiError(fallbackErr);
        res.status(formatted.status).json({
          error: `Nano Banana requires a paid API key in Settings > Secrets, and the fallback also failed: ${formatted.message}`,
        });
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`LATRL server listening on http://0.0.0.0:${port}`);
    if (!hasConfiguredApiKey()) {
      console.log('');
      console.log('⚠️  No GEMINI_API_KEY found yet.');
      console.log('   1. Get a free key at https://aistudio.google.com/apikey');
      console.log('   2. Run "npm run setup" to save it to .env');
      console.log('   3. Restart with "npm run dev"');
      console.log('');
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start LATRL server:', err);
  process.exit(1);
});
