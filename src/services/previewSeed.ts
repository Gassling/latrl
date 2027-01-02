import { Chat, Message, RightPanelState } from '../types/threadmind';
import type { PersistedWorkspace } from './storage';

const PREVIEW_SEED_MARKER = 'latrl:previewSeedApplied:v1';

/**
 * Returns true ONLY inside the hosted AI Studio preview (*.run.app).
 * Always returns false on localhost / 127.0.0.1 / downloaded desktop installs.
 */
export function isAiStudioPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.run.app') &&
    (host.startsWith('ais-dev-') || host.startsWith('ais-pre-'))
  );
}

export interface PreviewShowcaseSeed {
  workspace: PersistedWorkspace;
  initialRightPanel: RightPanelState;
}

export function createPreviewShowcaseSeed(): PreviewShowcaseSeed {
  const now = Date.now();
  const min = 60 * 1000;
  const hour = 60 * min;
  const day = 24 * hour;

  const chats: Chat[] = [
    {
      id: 'preview-chat-pricing',
      title: 'Pricing model for Indie Studio',
      createdAt: now - 35 * min,
    },
    {
      id: 'preview-chat-focus',
      title: 'Interactive Focus Timer',
      createdAt: now - 2 * hour,
    },
    {
      id: 'preview-chat-lisbon',
      title: '4-day Lisbon route & food spots',
      createdAt: now - 4 * hour,
    },
    {
      id: 'preview-chat-tokens',
      title: 'Design tokens & WCAG AA contrast',
      createdAt: now - 1 * day - 2 * hour,
    },
    {
      id: 'preview-chat-launch',
      title: 'Q2 launch checklist & press kit',
      createdAt: now - 3 * day - 5 * hour,
    },
  ];

  const timerHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Focus Timer</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f8fafc; color: #0f172a; min-height: 100vh; display: grid; place-items: center; padding: 24px; }
  .card { width: 100%; max-width: 340px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 20px; padding: 28px 24px; text-align: center; box-shadow: 0 10px 30px rgba(15,23,42,0.06); }
  .modes { display: flex; gap: 6px; background: #f1f5f9; padding: 4px; border-radius: 12px; margin-bottom: 24px; }
  .modes button { flex: 1; border: 0; background: transparent; padding: 8px 10px; border-radius: 9px; font-size: 13px; font-weight: 500; color: #475569; cursor: pointer; }
  .modes button.active { background: #ffffff; color: #0f172a; box-shadow: 0 1px 3px rgba(15,23,42,0.08); }
  .time { font-size: 56px; font-weight: 700; letter-spacing: -0.04em; font-variant-numeric: tabular-nums; margin: 8px 0 6px; }
  .label { font-size: 13px; color: #64748b; margin-bottom: 24px; }
  .actions { display: flex; gap: 10px; justify-content: center; }
  .primary { background: #1d4ed8; color: #fff; border: 0; padding: 10px 24px; border-radius: 12px; font-size: 14px; font-weight: 600; cursor: pointer; }
  .secondary { background: #f1f5f9; color: #334155; border: 0; padding: 10px 16px; border-radius: 12px; font-size: 14px; font-weight: 500; cursor: pointer; }
</style>
</head>
<body>
  <div class="card">
    <div class="modes">
      <button class="active" data-min="25">Deep Work</button>
      <button data-min="5">Short Break</button>
      <button data-min="15">Long Break</button>
    </div>
    <div class="time" id="display">25:00</div>
    <div class="label" id="status">Ready for a focused session</div>
    <div class="actions">
      <button class="primary" id="toggle">Start</button>
      <button class="secondary" id="reset">Reset</button>
    </div>
  </div>
  <script>
    let duration = 25 * 60, remaining = duration, timer = null;
    const display = document.getElementById('display');
    const statusEl = document.getElementById('status');
    const toggleBtn = document.getElementById('toggle');
    const render = () => {
      const m = String(Math.floor(remaining / 60)).padStart(2, '0');
      const s = String(remaining % 60).padStart(2, '0');
      display.textContent = m + ':' + s;
    };
    const stop = () => { clearInterval(timer); timer = null; toggleBtn.textContent = 'Start'; };
    toggleBtn.onclick = () => {
      if (timer) { stop(); statusEl.textContent = 'Paused'; return; }
      toggleBtn.textContent = 'Pause';
      statusEl.textContent = 'In session — stay with one thread';
      timer = setInterval(() => {
        if (remaining > 0) { remaining -= 1; render(); }
        else { stop(); statusEl.textContent = 'Session complete'; }
      }, 1000);
    };
    document.getElementById('reset').onclick = () => { stop(); remaining = duration; render(); statusEl.textContent = 'Ready for a focused session'; };
    document.querySelectorAll('.modes button').forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll('.modes button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        stop();
        duration = Number(btn.dataset.min) * 60;
        remaining = duration;
        render();
        statusEl.textContent = 'Ready for ' + btn.textContent.toLowerCase();
      };
    });
  </script>
</body>
</html>`;

  const messages: Message[] = [
    // =========================================================================
    // CHAT 1: Pricing model for Indie Studio (Active showcase chat)
    // =========================================================================
    {
      id: 'preview-msg-pricing-u1',
      chatId: 'preview-chat-pricing',
      parentId: null,
      role: 'user',
      content:
        'Help me design a calm, transparent pricing structure for our local-first desktop workspace. I want zero credit math, no dark patterns, and a genuinely useful free tier.',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 34 * min,
    },
    {
      id: 'preview-msg-pricing-a1',
      chatId: 'preview-chat-pricing',
      parentId: null,
      role: 'assistant',
      content: `Keep it to **two clear choices** so visitors decide in under ten seconds instead of comparing a 20-row feature matrix.

| Tier | Price | Best For | What's Included |
| --- | --- | --- | --- |
| **Core** | Free forever | Solo local work | Unlimited local chats, nested threads, pinned context, full export |
| **Pro** | $14 / month | Multi-device power users | Encrypted cross-device sync, shared workspace links, priority releases |

### Three principles that build trust immediately
1. **Never gate export or local files.** Users commit faster when they know their archive stays portable in plain Markdown and JSON.
2. **Charge for convenience, not artificial limits.** Avoid capping message counts or thread depth on the local app.
3. **Explain the upgrade trigger in one sentence.** Let people work locally for free and upgrade the moment they want their second device synced.`,
      isPinned: true,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 33 * min,
    },
    // Nested Thread on preview-msg-pricing-a1 (4 replies — open by default in preview)
    {
      id: 'preview-msg-pricing-t1-u1',
      chatId: 'preview-chat-pricing',
      parentId: 'preview-msg-pricing-a1',
      role: 'user',
      content:
        'What if we offer a one-time $49 license with a year of updates instead of a monthly subscription for solo creators?',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 30 * min,
    },
    {
      id: 'preview-msg-pricing-t1-a1',
      chatId: 'preview-chat-pricing',
      parentId: 'preview-msg-pricing-a1',
      role: 'assistant',
      content: `A **$49 perpetual fallback license** fits a local-first tool remarkably well—especially for people tired of adding another monthly subscription.

- **Higher day-one conversion:** Removes recurring billing hesitation while capturing ~3.5 months of revenue upfront.
- **Clean value boundary:** The app you install stays yours permanently; optional annual renewal ($29/yr) unlocks new releases.
- **Natural pairing with cloud:** Keep **sync & shared spaces** as a separate, optional subscription since those have ongoing server costs.`,
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 29 * min,
    },
    {
      id: 'preview-msg-pricing-t1-u2',
      chatId: 'preview-chat-pricing',
      parentId: 'preview-msg-pricing-a1',
      role: 'user',
      content:
        'Love that split. Lock in: Free local Core, $49 one-time Pro desktop license, and optional $9/mo Sync add-on.',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 27 * min,
    },
    {
      id: 'preview-msg-pricing-t1-a2',
      chatId: 'preview-chat-pricing',
      parentId: 'preview-msg-pricing-a1',
      role: 'assistant',
      content: `Locked in. That gives you a super clean three-beat story:

- **Core — $0:** Local-first workspace with unlimited threads, pins, and Markdown export.
- **Pro License — $49 once:** Own the desktop build forever + 12 months of updates and custom themes.
- **Sync Add-on — $9/mo (optional):** End-to-end encrypted sync across Mac, Windows, and mobile.

Pin this decision if you want every future copy draft in this chat to stay aligned with this structure.`,
      isPinned: true,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 26 * min,
    },

    // Thread summary posted back to main chat
    {
      id: 'preview-msg-pricing-summary',
      chatId: 'preview-chat-pricing',
      parentId: null,
      role: 'assistant',
      content: `**Pricing direction finalized:** Keep the local **Core** tier free forever, replace the monthly Pro tier with a **$49 one-time perpetual desktop license** (includes 1 year of updates), and offer **encrypted multi-device Sync as an optional $9/mo add-on**.`,
      isPinned: false,
      sourceThreadId: 'preview-msg-pricing-a1',
      sourceKind: 'summary',
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 24 * min,
    },

    {
      id: 'preview-msg-pricing-u2',
      chatId: 'preview-chat-pricing',
      parentId: null,
      role: 'user',
      content:
        'Now write the pricing page header and FAQ for the hybrid license so it reads calm and confident.',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 20 * min,
    },
    {
      id: 'preview-msg-pricing-a2',
      chatId: 'preview-chat-pricing',
      parentId: null,
      role: 'assistant',
      content: `### Pricing Hero
**Own your workspace. Subscribe only when you need sync.**
Start free on your machine with full local ownership. Upgrade once for the Pro desktop license, or add encrypted sync whenever you work across devices.

### Short FAQ
- **What happens after my first year of Pro updates?**
  Your app keeps working forever at the latest version released during your license year. Renewing is completely optional.
- **Do I need Sync to back up my chats?**
  No. Everything lives locally and exports to clean JSON or Markdown anytime in one click.`,
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 19 * min,
    },
    // Second nested thread on preview-msg-pricing-a2 (2 replies)
    {
      id: 'preview-msg-pricing-t2-u1',
      chatId: 'preview-chat-pricing',
      parentId: 'preview-msg-pricing-a2',
      role: 'user',
      content: 'Give me 3 shorter headline variations under 7 words.',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 16 * min,
    },
    {
      id: 'preview-msg-pricing-t2-a1',
      chatId: 'preview-chat-pricing',
      parentId: 'preview-msg-pricing-a2',
      role: 'assistant',
      content: `1. **Pay once. Sync only if needed.**
2. **Simple pricing for calm software.**
3. **Free locally. Yours forever with Pro.**`,
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 15 * min,
    },

    // =========================================================================
    // CHAT 2: Interactive Focus Timer (Build mode preview showcase)
    // =========================================================================
    {
      id: 'preview-msg-focus-u1',
      chatId: 'preview-chat-focus',
      parentId: null,
      role: 'user',
      content:
        'Build a clean, minimal Pomodoro focus timer with Deep Work, Short Break, and Long Break presets.',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 2 * hour,
    },
    {
      id: 'preview-msg-focus-a1',
      chatId: 'preview-chat-focus',
      parentId: null,
      role: 'assistant',
      content: `Here's a minimalist focus timer with tabular numerals and three session presets. Click **Open preview** to test it live side by side.

\`\`\`html
${timerHtml}
\`\`\``,
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 2 * hour + 1 * min,
    },
    {
      id: 'preview-msg-focus-t1-u1',
      chatId: 'preview-chat-focus',
      parentId: 'preview-msg-focus-a1',
      role: 'user',
      content: 'What keyboard shortcuts would make this feel effortless on desktop?',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 110 * min,
    },
    {
      id: 'preview-msg-focus-t1-a1',
      chatId: 'preview-chat-focus',
      parentId: 'preview-msg-focus-a1',
      role: 'assistant',
      content: `Keep it to three zero-conflict shortcuts:
- **\`Space\`** — Start or pause the active session
- **\`R\`** — Reset the current countdown
- **\`1 / 2 / 3\`** — Switch between Deep Work, Short Break, and Long Break`,
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 109 * min,
    },

    // =========================================================================
    // CHAT 3: Lisbon Route
    // =========================================================================
    {
      id: 'preview-msg-lisbon-u1',
      chatId: 'preview-chat-lisbon',
      parentId: null,
      role: 'user',
      content:
        'Plan a walkable 4-day trip to Lisbon focused on architecture, miradouros, and great local food. We are staying near Príncipe Real with no rental car.',
      isPinned: true,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 4 * hour,
    },
    {
      id: 'preview-msg-lisbon-a1',
      chatId: 'preview-chat-lisbon',
      parentId: null,
      role: 'assistant',
      content: `Staying in **Príncipe Real** is ideal—you can walk downhill into Chiado, Baixa, and Santos every morning.

- **Day 1 — Príncipe Real & Chiado:** Botanical Garden, Carmo Convent ruins, sunset at Miradouro de São Pedro de Alcântara.
- **Day 2 — Alfama & Graça:** Morning walk before tour buses, Azulejo Museum, dinner at a neighborhood tasca.
- **Day 3 — Alcântara & Belém (Tram 15E):** MAAT waterfront roof, Jerónimos cloisters, pastéis warm from the oven.
- **Day 4 — Sintra by train (Rossio Station):** Quinta da Regaleira gardens early, then coastal lunch back in Cascais.`,
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 4 * hour + 1 * min,
    },
    {
      id: 'preview-msg-lisbon-t1-u1',
      chatId: 'preview-chat-lisbon',
      parentId: 'preview-msg-lisbon-a1',
      role: 'user',
      content: 'Best specialty coffee spots within a 10-minute walk of Príncipe Real?',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 3 * hour - 40 * min,
    },
    {
      id: 'preview-msg-lisbon-t1-a1',
      chatId: 'preview-chat-lisbon',
      parentId: 'preview-msg-lisbon-a1',
      role: 'assistant',
      content: `Three standouts right nearby:
- **Fábrica Coffee Roasters** (Rua das Flores / Príncipe Real) — bright washed filter roasts.
- **Comoba** — calm courtyard espresso and matcha, great before 9am.
- **Copenhagen Coffee Lab** — reliable pour-overs and cardamom buns just off the garden.`,
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 3 * hour - 39 * min,
    },

    // =========================================================================
    // CHAT 4: Design Tokens (Yesterday)
    // =========================================================================
    {
      id: 'preview-msg-tokens-u1',
      chatId: 'preview-chat-tokens',
      parentId: null,
      role: 'user',
      content:
        'Audit our surface hierarchy for a calm neutral-slate theme so borders stay quiet without losing WCAG AA contrast.',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 1 * day - 2 * hour,
    },
    {
      id: 'preview-msg-tokens-a1',
      chatId: 'preview-chat-tokens',
      parentId: null,
      role: 'assistant',
      content: `Separate canvas, sidebar, and elevated cards by **2–3% lightness** rather than heavy drop shadows:

- **Primary ink:** \`#111827\` on \`#FFFFFF\` (17.7:1 contrast)
- **Subtle metadata ink:** \`#525D6E\` on \`#FFFFFF\` (6.6:1 contrast — comfortable AA+)
- **Hairline borders:** \`1px solid rgba(15, 23, 42, 0.08)\` so panels breathe without visual noise`,
      isPinned: true,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 1 * day - 2 * hour + 1 * min,
    },

    // =========================================================================
    // CHAT 5: Q2 Launch Checklist (Earlier)
    // =========================================================================
    {
      id: 'preview-msg-launch-u1',
      chatId: 'preview-chat-launch',
      parentId: null,
      role: 'user',
      content: 'Outline a tight 1-week pre-launch checklist for our desktop alpha.',
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 3 * day - 5 * hour,
    },
    {
      id: 'preview-msg-launch-a1',
      chatId: 'preview-chat-launch',
      parentId: null,
      role: 'assistant',
      content: `1. **One-command installer test** on clean Windows 11 and macOS machines.
2. **Hero screenshots** in Light and Midnight Slate themes showing a live nested thread + pinned context.
3. **60-second silent walkthrough clip** demonstrating branching a tangent and summarizing it back to main chat.
4. **Concise README** with quick start, free vs. paid models table, and local privacy guarantee.`,
      isPinned: false,
      model: 'gemini-helium',
      effort: 'low',
      createdAt: now - 3 * day - 5 * hour + 1 * min,
    },
  ];

  return {
    workspace: {
      chats,
      messages,
      activeChatId: 'preview-chat-pricing',
    },
    initialRightPanel: {
      mode: 'thread',
      parentMessageId: 'preview-msg-pricing-a1',
    },
  };
}

export function applyPreviewSeedIfNeeded(
  existing: PersistedWorkspace
): PreviewShowcaseSeed | null {
  if (!isAiStudioPreviewHost()) return null;
  try {
    const alreadyApplied = localStorage.getItem(PREVIEW_SEED_MARKER) === '1';
    const alreadyHasShowcase = existing.chats.some(
      (c) => c.id === 'preview-chat-pricing'
    );
    if (alreadyApplied && alreadyHasShowcase) {
      return null;
    }

    const seed = createPreviewShowcaseSeed();
    const seedChatIds = new Set(seed.workspace.chats.map((c) => c.id));
    const seedMsgIds = new Set(seed.workspace.messages.map((m) => m.id));

    // Keep any non-empty user chats from earlier preview tests, drop blank "Untitled chat"
    const preservedChats = existing.chats.filter(
      (c) =>
        !seedChatIds.has(c.id) &&
        existing.messages.some((m) => m.chatId === c.id)
    );
    const preservedChatIds = new Set(preservedChats.map((c) => c.id));
    const preservedMessages = existing.messages.filter(
      (m) => !seedMsgIds.has(m.id) && preservedChatIds.has(m.chatId)
    );

    localStorage.setItem(PREVIEW_SEED_MARKER, '1');

    return {
      workspace: {
        chats: [...seed.workspace.chats, ...preservedChats],
        messages: [...seed.workspace.messages, ...preservedMessages],
        activeChatId: seed.workspace.activeChatId,
      },
      initialRightPanel: seed.initialRightPanel,
    };
  } catch {
    return createPreviewShowcaseSeed();
  }
}
