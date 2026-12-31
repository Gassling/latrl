import 'dotenv/config';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { promisify } from 'node:util';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const execFileAsync = promisify(execFile);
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
  aspectRatio?: string;
  hasUploadedImage?: boolean;
  referenceImage?: {
    data: string;
    mimeType: string;
  };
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

// --- Safe Local Self-Update Helpers (strictly no shell execution or client args) ---
const SAFE_BRANCH_RE = /^[A-Za-z0-9._/-]+$/;
const UPDATE_CACHE_TTL_MS = 2 * 60 * 1000;

interface UpdateStatusPayload {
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

let cachedUpdateStatus: UpdateStatusPayload | null = null;
let updateInProgress = false;

function readLocalPackageVersion(): string {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8');
    const parsed = JSON.parse(raw) as { version?: string };
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim()
      : '0.1.0-alpha';
  } catch {
    return '0.1.0-alpha';
  }
}

function isLocalhostRequest(req: Request): boolean {
  const remote = req.socket.remoteAddress ?? '';
  const isLoopbackIp =
    remote === '127.0.0.1' ||
    remote === '::1' ||
    remote === '::ffff:127.0.0.1';
  const host = (req.headers.host ?? '').toLowerCase();
  const isLocalHostHeader =
    host.startsWith('localhost:') ||
    host === 'localhost' ||
    host.startsWith('127.0.0.1:') ||
    host === '127.0.0.1' ||
    host.startsWith('[::1]:') ||
    host === '[::1]';
  const hasProxyForwarding = Boolean(req.headers['x-forwarded-for']);
  return isLoopbackIp && isLocalHostHeader && !hasProxyForwarding;
}

function isSameOriginMutation(req: Request, expectedHeader = 'LATRL-Updater'): boolean {
  if (req.headers['x-requested-with'] !== expectedHeader) {
    return false;
  }
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (!origin || !host) return true;
  try {
    return new URL(origin).host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

async function runGitCommand(args: string[], timeoutMs = 15000): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd: __dirname,
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
  });
  return stdout.trim();
}

async function resolveSafeGitBranch(): Promise<string | null> {
  try {
    const branch = await runGitCommand(['rev-parse', '--abbrev-ref', 'HEAD'], 5000);
    if (
      !branch ||
      branch === 'HEAD' ||
      branch.startsWith('-') ||
      !SAFE_BRANCH_RE.test(branch)
    ) {
      return null;
    }
    return branch;
  } catch {
    return null;
  }
}

