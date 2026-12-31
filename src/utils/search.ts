import { Chat, Message } from '../types/threadmind';

export type SearchFilter = 'all' | 'main' | 'threads' | 'pinned' | 'media';

export interface HighlightSegment {
  text: string;
  match: boolean;
}

export interface ChatSearchMatch {
  kind: 'chat';
  chat: Chat;
  score: number;
  messageCount: number;
  pinnedCount: number;
}

export interface MessageSearchMatch {
  kind: 'message';
  message: Message;
  chat: Chat;
  score: number;
  matchedIn: 'content' | 'image' | 'attachment';
  snippetSource: string;
}

export type GlobalSearchResult = ChatSearchMatch | MessageSearchMatch;

function normalize(str: string): string {
  return str.toLowerCase();
}

export function tokenizeQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

function matchesAllTokens(haystack: string, tokens: string[]): boolean {
  if (tokens.length === 0) return false;
  const lower = normalize(haystack);
  return tokens.every((token) => lower.includes(token));
}

function computeScore(
  haystack: string,
  fullQueryLower: string,
  tokens: string[]
): number {
  const lower = normalize(haystack);
  let score = 0;
  const exactIdx = lower.indexOf(fullQueryLower);
  if (exactIdx !== -1) {
    score += 100;
    if (exactIdx === 0) score += 25;
  }
  for (const token of tokens) {
    const idx = lower.indexOf(token);
    if (idx !== -1) {
      score += 20;
      if (idx === 0 || /\s/.test(lower[idx - 1])) {
        score += 10;
      }
    }
  }
  return score;
}

