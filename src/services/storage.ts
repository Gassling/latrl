import { Chat, Message } from '../types/threadmind';

const CHATS_KEY = 'threadmind:chats:v1';
const MESSAGES_KEY = 'threadmind:messages:v1';
const ACTIVE_CHAT_KEY = 'threadmind:activeChatId:v1';

export interface PersistedWorkspace {
  chats: Chat[];
  messages: Message[];
  activeChatId: string | null;
}

function createFreshWorkspace(): PersistedWorkspace {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `chat-${crypto.randomUUID()}`
      : `chat-${Date.now()}`;

  const initialChat: Chat = {
    id,
    title: 'Untitled chat',
    createdAt: Date.now(),
  };

  return {
    chats: [initialChat],
    messages: [],
    activeChatId: initialChat.id,
  };
}

export function loadWorkspace(): PersistedWorkspace {
  try {
    const rawChats = localStorage.getItem(CHATS_KEY);
    const rawMessages = localStorage.getItem(MESSAGES_KEY);
    const savedActiveChatId = localStorage.getItem(ACTIVE_CHAT_KEY);

    if (rawChats === null || rawMessages === null) {
      const fresh = createFreshWorkspace();
      saveWorkspace(fresh);
      return fresh;
    }

    const parsedChats = JSON.parse(rawChats) as Chat[];
    const parsedMessages = JSON.parse(rawMessages) as Message[];

    const chats = Array.isArray(parsedChats) ? parsedChats : [];
    const messages = Array.isArray(parsedMessages) ? parsedMessages : [];

    const validActive =
      savedActiveChatId && chats.some((c) => c.id === savedActiveChatId)
        ? savedActiveChatId
        : (chats[0]?.id ?? null);

    return { chats, messages, activeChatId: validActive };
  } catch {
    return createFreshWorkspace();
  }
}

export function saveWorkspace(data: PersistedWorkspace): void {
  try {
    localStorage.setItem(CHATS_KEY, JSON.stringify(data.chats));
    localStorage.setItem(MESSAGES_KEY, JSON.stringify(data.messages));
    if (data.activeChatId) {
      localStorage.setItem(ACTIVE_CHAT_KEY, data.activeChatId);
    } else {
      localStorage.removeItem(ACTIVE_CHAT_KEY);
    }
  } catch {
    // Ignore quota errors silently so UI stays responsive
  }
}