async function getUpdateStatus(
  req: Request,
  forceRefresh = false
): Promise<UpdateStatusPayload> {
  const now = Date.now();
  const currentVersion = readLocalPackageVersion();
  const localAllowed = isLocalhostRequest(req);

  if (
    !forceRefresh &&
    cachedUpdateStatus &&
    now - cachedUpdateStatus.checkedAt < UPDATE_CACHE_TTL_MS
  ) {
    return {
      ...cachedUpdateStatus,
      canApply: cachedUpdateStatus.supported && localAllowed,
    };
  }

  const hasGitDir = fs.existsSync(path.join(__dirname, '.git'));
  if (!hasGitDir) {
    const result: UpdateStatusPayload = {
      supported: false,
      canApply: false,
      currentVersion,
      latestVersion: null,
      currentCommit: null,
      latestCommit: null,
      commitsBehind: 0,
      hasUpdate: false,
      latestSummary: null,
      checkedAt: now,
      reason: 'not-git-repo',
    };
    cachedUpdateStatus = result;
    return result;
  }

  const branch = await resolveSafeGitBranch();
  if (!branch) {
    const result: UpdateStatusPayload = {
      supported: false,
      canApply: false,
      currentVersion,
      latestVersion: null,
      currentCommit: null,
      latestCommit: null,
      commitsBehind: 0,
      hasUpdate: false,
      latestSummary: null,
      checkedAt: now,
      reason: 'detached-head',
    };
    cachedUpdateStatus = result;
    return result;
  }

  try {
    await runGitCommand(['remote', 'get-url', 'origin'], 5000);
  } catch {
    const result: UpdateStatusPayload = {
      supported: false,
      canApply: false,
      currentVersion,
      latestVersion: null,
      currentCommit: null,
      latestCommit: null,
      commitsBehind: 0,
      hasUpdate: false,
      latestSummary: null,
      checkedAt: now,
      reason: 'no-remote',
    };
    cachedUpdateStatus = result;
    return result;
  }

  try {
    await runGitCommand(['fetch', '--quiet', 'origin', branch], 8000);
    const currentCommit = await runGitCommand(['rev-parse', '--short', 'HEAD'], 5000);
    const latestCommit = await runGitCommand(
      ['rev-parse', '--short', `origin/${branch}`],
      5000
    );
    const countStr = await runGitCommand(
      ['rev-list', '--count', `HEAD..origin/${branch}`],
      5000
    );
    const commitsBehind = Math.max(0, Number.parseInt(countStr, 10) || 0);
    const hasUpdate = commitsBehind > 0;

    let latestSummary: string | null = null;
    let latestVersion: string | null = currentVersion;

    if (hasUpdate) {
      try {
        latestSummary = await runGitCommand(
          ['log', '-1', '--pretty=%s', `origin/${branch}`],
          5000
        );
      } catch {
        latestSummary = null;
      }

      try {
        const remotePkgRaw = await runGitCommand(
          ['show', `origin/${branch}:package.json`],
          5000
        );
        const parsedPkg = JSON.parse(remotePkgRaw) as { version?: string };
        if (typeof parsedPkg.version === 'string' && parsedPkg.version.trim()) {
          latestVersion = parsedPkg.version.trim();
        }
      } catch {
        latestVersion = currentVersion;
      }
    }

    const result: UpdateStatusPayload = {
      supported: true,
      canApply: localAllowed,
      currentVersion,
      latestVersion,
      currentCommit,
      latestCommit,
      commitsBehind,
      hasUpdate,
      latestSummary,
      checkedAt: now,
    };
    cachedUpdateStatus = result;
    return result;
  } catch {
    return {
      supported: true,
      canApply: localAllowed,
      currentVersion,
      latestVersion: null,
      currentCommit: null,
      latestCommit: null,
      commitsBehind: 0,
      hasUpdate: false,
      latestSummary: null,
      checkedAt: now,
      reason: 'offline-or-fetch-failed',
    };
  }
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
  } else {
    baseLines.push(
      [
        'IMAGE GENERATION CAPABILITY:',
        'You have access to the `generate_image` tool. Whenever the user asks you to generate, create, draw, paint, illustrate, render, design, visualize, or edit an image, photo, picture, artwork, logo, icon, poster, or visual scene, ALWAYS call the `generate_image` tool directly instead of saying you cannot generate images.',
        'Craft a rich, vivid `prompt` incorporating relevant conversation context and pinned constraints, pick the best `aspect_ratio`, and set `use_reference_image: true` only when the user wants to edit, restyle, or build upon an attached or previously shown image (otherwise set `use_reference_image: false`).',
        'For normal text questions, analysis, writing, or coding requests, answer directly in text without calling `generate_image`.',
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

const GENERATE_IMAGE_TOOL = {
  type: 'function' as const,
  name: 'generate_image',
  description:
    'Generate a new image or edit a reference image whenever the user asks to create, draw, illustrate, render, visualize, design, or modify a picture, photo, artwork, logo, icon, or visual.',
  parameters: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description:
          'A rich, detailed visual prompt describing the image to generate or the edits to apply to the reference image, incorporating relevant conversation context.',
      },
      aspect_ratio: {
        type: 'string',
        enum: ['1:1', '16:9', '4:3', '3:4', '9:16'],
        description:
          'Best aspect ratio for the image (e.g. 16:9 for landscapes/banners, 9:16 for tall posters/phone wallpapers, 1:1 for icons/logos/portraits). Defaults to 1:1.',
      },
      use_reference_image: {
        type: 'boolean',
        description:
          'Set true if the user is editing, restyling, or transforming an attached or recently shown image; false for creating a fresh standalone image.',
      },
    },
    required: ['prompt'],
  },
};

interface ExecuteImageParams {
  rawPrompt: string;
  aspectRatio: string;
  pinnedMessages: string[];
  recentContext: ContextMessage[];
  referenceImage?: { data: string; mimeType: string };
}