export function stripMarkdownForSearch(markdown: string): string {
  return markdown
    .replace(/```[a-zA-Z0-9_-]*\n?/g, ' ')
    .replace(/```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildHighlightedSegments(
  source: string,
  query: string,
  maxLength = 160
): HighlightSegment[] {
  const clean = stripMarkdownForSearch(source);
  if (!clean) return [];

  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) {
    return [
      {
        text:
          clean.length > maxLength
            ? `${clean.slice(0, maxLength - 1).trimEnd()}…`
            : clean,
        match: false,
      },
    ];
  }

  const lower = clean.toLowerCase();
  const fullLower = query.trim().toLowerCase();

  // Locate earliest match to center snippet window
  let firstMatchIndex = lower.indexOf(fullLower);
  if (firstMatchIndex === -1) {
    firstMatchIndex = Infinity;
    for (const token of tokens) {
      const idx = lower.indexOf(token);
      if (idx !== -1 && idx < firstMatchIndex) {
        firstMatchIndex = idx;
      }
    }
    if (firstMatchIndex === Infinity) firstMatchIndex = 0;
  }

  let start = 0;
  let end = clean.length;
  if (clean.length > maxLength) {
    const contextBefore = Math.floor(maxLength * 0.32);
    start = Math.max(0, firstMatchIndex - contextBefore);
    end = Math.min(clean.length, start + maxLength);
    if (end - start < maxLength) {
      start = Math.max(0, end - maxLength);
    }
    // Snap start to word boundary if possible
    if (start > 0) {
      const nextSpace = clean.indexOf(' ', start);
      if (nextSpace !== -1 && nextSpace < firstMatchIndex && nextSpace - start < 16) {
        start = nextSpace + 1;
      }
    }
  }

  let windowText = clean.slice(start, end);
  if (start > 0) windowText = `…${windowText}`;
  if (end < clean.length) windowText = `${windowText.trimEnd()}…`;

  // Highlight all matching tokens (longest first to avoid partial overlaps)
  const sortedTokens = [...new Set(tokens)].sort((a, b) => b.length - a.length);
  const escaped = sortedTokens.map((t) =>
    t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  );
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');

  const parts = windowText.split(regex).filter((p) => p.length > 0);
  return parts.map((part) => ({
    text: part,
    match: sortedTokens.includes(part.toLowerCase()),
  }));
}

function messagePassesFilter(msg: Message, filter: SearchFilter): boolean {
  switch (filter) {
    case 'main':
      return msg.parentId === null;
    case 'threads':
      return msg.parentId !== null;
    case 'pinned':
      return msg.isPinned;
    case 'media':
      return Boolean(msg.image) || Boolean(msg.attachments && msg.attachments.length > 0);
    default:
      return true;
  }
}

export function searchMessagesInChat(
  messages: Message[],
  query: string,
  filter: 'all' | 'main' | 'threads' = 'all'
): Message[] {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  return messages
    .filter((msg) => {
      if (filter === 'main' && msg.parentId !== null) return false;
      if (filter === 'threads' && msg.parentId === null) return false;

      const attachmentNames = (msg.attachments ?? [])
        .map((a) => a.name)
        .join(' ');
      const combined = [
        msg.content,
        msg.image?.prompt ?? '',
        attachmentNames,
      ]
        .filter(Boolean)
        .join(' ');

      return matchesAllTokens(combined, tokens);
    })
    .sort((a, b) => a.createdAt - b.createdAt);
}

export function searchWorkspace({
  chats,
  messages,
  query,
  scope,
  activeChatId,
  filter,
}: {
  chats: Chat[];
  messages: Message[];
  query: string;
  scope: 'all' | 'current';
  activeChatId: string | null;
  filter: SearchFilter;
}): { chatMatches: ChatSearchMatch[]; messageMatches: MessageSearchMatch[] } {
  const tokens = tokenizeQuery(query);
  const fullLower = query.trim().toLowerCase();
  if (tokens.length === 0) {
    return { chatMatches: [], messageMatches: [] };
  }

  const chatMap = new Map<string, Chat>();
  for (const c of chats) {
    chatMap.set(c.id, c);
  }

  const msgCounts = new Map<string, { total: number; pinned: number }>();
  for (const m of messages) {
    const entry = msgCounts.get(m.chatId) ?? { total: 0, pinned: 0 };
    entry.total += 1;
    if (m.isPinned) entry.pinned += 1;
    msgCounts.set(m.chatId, entry);
  }

  const chatMatches: ChatSearchMatch[] = [];
  if (scope === 'all' && filter === 'all') {
    for (const chat of chats) {
      if (matchesAllTokens(chat.title, tokens)) {
        const stats = msgCounts.get(chat.id) ?? { total: 0, pinned: 0 };
        chatMatches.push({
          kind: 'chat',
          chat,
          score: computeScore(chat.title, fullLower, tokens) + 15,
          messageCount: stats.total,
          pinnedCount: stats.pinned,
        });
      }
    }
    chatMatches.sort((a, b) => b.score - a.score || b.chat.createdAt - a.chat.createdAt);
  }

  const messageMatches: MessageSearchMatch[] = [];
  for (const msg of messages) {
    if (scope === 'current' && msg.chatId !== activeChatId) continue;
    if (!messagePassesFilter(msg, filter)) continue;
    const chat = chatMap.get(msg.chatId);
    if (!chat) continue;

    const attachmentNames = (msg.attachments ?? [])
      .map((a) => a.name)
      .join(', ');
    const imagePrompt = msg.image?.prompt ?? '';
    const combined = [msg.content, imagePrompt, attachmentNames]
      .filter(Boolean)
      .join(' ');

    if (!matchesAllTokens(combined, tokens)) continue;

    let matchedIn: 'content' | 'image' | 'attachment' = 'content';
    let snippetSource = msg.content;

    if (msg.content && matchesAllTokens(msg.content, tokens)) {
      matchedIn = 'content';
      snippetSource = msg.content;
    } else if (imagePrompt && matchesAllTokens(imagePrompt, tokens)) {
      matchedIn = 'image';
      snippetSource = `Image: ${imagePrompt}`;
    } else if (attachmentNames && matchesAllTokens(attachmentNames, tokens)) {
      matchedIn = 'attachment';
      snippetSource = `Attached: ${attachmentNames}`;
    } else {
      snippetSource = msg.content || (imagePrompt ? `Image: ${imagePrompt}` : `Attached: ${attachmentNames}`);
    }

    const baseScore = computeScore(combined, fullLower, tokens);
    const activeBonus = msg.chatId === activeChatId ? 8 : 0;
    const pinBonus = msg.isPinned ? 5 : 0;

    messageMatches.push({
      kind: 'message',
      message: msg,
      chat,
      score: baseScore + activeBonus + pinBonus,
      matchedIn,
      snippetSource,
    });
  }

  messageMatches.sort(
    (a, b) => b.score - a.score || b.message.createdAt - a.message.createdAt
  );

  return {
    chatMatches: chatMatches.slice(0, 8),
    messageMatches: messageMatches.slice(0, 40),
  };
}