interface ExecuteImageOutput {
  imageDataUrl: string;
  mimeType: string;
  aspectRatio: string;
  caption: string;
  model: string;
  usedFallback: boolean;
  fallbackReason?: string;
}

async function executeImageGeneration(
  ai: GoogleGenAI,
  params: ExecuteImageParams
): Promise<ExecuteImageOutput> {
  const aspectRatio = ALLOWED_ASPECT_RATIOS.has(params.aspectRatio)
    ? params.aspectRatio
    : '1:1';

  const promptSections: string[] = [];
  if (params.pinnedMessages.length > 0) {
    promptSections.push(
      `Active pinned constraints for this chat (honor these style/context decisions when relevant):\n${params.pinnedMessages
        .map((p) => `- ${p}`)
        .join('\n')}`
    );
  }
  if (params.recentContext.length > 0) {
    const contextSummary = params.recentContext
      .map(
        (m) =>
          `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content
            .trim()
            .slice(0, 320)}`
      )
      .join('\n');
    promptSections.push(`Recent conversation context:\n${contextSummary}`);
  }
  promptSections.push(`Image request: ${params.rawPrompt}`);
  const enrichedPrompt = promptSections.join('\n\n');

  const hasReference =
    params.referenceImage &&
    typeof params.referenceImage.data === 'string' &&
    params.referenceImage.data.length > 0 &&
    typeof params.referenceImage.mimeType === 'string' &&
    params.referenceImage.mimeType.startsWith('image/') &&
    params.referenceImage.mimeType !== 'image/svg+xml';

  // 1. Primary path: Nano Banana (gemini-3.1-flash-lite-image) for billing-enabled API keys
  try {
    const input = hasReference
      ? [
          {
            type: 'image' as const,
            data: params.referenceImage!.data,
            mime_type: params.referenceImage!.mimeType,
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
      return {
        imageDataUrl: `data:${mimeType};base64,${imageData}`,
        mimeType,
        aspectRatio,
        caption,
        model: IMAGE_MODEL,
        usedFallback: false,
      };
    }

    throw new Error('Nano Banana did not return image data.');
  } catch (primaryErr) {
    // 2. Graceful free-tier fallback: generate a bespoke art-directed SVG via gemini-3.5-flash-lite
    if (!isPaidTierOrQuotaError(primaryErr)) {
      throw primaryErr;
    }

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
      throw new Error(
        'Nano Banana requires a paid Gemini API plan in Google AI Studio, and the vector fallback could not render this prompt.'
      );
    }

    const svgBase64 = Buffer.from(cleanSvg, 'utf-8').toString('base64');
    return {
      imageDataUrl: `data:image/svg+xml;base64,${svgBase64}`,
      mimeType: 'image/svg+xml',
      aspectRatio,
      caption: '',
      model: FALLBACK_TEXT_MODEL,
      usedFallback: true,
      fallbackReason:
        'Nano Banana requires a paid Gemini API plan on your local .env — generated a free-tier vector illustration instead.',
    };
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      configured: hasConfiguredApiKey(),
      defaultModel: DEFAULT_MODEL,
      version: readLocalPackageVersion(),
    });
  });

  app.get('/api/update/status', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    const status = await getUpdateStatus(req, forceRefresh);
    res.json(status);
  });

  app.get('/api/desktop/status', (req: Request, res: Response) => {
    const isDesktopEnv =
      !process.env.CI &&
      !process.env.APP_URL &&
      (process.platform === 'win32' ||
        process.platform === 'darwin' ||
        (process.platform === 'linux' && Boolean(process.env.DISPLAY)));
    const supported = isDesktopEnv && isLocalhostRequest(req);
    res.json({
      supported,
      platform: process.platform,
    });
  });

  app.post('/api/desktop/install-shortcut', async (req: Request, res: Response) => {
    if (process.env.CI || process.env.APP_URL || !isLocalhostRequest(req)) {
      res.status(403).json({
        error:
          'Installing the desktop app shortcut is only available when running LATRL locally on your computer.',
      });
      return;
    }

    if (!isSameOriginMutation(req, 'LATRL-Desktop')) {
      res.status(403).json({
        error: 'Desktop shortcut request blocked by origin verification.',
      });
      return;
    }

    try {
      const { installDesktopApp } = await import('./scripts/install-app.mjs');
      const result = await installDesktopApp();
      res.json(result);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Could not install the desktop app shortcut.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/update/apply', async (req: Request, res: Response) => {
    if (!isLocalhostRequest(req)) {
      res.status(403).json({
        error:
          'One-click updates are only available when running LATRL locally on your own computer.',
      });
      return;
    }

    if (!isSameOriginMutation(req)) {
      res.status(403).json({
        error: 'Update request blocked by origin verification.',
      });
      return;
    }

    if (updateInProgress) {
      res.status(409).json({
        error: 'An update is already in progress. Please wait a moment.',
      });
      return;
    }

    if (!fs.existsSync(path.join(__dirname, '.git'))) {
      res.status(400).json({
        error:
          'Automatic updates require a Git clone. Download or clone from GitHub to update.',
      });
      return;
    }

    const branch = await resolveSafeGitBranch();
    if (!branch) {
      res.status(400).json({
        error: 'Unable to determine the current Git branch for updating.',
      });
      return;
    }

    updateInProgress = true;
    try {
      const dirtyTracked = await runGitCommand(
        ['status', '--porcelain', '--untracked-files=no'],
        8000
      );
      if (dirtyTracked.length > 0) {
        await runGitCommand(
          ['stash', 'push', '--quiet', '-m', 'latrl-pre-update-backup'],
          10000
        );
      }

      const beforeHead = await runGitCommand(['rev-parse', 'HEAD'], 5000);
      await runGitCommand(['fetch', '--quiet', 'origin', branch], 15000);
      await runGitCommand(['pull', '--ff-only', 'origin', branch], 30000);
      const afterHead = await runGitCommand(['rev-parse', 'HEAD'], 5000);

      let changedFiles: string[] = [];
      if (beforeHead !== afterHead) {
        const diffOut = await runGitCommand(
          ['diff', '--name-only', `${beforeHead}..${afterHead}`],
          8000
        );
        changedFiles = diffOut.split(/\r?\n/).filter(Boolean);
      }

      const depsChanged = changedFiles.some(
        (file) =>
          file === 'package.json' ||
          file === 'package-lock.json' ||
          file === 'bun.lock'
      );
      const serverChanged =
        depsChanged ||
        changedFiles.some(
          (file) => file === 'server.ts' || file === 'vite.config.ts'
        );

      if (depsChanged) {
        const npmCliCandidates = [
          path.join(
            path.dirname(process.execPath),
            'node_modules',
            'npm',
            'bin',
            'npm-cli.js'
          ),
          path.resolve(
            path.dirname(process.execPath),
            '..',
            'lib',
            'node_modules',
            'npm',
            'bin',
            'npm-cli.js'
          ),
        ];
        const npmCli = npmCliCandidates.find((p) => fs.existsSync(p));
        if (npmCli) {
          await execFileAsync(process.execPath, [npmCli, 'install'], {
            cwd: __dirname,
            timeout: 120000,
            maxBuffer: 4 * 1024 * 1024,
            windowsHide: true,
          });
        } else {
          await execFileAsync('npm', ['install'], {
            cwd: __dirname,
            timeout: 120000,
            maxBuffer: 4 * 1024 * 1024,
            windowsHide: true,
          });
        }
      }

      // Rebuild fast production bundle & refresh desktop shortcut icon when code changed
      if (beforeHead !== afterHead) {
        const distDir = path.join(__dirname, 'dist');
        const viteBin = path.join(__dirname, 'node_modules', 'vite', 'bin', 'vite.js');
        if (fs.existsSync(viteBin)) {
          try {
            await execFileAsync(process.execPath, [viteBin, 'build'], {
              cwd: __dirname,
              timeout: 120000,
              maxBuffer: 4 * 1024 * 1024,
              windowsHide: true,
            });
          } catch {
            if (fs.existsSync(distDir)) {
              fs.rmSync(distDir, { recursive: true, force: true });
            }
          }
        } else if (fs.existsSync(distDir)) {
          fs.rmSync(distDir, { recursive: true, force: true });
        }

        try {
          const { installDesktopApp } = await import('./scripts/install-app.mjs');
          await installDesktopApp({ skipBuild: true });
        } catch {
          // Non-fatal if OS shortcuts cannot be updated automatically
        }
      }

      // Reset cached status so subsequent checks reflect the new HEAD
      cachedUpdateStatus = null;

      res.json({
        updated: beforeHead !== afterHead,
        version: readLocalPackageVersion(),
        depsInstalled: depsChanged,
        needsServerRestart: serverChanged,
        preservedEnv: hasConfiguredApiKey(),
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Update failed.';
      res.status(500).json({
        error: `Could not complete the update safely: ${detail}`,
      });
    } finally {
      updateInProgress = false;
    }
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
        tools: buildMode ? undefined : [GENERATE_IMAGE_TOOL],
        generation_config: {
          thinking_level: thinkingLevel,
        },
        stream: true,
        store: false,
      });

      let pendingImageCall: {
        prompt?: string;
        aspect_ratio?: string;
        use_reference_image?: boolean;
      } | null = null;
      let notifiedImageStart = false;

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
        } else if (
          event.event_type === 'step.start' &&
          event.step &&
          event.step.type === 'function_call' &&
          event.step.name === 'generate_image'
        ) {
          pendingImageCall = {
            ...(event.step.arguments as Record<string, unknown>),
          } as {
            prompt?: string;
            aspect_ratio?: string;
            use_reference_image?: boolean;
          };
          if (!notifiedImageStart) {
            notifiedImageStart = true;
            writeEvent({ type: 'image_start' });
          }
        } else if (
          event.event_type === 'interaction.completed' &&
          event.interaction &&
          Array.isArray(event.interaction.steps)
        ) {
          for (const step of event.interaction.steps) {
            if (step.type === 'function_call' && step.name === 'generate_image') {
              pendingImageCall = (step.arguments ?? {}) as {
                prompt?: string;
                aspect_ratio?: string;
                use_reference_image?: boolean;
              };
            }
          }
        }
      }

      if (pendingImageCall && !clientClosed) {
        if (!notifiedImageStart) {
          writeEvent({ type: 'image_start' });
        }

        const lastUserText =
          [...rawMessages]
            .reverse()
            .find((m) => m && m.role === 'user' && typeof m.content === 'string')
            ?.content?.trim() || '';

        const imagePrompt =
          typeof pendingImageCall.prompt === 'string' &&
          pendingImageCall.prompt.trim().length > 0
            ? pendingImageCall.prompt.trim()
            : lastUserText || 'Create an illustration matching the conversation.';

        const requestedRatio =
          typeof pendingImageCall.aspect_ratio === 'string' &&
          ALLOWED_ASPECT_RATIOS.has(pendingImageCall.aspect_ratio)
            ? pendingImageCall.aspect_ratio
            : typeof body.aspectRatio === 'string' &&
                ALLOWED_ASPECT_RATIOS.has(body.aspectRatio)
              ? body.aspectRatio
              : '1:1';

        const shouldUseReference =
          pendingImageCall.use_reference_image === true ||
          (Boolean(body.hasUploadedImage) &&
            pendingImageCall.use_reference_image !== false);

        const cleanPins = pinnedMessages
          .map((p) => (typeof p === 'string' ? p.trim() : ''))
          .filter((p) => p.length > 0);
        const recentContext = rawMessages
          .filter(
            (m): m is ContextMessage =>
              Boolean(m) &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.content === 'string' &&
              m.content.trim().length > 0
          )
          .slice(-4);

        const imageResult = await executeImageGeneration(ai, {
          rawPrompt: imagePrompt,
          aspectRatio: requestedRatio,
          pinnedMessages: cleanPins,
          recentContext,
          referenceImage: shouldUseReference ? body.referenceImage : undefined,
        });

        writeEvent({
          type: 'image',
          ...imageResult,
          prompt: imagePrompt,
        });
        writeEvent({
          type: 'done',
          model: imageResult.model,
          effort: thinkingLevel,
        });
      } else {
        writeEvent({ type: 'done', model, effort: thinkingLevel });
      }

      if (!res.writableEnded) {
        res.end();
      }
    } catch (err) {
      const formatted = formatGeminiError(err);
      const isPaidModel = model === 'gemini-4-neon' || model === 'gemini-4-carbon';
      const friendlyMessage =
        isPaidModel && isPaidTierOrQuotaError(err)
          ? `${model === 'gemini-4-neon' ? 'Neon' : 'Carbon'} requires a paid Gemini API plan on your local .env (or switch to Helium / Flash Lite).`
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

    try {
      const result = await executeImageGeneration(ai, {
        rawPrompt,
        aspectRatio,
        pinnedMessages,
        recentContext,
        referenceImage: body.referenceImage,
      });
      res.json(result);
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: { server: httpServer },
        allowedHosts: ['.run.app', 'localhost', '127.0.0.1'],
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('.webmanifest') ||
            filePath.endsWith('.ico') ||
            filePath.endsWith('icon.svg')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.use((_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  const onListening = () => {
    console.log(`LATRL server listening on http://localhost:${port}`);
    if (!hasConfiguredApiKey()) {
      console.log('');
      console.log('⚠️  No GEMINI_API_KEY found yet.');
      console.log('   1. Get a free key at https://aistudio.google.com/apikey');
      console.log('   2. Run "npm run setup" to save it to .env');
      console.log('   3. Restart with "npm run dev"');
      console.log('');
    }
    setTimeout(() => {
      openStandaloneAppWindow(port);
    }, 450);
  };

  // In AI Studio / Cloud Run / CI, bind explicitly to 0.0.0.0.
  // On local desktops (especially Windows where localhost resolves to IPv6 ::1),
  // omit the host so Node binds dual-stack and accepts both ::1 and 127.0.0.1.
  const bindAllIpv4Only = Boolean(process.env.APP_URL || process.env.CI);
  if (bindAllIpv4Only) {
    httpServer.listen(port, '0.0.0.0', onListening);
  } else {
    httpServer.listen(port, onListening);
  }
}

function getStandaloneBrowserCandidates(): string[] {
  if (process.platform === 'win32') {
    const programFiles = process.env['ProgramFiles'] ?? 'C:\\Program Files';
    const programFilesX86 =
      process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)';
    const localAppData = process.env['LOCALAPPDATA'] ?? '';
    return [
      // Microsoft Edge ships pre-installed on Windows 10/11
      path.join(programFilesX86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programFiles, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(programFiles, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(programFilesX86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      localAppData
        ? path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe')
        : '',
      path.join(
        programFiles,
        'BraveSoftware',
        'Brave-Browser',
        'Application',
        'brave.exe'
      ),
      localAppData
        ? path.join(
            localAppData,
            'BraveSoftware',
            'Brave-Browser',
            'Application',
            'brave.exe'
          )
        : '',
    ].filter(Boolean);
  }

  if (process.platform === 'darwin') {
    return [
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
      '/Applications/Arc.app/Contents/MacOS/Arc',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    ];
  }

  if (process.platform === 'linux' && process.env.DISPLAY) {
    return [
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/microsoft-edge',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/brave-browser',
    ];
  }

  return [];
}

function openStandaloneAppWindow(port: number): void {
  // Never spawn a GUI window in CI, containers, headless Linux, or AI Studio preview
  if (
    process.env.CI ||
    process.env.APP_URL ||
    process.env.LATRL_NO_OPEN === '1'
  ) {
    return;
  }

  const isLocalDesktop =
    process.platform === 'win32' ||
    process.platform === 'darwin' ||
    (process.platform === 'linux' && Boolean(process.env.DISPLAY));

  if (!isLocalDesktop) {
    return;
  }

  const browserPath = getStandaloneBrowserCandidates().find((candidate) =>
    fs.existsSync(candidate)
  );
  if (!browserPath) {
    console.log(`Open http://localhost:${port} in your browser to start.`);
    return;
  }

  const url = `http://localhost:${port}`;
  try {
    const child = spawn(
      browserPath,
      [`--app=${url}`, '--new-window', '--class=LATRL'],
      {
        shell: false,
        detached: true,
        stdio: 'ignore',
      }
    );
    child.unref();
    console.log(`Opened LATRL standalone window (${url}).`);
  } catch {
    console.log(`Open ${url} in your browser to start.`);
  }
}

startServer().catch((err) => {
  console.error('Failed to start LATRL server:', err);
  process.exit(1);
});
