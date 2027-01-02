import {
  ArrowDown,
  Code2,
  Image as ImageIcon,
  Menu,
  MessageSquare,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Composer, ComposerMode } from './components/Composer';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { LocalSearchBar, LocalSearchScope } from './components/LocalSearchBar';
import { MessageItem } from './components/MessageItem';
import { RightPanel } from './components/RightPanel';
import { SettingsModal } from './components/SettingsModal';
import { SetupGuide } from './components/SetupGuide';
import { Sidebar } from './components/Sidebar';
import {
  applyAppUpdate,
  ApplyUpdateResult,
  checkForAppUpdates,
  checkServerHealth,
  ContextAttachment,
  generateImage,
  streamGeminiReply,
  summarizeThread,
  UpdateStatus,
} from './services/api';
import {
  clearAllImageDataUrls,
  deleteImageDataUrls,
  loadAllImageDataUrls,
  saveImageDataUrl,
} from './services/imageStore';
import {
  applyPreviewSeedIfNeeded,
  isAiStudioPreviewHost,
} from './services/previewSeed';
import { loadWorkspace, saveWorkspace } from './services/storage';
import {
  clampEffortForModel,
  EFFORT_DETAILS,
  getModelDisplayName,
  loadSavedEffort,
  loadSavedModel,
  saveEffort,
  saveModel,
  TextModelId,
  ThinkingEffort,
} from './types/models';
import { loadSavedTheme, saveTheme, ThemeId } from './types/theme';
import {
  Chat,
  IMAGE_MODEL,
  ImageAspectRatio,
  Message,
  MessageAttachment,
  MessageImage,
  RightPanelState,
  ThreadSummary,
} from './types/threadmind';
import { extractPreviewArtifacts, PreviewArtifact } from './utils/artifacts';
import {
  extractBase64FromDataUrl,
  PendingAttachment,
} from './utils/attachments';
import { searchMessagesInChat } from './utils/search';

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function deriveChatTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= 44) return cleaned;
  const sliced = cleaned.slice(0, 44);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function parseDataUrl(
  dataUrl: string
): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function resolveAttachmentsForContext(
  attachments: MessageAttachment[] | undefined,
  cache: Record<string, string>,
  includeBinary: boolean
): ContextAttachment[] {
  if (!attachments || attachments.length === 0) return [];
  const resolved: ContextAttachment[] = [];

  for (const att of attachments) {
    const payload = cache[att.id];
    if (!payload) continue;

    if (att.kind === 'text') {
      resolved.push({
        name: att.name,
        mimeType: att.mimeType,
        kind: 'text',
        data: payload,
      });
    } else if (includeBinary && (att.kind === 'image' || att.kind === 'pdf')) {
      const base64 = extractBase64FromDataUrl(payload);
      if (base64) {
        resolved.push({
          name: att.name,
          mimeType: att.mimeType,
          kind: att.kind,
          data: base64,
        });
      }
    }
  }

  return resolved;
}

const STARTER_PROMPTS: Array<{
  title: string;
  text: string;
  mode: ComposerMode;
}> = [
  {
    title: 'Build an app',
    text: 'Build a clean daily habit tracker where I can add goals, check them off, and see my streak.',
    mode: 'build',
  },
  {
    title: 'Generate an image',
    text: 'Draw a cozy wooden cabin in a snowy pine forest at sunset with warm glowing windows.',
    mode: 'image',
  },
  {
    title: 'Talk through an idea',
    text: 'Help me plan a 4-day trip to Lisbon with neighborhoods to stay in, food spots, and a day trip.',
    mode: 'chat',
  },
];

export default function App() {
  const boot = useMemo(() => {
    const loaded = loadWorkspace();
    const seeded = applyPreviewSeedIfNeeded(loaded);
    if (seeded) {
      saveWorkspace(seeded.workspace);
      return {
        workspace: seeded.workspace,
        initialRightPanel: seeded.initialRightPanel,
      };
    }
    // If preview showcase chats are already loaded in this preview session, open the featured thread on boot
    const hasShowcaseThread =
      isAiStudioPreviewHost() &&
      loaded.activeChatId === 'preview-chat-pricing' &&
      loaded.messages.some((m) => m.id === 'preview-msg-pricing-a1');
    return {
      workspace: loaded,
      initialRightPanel: hasShowcaseThread
        ? ({
            mode: 'thread',
            parentMessageId: 'preview-msg-pricing-a1',
          } as RightPanelState)
        : ({ mode: 'closed' } as RightPanelState),
    };
  }, []);
  const [chats, setChats] = useState<Chat[]>(boot.workspace.chats);
  const [messages, setMessages] = useState<Message[]>(boot.workspace.messages);
  const [activeChatId, setActiveChatId] = useState<string | null>(
    boot.workspace.activeChatId
  );

  // Hydrated IndexedDB image data URLs keyed by MessageImage.id
  const [imageCache, setImageCache] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    loadAllImageDataUrls().then((stored) => {
      if (active && Object.keys(stored).length > 0) {
        setImageCache((prev) => ({ ...stored, ...prev }));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // WCAG AA Appearance theme
  const [themeId, setThemeId] = useState<ThemeId>(() => loadSavedTheme());

  useEffect(() => {
    document.documentElement.dataset.theme = themeId;
    saveTheme(themeId);
  }, [themeId]);

  // First-run setup guide (only shown on unconfigured local installs without GEMINI_API_KEY)
  const [serverConfigured, setServerConfigured] = useState<boolean>(true);
  const [setupDismissed, setSetupDismissed] = useState<boolean>(false);
  const [manualSetupGuideOpen, setManualSetupGuideOpen] =
    useState<boolean>(false);
  const [setupGuideMode, setSetupGuideMode] = useState<'setup' | 'billing'>(
    'setup'
  );
  const [checkingSetup, setCheckingSetup] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);

  // Automatic version check on launch & one-click local update state
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [applyingUpdate, setApplyingUpdate] = useState<boolean>(false);
  const [updateResult, setUpdateResult] = useState<ApplyUpdateResult | null>(
    null
  );
  const [updateError, setUpdateError] = useState<string | null>(null);

  const recheckServerConfig = useCallback(async () => {
    setCheckingSetup(true);
    try {
      const { configured } = await checkServerHealth();
      setServerConfigured(configured);
      if (configured) {
        setManualSetupGuideOpen(false);
      }
    } finally {
      setCheckingSetup(false);
    }
  }, []);

  const handleCheckForUpdates = useCallback(async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const status = await checkForAppUpdates(true);
      if (status) {
        setUpdateStatus(status);
      }
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  const handleApplyUpdate = useCallback(async () => {
    setApplyingUpdate(true);
    setUpdateError(null);
    try {
      const result = await applyAppUpdate();
      setUpdateResult(result);
      setUpdateStatus((prev) =>
        prev
          ? {
              ...prev,
              currentVersion: result.version,
              latestVersion: result.version,
              commitsBehind: 0,
              hasUpdate: false,
            }
          : prev
      );
      if (!result.needsServerRestart) {
        window.setTimeout(async () => {
          try {
            if ('serviceWorker' in navigator) {
              const regs = await navigator.serviceWorker.getRegistrations();
              await Promise.all(regs.map((r) => r.unregister()));
            }
            if ('caches' in window) {
              const keys = await window.caches.keys();
              await Promise.all(keys.map((k) => window.caches.delete(k)));
            }
          } catch {
            // Ignore cache cleanup errors
          }
          window.location.reload();
        }, 700);
      }
    } catch (err) {
      setUpdateError(
        err instanceof Error ? err.message : 'Unable to apply update.'
      );
      setSettingsOpen(true);
    } finally {
      setApplyingUpdate(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    checkServerHealth().then(({ configured }) => {
      if (active) {
        setServerConfigured(configured);
      }
    });
    checkForAppUpdates(false).then((status) => {
      if (active && status) {
        setUpdateStatus(status);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Right panel is hidden by default (opens featured thread automatically in AI Studio preview)
  const [rightPanel, setRightPanel] = useState<RightPanelState>(
    boot.initialRightPanel
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Composer mode (chat | build | image), image aspect ratio, model & thinking effort
  const [composerMode, setComposerMode] = useState<ComposerMode>('chat');
  const [aspectRatio, setAspectRatio] = useState<ImageAspectRatio>('1:1');
  const [selectedModel, setSelectedModel] = useState<TextModelId>(() =>
    loadSavedModel()
  );
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort>(() =>
    loadSavedEffort(loadSavedModel())
  );

  const handleChangeModel = useCallback((nextModel: TextModelId) => {
    setSelectedModel(nextModel);
    saveModel(nextModel);
    setThinkingEffort((prev) => {
      const clamped = clampEffortForModel(nextModel, prev);
      saveEffort(clamped);
      return clamped;
    });
  }, []);

  const handleChangeThinkingEffort = useCallback(
    (nextEffort: ThinkingEffort) => {
      setThinkingEffort(nextEffort);
      saveEffort(nextEffort);
    },
    []
  );

  // Streaming / generating state
  const [streamingTarget, setStreamingTarget] = useState<{
    messageId: string;
    scope: 'main' | 'thread';
    kind: 'text' | 'image';
    chatId: string;
    parentId: string | null;
  } | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [mainError, setMainError] = useState<string | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summarizeError, setSummarizeError] = useState<string | null>(null);

  // Jump-to-message highlight & scroll-to-bottom state
  const [highlightedMessageId, setHighlightedMessageId] = useState<
    string | null
  >(null);
  const highlightTimerRef = useRef<number | null>(null);
  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const mainBottomRef = useRef<HTMLDivElement | null>(null);
  const [showMainScrollDown, setShowMainScrollDown] = useState(false);

  // Desktop collapsible sidebar state (persisted locally)
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState<boolean>(
    () => {
      try {
        return localStorage.getItem('latrl.sidebarCollapsed') === '1';
      } catch {
        return false;
      }
    }
  );

  useEffect(() => {
    try {
      localStorage.setItem(
        'latrl.sidebarCollapsed',
        desktopSidebarCollapsed ? '1' : '0'
      );
    } catch {
      // Ignore storage write errors
    }
  }, [desktopSidebarCollapsed]);

  // Inline chat title rename in header
  const [isEditingHeaderTitle, setIsEditingHeaderTitle] = useState(false);
  const [headerTitleDraft, setHeaderTitleDraft] = useState('');
  const headerTitleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setIsEditingHeaderTitle(false);
    setShowMainScrollDown(false);
  }, [activeChatId]);

  useEffect(() => {
    if (isEditingHeaderTitle && headerTitleInputRef.current) {
      headerTitleInputRef.current.focus();
      headerTitleInputRef.current.select();
    }
  }, [isEditingHeaderTitle]);

  // Global & Local Search state
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [globalSearchInitialQuery, setGlobalSearchInitialQuery] = useState('');
  const [globalSearchInitialScope, setGlobalSearchInitialScope] = useState<
    'all' | 'current'
  >('all');

  const [localSearchOpen, setLocalSearchOpen] = useState(false);
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [localSearchScope, setLocalSearchScope] =
    useState<LocalSearchScope>('all');
  const [localSearchIndex, setLocalSearchIndex] = useState(0);
  const [localSearchFocusNonce, setLocalSearchFocusNonce] = useState(0);

  // Debounced localStorage persistence for chats & message metadata
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveWorkspace({ chats, messages, activeChatId });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [chats, messages, activeChatId]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeChatId) ?? null,
    [chats, activeChatId]
  );

  const activeChatMessages = useMemo(
    () =>
      activeChatId
        ? messages
            .filter((m) => m.chatId === activeChatId)
            .sort((a, b) => a.createdAt - b.createdAt)
        : [],
    [messages, activeChatId]
  );

  const mainMessages = useMemo(
    () => activeChatMessages.filter((m) => m.parentId === null),
    [activeChatMessages]
  );

  const pinnedMessages = useMemo(
    () => activeChatMessages.filter((m) => m.isPinned),
    [activeChatMessages]
  );

  const replyCountsByParent = useMemo(() => {
    const counts = new Map<string, number>();
    for (const msg of activeChatMessages) {
      if (msg.parentId !== null) {
        counts.set(msg.parentId, (counts.get(msg.parentId) ?? 0) + 1);
      }
    }
    return counts;
  }, [activeChatMessages]);

  const threadSummaries = useMemo<ThreadSummary[]>(() => {
    const repliesByParent = new Map<string, Message[]>();
    const mainById = new Map<string, Message>();

    for (const msg of activeChatMessages) {
      if (msg.parentId === null) {
        mainById.set(msg.id, msg);
      } else {
        const list = repliesByParent.get(msg.parentId);
        if (list) {
          list.push(msg);
        } else {
          repliesByParent.set(msg.parentId, [msg]);
        }
      }
    }

    const summaries: ThreadSummary[] = [];
    for (const [parentId, replies] of repliesByParent.entries()) {
      const parentMessage = mainById.get(parentId);
      if (!parentMessage || replies.length === 0) continue;
      const lastReply = replies[replies.length - 1];
      summaries.push({
        parentMessage,
        replyCount: replies.length,
        lastReply,
        lastActivityAt: lastReply.createdAt,
      });
    }

    summaries.sort((a, b) => b.lastActivityAt - a.lastActivityAt);
    return summaries;
  }, [activeChatMessages]);

  const activeThreadParent = useMemo(() => {
    if (rightPanel.mode !== 'thread') return null;
    return (
      activeChatMessages.find((m) => m.id === rightPanel.parentMessageId) ??
      null
    );
  }, [rightPanel, activeChatMessages]);

  const activeThreadReplies = useMemo(() => {
    if (rightPanel.mode !== 'thread') return [];
    return activeChatMessages.filter(
      (m) => m.parentId === rightPanel.parentMessageId
    );
  }, [rightPanel, activeChatMessages]);

  const stopActiveStream = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setStreamingTarget(null);
  }, []);

  const triggerHighlight = useCallback((messageId: string) => {
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    setHighlightedMessageId(null);
    requestAnimationFrame(() => {
      const targetEl = document.getElementById(`msg-${messageId}`);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setHighlightedMessageId(messageId);
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedMessageId(null);
      }, 2100);
    });
  }, []);

  // Local search matches within the active chat (main + threads)
  const localSearchMatches = useMemo(() => {
    if (!localSearchOpen || !localSearchQuery.trim()) return [];
    return searchMessagesInChat(
      activeChatMessages,
      localSearchQuery,
      localSearchScope
    );
  }, [localSearchOpen, localSearchQuery, localSearchScope, activeChatMessages]);

  const localSearchMatchIds = useMemo(() => {
    if (!localSearchOpen || localSearchMatches.length === 0) return undefined;
    return new Set(localSearchMatches.map((m) => m.id));
  }, [localSearchOpen, localSearchMatches]);

  const clampedLocalSearchIndex =
    localSearchMatches.length === 0
      ? 0
      : Math.min(localSearchIndex, localSearchMatches.length - 1);

  const activeLocalMatch =
    localSearchMatches[clampedLocalSearchIndex] ?? null;

  useEffect(() => {
    setLocalSearchIndex(0);
  }, [localSearchQuery, localSearchScope, activeChatId]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (Global Search), Cmd/Ctrl+F (Local Search), Cmd/Ctrl+\ (Toggle Sidebar)
  useEffect(() => {
    const handleGlobalKeyDown = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchInitialQuery(localSearchOpen ? localSearchQuery : '');
        setGlobalSearchInitialScope('all');
        setGlobalSearchOpen((prev) => !prev);
      } else if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'f' &&
        activeChatId
      ) {
        e.preventDefault();
        setGlobalSearchOpen(false);
        setLocalSearchOpen(true);
        setLocalSearchFocusNonce((n) => n + 1);
      } else if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        setDesktopSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [activeChatId, localSearchOpen, localSearchQuery]);

  // Scroll & open thread smoothly when stepping through local search matches
  useEffect(() => {
    if (!localSearchOpen || !activeLocalMatch) return;
    if (activeLocalMatch.parentId !== null) {
      setRightPanel({
        mode: 'thread',
        parentMessageId: activeLocalMatch.parentId,
      });
    }
    const timer = window.setTimeout(() => {
      const targetEl = document.getElementById(`msg-${activeLocalMatch.id}`);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, activeLocalMatch.parentId !== null ? 80 : 30);
    return () => window.clearTimeout(timer);
  }, [localSearchOpen, activeLocalMatch?.id, activeLocalMatch?.parentId]);

  const handleOpenGlobalSearch = useCallback(
    (initialQuery = '', initialScope: 'all' | 'current' = 'all') => {
      setGlobalSearchInitialQuery(initialQuery);
      setGlobalSearchInitialScope(initialScope);
      setGlobalSearchOpen(true);
    },
    []
  );

  const handleToggleLocalSearch = useCallback(() => {
    setLocalSearchOpen((prev) => {
      if (!prev) {
        setLocalSearchFocusNonce((n) => n + 1);
        return true;
      }
      return false;
    });
  }, []);

  const handleLocalSearchNext = useCallback(() => {
    if (localSearchMatches.length === 0) return;
    setLocalSearchIndex((prev) => (prev + 1) % localSearchMatches.length);
  }, [localSearchMatches.length]);

  const handleLocalSearchPrev = useCallback(() => {
    if (localSearchMatches.length === 0) return;
    setLocalSearchIndex(
      (prev) =>
        (prev - 1 + localSearchMatches.length) % localSearchMatches.length
    );
  }, [localSearchMatches.length]);

  // --- Chat management ---
  const handleSelectChat = useCallback(
    (chatId: string) => {
      if (chatId === activeChatId) return;
      stopActiveStream();
      setActiveChatId(chatId);
      setRightPanel({ mode: 'closed' });
      setLocalSearchOpen(false);
      setLocalSearchQuery('');
      setMainError(null);
      setThreadError(null);
      setSummarizeError(null);
    },
    [activeChatId, stopActiveStream]
  );

  const handleCreateChat = useCallback(() => {
    stopActiveStream();
    const newChat: Chat = {
      id: generateId('chat'),
      title: 'Untitled chat',
      createdAt: Date.now(),
    };
    setChats((prev) => [newChat, ...prev]);
    setActiveChatId(newChat.id);
    setRightPanel({ mode: 'closed' });
    setLocalSearchOpen(false);
    setLocalSearchQuery('');
    setMainError(null);
    setThreadError(null);
    setSummarizeError(null);
  }, [stopActiveStream]);

  const handleRenameChat = useCallback((chatId: string, newTitle: string) => {
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, title: newTitle } : c))
    );
  }, []);

  const handleDeleteChat = useCallback(
    (chatId: string) => {
      if (streamingTarget?.chatId === chatId) {
        stopActiveStream();
      }
      const mediaIdsToRemove: string[] = [];
      for (const m of messages) {
        if (m.chatId !== chatId) continue;
        if (m.image) mediaIdsToRemove.push(m.image.id);
        if (m.attachments) {
          for (const att of m.attachments) {
            mediaIdsToRemove.push(att.id);
          }
        }
      }
      if (mediaIdsToRemove.length > 0) {
        deleteImageDataUrls(mediaIdsToRemove);
        setImageCache((prev) => {
          const next = { ...prev };
          for (const id of mediaIdsToRemove) {
            delete next[id];
          }
          return next;
        });
      }

      setChats((prev) => {
        const remaining = prev.filter((c) => c.id !== chatId);
        if (activeChatId === chatId) {
          setActiveChatId(remaining[0]?.id ?? null);
          setRightPanel({ mode: 'closed' });
        }
        return remaining;
      });
      setMessages((prev) => prev.filter((m) => m.chatId !== chatId));
    },
    [activeChatId, messages, streamingTarget, stopActiveStream]
  );

  const handleExportBackup = useCallback(() => {
    const payload = {
      app: 'LATRL',
      exportedAt: new Date().toISOString(),
      chats,
      messages,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `latrl-backup-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [chats, messages]);

  const handleClearAllChats = useCallback(() => {
    stopActiveStream();
    clearAllImageDataUrls();
    setImageCache({});
    const freshChat: Chat = {
      id: generateId('chat'),
      title: 'Untitled chat',
      createdAt: Date.now(),
    };
    setChats([freshChat]);
    setMessages([]);
    setActiveChatId(freshChat.id);
    setRightPanel({ mode: 'closed' });
    setLocalSearchOpen(false);
    setLocalSearchQuery('');
    setMainError(null);
    setThreadError(null);
    setSummarizeError(null);
  }, [stopActiveStream]);

  // --- Pinning & Right Panel navigation ---
  const handleTogglePin = useCallback((messageId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, isPinned: !m.isPinned } : m
      )
    );
  }, []);

  const handleOpenThread = useCallback((parentMessageId: string) => {
    setThreadError(null);
    setSummarizeError(null);
    setRightPanel({ mode: 'thread', parentMessageId });
  }, []);

  const handleOpenPreview = useCallback(
    (messageId: string, artifact: PreviewArtifact) => {
      setRightPanel({ mode: 'preview', messageId, artifact });
    },
    []
  );

  const handleOpenImagePreview = useCallback(
    (messageId: string, image: MessageImage) => {
      setRightPanel({ mode: 'image', messageId, image });
    },
    []
  );

  const handleTogglePinnedPanel = useCallback(() => {
    setRightPanel((prev) =>
      prev.mode === 'pinned' ? { mode: 'closed' } : { mode: 'pinned' }
    );
  }, []);

  const handleToggleThreadsPanel = useCallback(() => {
    setRightPanel((prev) =>
      prev.mode === 'threads' ? { mode: 'closed' } : { mode: 'threads' }
    );
  }, []);

  const handleShowAllThreads = useCallback(() => {
    setRightPanel({ mode: 'threads' });
  }, []);

  const handleMainScroll = useCallback(() => {
    const el = mainScrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowMainScrollDown(distance > 180);
  }, []);

  const scrollMainToBottom = useCallback(() => {
    mainBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    setShowMainScrollDown(false);
  }, []);

  const startHeaderTitleRename = useCallback(() => {
    if (!activeChat) return;
    setHeaderTitleDraft(activeChat.title);
    setIsEditingHeaderTitle(true);
  }, [activeChat]);

  const commitHeaderTitleRename = useCallback(() => {
    if (!activeChat || !isEditingHeaderTitle) return;
    const trimmed = headerTitleDraft.trim();
    if (trimmed && trimmed !== activeChat.title) {
      handleRenameChat(activeChat.id, trimmed);
    }
    setIsEditingHeaderTitle(false);
  }, [activeChat, handleRenameChat, headerTitleDraft, isEditingHeaderTitle]);

  const cancelHeaderTitleRename = useCallback(() => {
    setIsEditingHeaderTitle(false);
    setHeaderTitleDraft('');
  }, []);

  const handleJumpToMessage = useCallback(
    (message: Message) => {
      const switchingChat = message.chatId !== activeChatId;
      if (switchingChat) {
        stopActiveStream();
        setActiveChatId(message.chatId);
        setLocalSearchOpen(false);
        setLocalSearchQuery('');
        setMainError(null);
        setThreadError(null);
        setSummarizeError(null);
      }

      const delay = switchingChat ? 120 : 80;
      if (message.parentId !== null) {
        setRightPanel({ mode: 'thread', parentMessageId: message.parentId });
        window.setTimeout(() => {
          triggerHighlight(message.id);
        }, delay);
      } else {
        if (switchingChat || window.innerWidth < 768) {
          setRightPanel({ mode: 'closed' });
        }
        window.setTimeout(() => {
          triggerHighlight(message.id);
        }, delay);
      }
    },
    [activeChatId, stopActiveStream, triggerHighlight]
  );

  // --- Send message (Text, Build Mode, or Image Generation with strict Context Isolation) ---
  const sendMessage = useCallback(
    async (
      content: string,
      parentId: string | null,
      overrideMode?: ComposerMode,
      pendingAttachments: PendingAttachment[] = []
    ) => {
      if (!activeChatId) return;

      const isThread = parentId !== null;
      const effectiveMode: ComposerMode = overrideMode ?? composerMode;
      const isImageRequest = effectiveMode === 'image';
      const effectiveBuildMode =
        !isImageRequest &&
        (effectiveMode === 'build' ||
          (!isThread && rightPanel.mode === 'preview'));
      const activeArtifactCode =
        !isImageRequest && !isThread && rightPanel.mode === 'preview'
          ? rightPanel.artifact.code
          : undefined;

      if (isThread) {
        setThreadError(null);
      } else {
        setMainError(null);
      }

      stopActiveStream();

      // Persist newly attached file/image payloads in IndexedDB & live cache
      const attachmentMeta: MessageAttachment[] | undefined =
        pendingAttachments.length > 0
          ? pendingAttachments.map(({ payload: _p, ...meta }) => meta)
          : undefined;

      let nextMediaCache = imageCache;
      if (pendingAttachments.length > 0) {
        const addedEntries: Record<string, string> = {};
        for (const att of pendingAttachments) {
          addedEntries[att.id] = att.payload;
          saveImageDataUrl(att.id, att.payload);
        }
        nextMediaCache = { ...imageCache, ...addedEntries };
        setImageCache((prev) => ({ ...prev, ...addedEntries }));
      }

      const now = Date.now();
      const userMsg: Message = {
        id: generateId('msg'),
        chatId: activeChatId,
        parentId,
        role: 'user',
        content,
        attachments: attachmentMeta,
        isPinned: false,
        model: isImageRequest ? IMAGE_MODEL : selectedModel,
        effort: isImageRequest ? undefined : thinkingEffort,
        createdAt: now,
      };

      const assistantMsgId = generateId('msg');
      const assistantPlaceholder: Message = {
        id: assistantMsgId,
        chatId: activeChatId,
        parentId,
        role: 'assistant',
        content: '',
        isPinned: false,
        model: isImageRequest ? IMAGE_MODEL : selectedModel,
        effort: isImageRequest ? undefined : thinkingEffort,
        createdAt: now + 1,
      };

      // Auto-title untitled chats from their first main message or attachment
      if (
        !isThread &&
        activeChat &&
        activeChat.title === 'Untitled chat' &&
        mainMessages.length === 0
      ) {
        const titleSource =
          content.trim() || pendingAttachments[0]?.name || 'Untitled chat';
        const autoTitle = deriveChatTitle(titleSource);
        setChats((prev) =>
          prev.map((c) =>
            c.id === activeChatId ? { ...c, title: autoTitle } : c
          )
        );
      }

      // 1. Local Pins Only for active chat
      const localPinnedContents = activeChatMessages
        .filter((m) => m.isPinned)
        .map((m) => {
          if (m.content.trim()) return m.content;
          if (m.image) return `Pinned image prompt: ${m.image.prompt}`;
          if (m.attachments && m.attachments.length > 0) {
            return `Pinned attached files: ${m.attachments.map((a) => a.name).join(', ')}`;
          }
          return '';
        })
        .filter(Boolean);

      // 2. Context Isolation
      const scopeMessages = !isThread
        ? activeChatMessages.filter((m) => m.parentId === null)
        : [
            ...activeChatMessages.filter((m) => m.id === parentId),
            ...activeChatMessages.filter((m) => m.parentId === parentId),
          ];

      // Include binary attachments for the 3 most recent prior user turns to keep payload lean
      const priorUserIdsWithBinary = new Set(
        scopeMessages
          .filter((m) => m.role === 'user' && m.attachments?.length)
          .slice(-3)
          .map((m) => m.id)
      );

      const priorContextTurns = scopeMessages
        .map((m) => {
          const resolvedAtts =
            m.role === 'user'
              ? resolveAttachmentsForContext(
                  m.attachments,
                  nextMediaCache,
                  priorUserIdsWithBinary.has(m.id)
                )
              : [];
          const textContent =
            m.content.trim() ||
            (m.image
              ? `[Generated image for prompt: ${m.image.prompt}]`
              : '');
          return {
            role: m.role,
            content: textContent,
            ...(resolvedAtts.length > 0 ? { attachments: resolvedAtts } : {}),
          };
        })
        .filter(
          (t) =>
            t.content.length > 0 ||
            (t.attachments && t.attachments.length > 0)
        );

      const currentContextAttachments = resolveAttachmentsForContext(
        attachmentMeta,
        nextMediaCache,
        true
      );

      const contextTurns = [
        ...priorContextTurns,
        {
          role: 'user' as const,
          content,
          ...(currentContextAttachments.length > 0
            ? { attachments: currentContextAttachments }
            : {}),
        },
      ];

      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);

      if (!isThread) {
        requestAnimationFrame(() => {
          mainBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        });
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setStreamingTarget({
        messageId: assistantMsgId,
        scope: isThread ? 'thread' : 'main',
        kind: isImageRequest ? 'image' : 'text',
        chatId: activeChatId,
        parentId,
      });

      // Resolve optional reference image for both explicit Image mode and natural chat edits:
      // 1. Newly uploaded raster image attachment on this message
      // 2. Inspected raster image in RightPanel (Main Chat)
      // 3. Latest raster image in the active chat/thread scope
      let referenceImage: { data: string; mimeType: string } | undefined;
      let hasUploadedImage = false;

      const uploadedImageAtt = pendingAttachments.find(
        (a) => a.kind === 'image' && a.mimeType !== 'image/svg+xml'
      );
      if (uploadedImageAtt) {
        const parsed = parseDataUrl(uploadedImageAtt.payload);
        if (parsed) {
          referenceImage = parsed;
          hasUploadedImage = true;
        }
      } else if (!isThread && rightPanel.mode === 'image') {
        const refUrl = nextMediaCache[rightPanel.image.id];
        const parsed = refUrl ? parseDataUrl(refUrl) : null;
        if (parsed && parsed.mimeType !== 'image/svg+xml') {
          referenceImage = parsed;
        }
      } else {
        const latestImgMsg = [...scopeMessages]
          .reverse()
          .find((m) => m.image && !m.image.usedFallback);
        if (latestImgMsg?.image) {
          const refUrl = nextMediaCache[latestImgMsg.image.id];
          const parsed = refUrl ? parseDataUrl(refUrl) : null;
          if (parsed && parsed.mimeType !== 'image/svg+xml') {
            referenceImage = parsed;
          }
        }
      }

      // --- EXPLICIT IMAGE GENERATION BRANCH (Nano Banana + Free-tier fallback) ---
      if (isImageRequest) {
        const attachedTextSnippets = pendingAttachments
          .filter((a) => a.kind === 'text')
          .map((a) => `Reference notes (${a.name}):\n${a.payload.slice(0, 1200)}`)
          .join('\n\n');

        const baseImagePrompt =
          content.trim() ||
          (referenceImage
            ? 'Create a refined artistic variation of this image.'
            : 'Create a visual illustration based on the attached reference.');

        const fullImagePrompt = attachedTextSnippets
          ? `${baseImagePrompt}\n\n${attachedTextSnippets}`
          : baseImagePrompt;

        try {
          const result = await generateImage({
            prompt: fullImagePrompt,
            aspectRatio,
            pinnedMessages: localPinnedContents,
            recentContext: priorContextTurns.slice(-4),
            referenceImage,
            signal: controller.signal,
          });

          const imageId = generateId('img');
          const messageImage: MessageImage = {
            id: imageId,
            mimeType: result.mimeType,
            aspectRatio: result.aspectRatio,
            prompt: baseImagePrompt,
            usedFallback: result.usedFallback,
            fallbackReason: result.fallbackReason,
          };

          setImageCache((prev) => ({
            ...prev,
            [imageId]: result.imageDataUrl,
          }));
          saveImageDataUrl(imageId, result.imageDataUrl);

          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: result.caption,
                    image: messageImage,
                    model: result.model,
                  }
                : m
            )
          );

          // If inspecting an image in Main Chat, live-update the inspector to the new edit
          if (!isThread && rightPanel.mode === 'image') {
            setRightPanel({
              mode: 'image',
              messageId: assistantMsgId,
              image: messageImage,
            });
          }
        } catch (err) {
          const isAbort =
            err instanceof DOMException && err.name === 'AbortError';
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
          if (!isAbort) {
            const message =
              err instanceof Error
                ? err.message
                : 'Failed to generate image.';
            if (isThread) {
              setThreadError(message);
            } else {
              setMainError(message);
            }
          }
        } finally {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          setStreamingTarget((prev) =>
            prev?.messageId === assistantMsgId ? null : prev
          );
        }
        return;
      }

      // --- TEXT / BUILD / CONTEXTUAL AUTO-IMAGE STREAMING BRANCH ---
      let fullResponseText = '';
      let receivedStreamImage = false;

      try {
        const result = await streamGeminiReply({
          model: selectedModel,
          thinkingLevel: thinkingEffort,
          pinnedMessages: localPinnedContents,
          messages: contextTurns,
          isThread,
          buildMode: effectiveBuildMode,
          activeArtifactCode,
          aspectRatio,
          hasUploadedImage,
          referenceImage,
          signal: controller.signal,
          onDelta: (chunk) => {
            fullResponseText += chunk;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, content: m.content + chunk }
                  : m
              )
            );
          },
          onImageStart: () => {
            setStreamingTarget((prev) =>
              prev?.messageId === assistantMsgId
                ? { ...prev, kind: 'image' }
                : prev
            );
          },
          onImage: (imgResult) => {
            receivedStreamImage = true;
            const imageId = generateId('img');
            const messageImage: MessageImage = {
              id: imageId,
              mimeType: imgResult.mimeType,
              aspectRatio: imgResult.aspectRatio,
              prompt: imgResult.prompt || content.trim(),
              usedFallback: imgResult.usedFallback,
              fallbackReason: imgResult.fallbackReason,
            };

            setImageCache((prev) => ({
              ...prev,
              [imageId]: imgResult.imageDataUrl,
            }));
            saveImageDataUrl(imageId, imgResult.imageDataUrl);

            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? {
                      ...m,
                      content: m.content || imgResult.caption,
                      image: messageImage,
                      model: imgResult.model,
                    }
                  : m
              )
            );

            if (!isThread && rightPanel.mode === 'image') {
              setRightPanel({
                mode: 'image',
                messageId: assistantMsgId,
                image: messageImage,
              });
            }
          },
        });

        if (!fullResponseText && !receivedStreamImage) {
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
          const emptyMsg = 'No response text was returned. Please try again.';
          if (isThread) {
            setThreadError(emptyMsg);
          } else {
            setMainError(emptyMsg);
          }
        } else {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    model: m.model || result.model,
                    effort: receivedStreamImage
                      ? undefined
                      : (result.effort ?? thinkingEffort),
                  }
                : m
            )
          );

          if (effectiveBuildMode && fullResponseText) {
            const generatedArtifacts = extractPreviewArtifacts(fullResponseText);
            const latestArtifact =
              generatedArtifacts[generatedArtifacts.length - 1];
            if (latestArtifact) {
              setRightPanel({
                mode: 'preview',
                messageId: assistantMsgId,
                artifact: latestArtifact,
              });
            }
          }
        }
      } catch (err) {
        const isAbort =
          err instanceof DOMException && err.name === 'AbortError';
        if (!isAbort) {
          const message =
            err instanceof Error
              ? err.message
              : 'Failed to stream response from Gemini.';
          if (isThread) {
            setThreadError(message);
          } else {
            setMainError(message);
          }
          if (!fullResponseText) {
            setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
          }
        } else if (!fullResponseText) {
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId));
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setStreamingTarget((prev) =>
          prev?.messageId === assistantMsgId ? null : prev
        );
      }
    },
    [
      activeChatId,
      activeChat,
      activeChatMessages,
      mainMessages.length,
      composerMode,
      aspectRatio,
      selectedModel,
      thinkingEffort,
      rightPanel,
      imageCache,
      stopActiveStream,
    ]
  );

  // --- Summarize & Post to Main Chat ---
  const handleSummarizeThread = useCallback(async () => {
    if (!activeChatId || rightPanel.mode !== 'thread' || !activeThreadParent) {
      return;
    }

    setSummarizeError(null);
    setIsSummarizing(true);

    const localPinnedContents = activeChatMessages
      .filter((m) => m.isPinned)
      .map((m) => m.content)
      .filter(Boolean);

    const formatTurnText = (m: Message) => {
      if (m.content.trim()) return m.content;
      if (m.image) return `[Image: ${m.image.prompt}]`;
      if (m.attachments && m.attachments.length > 0) {
        return `[Attached files: ${m.attachments.map((a) => a.name).join(', ')}]`;
      }
      return '';
    };

    const threadTurns = [
      {
        role: activeThreadParent.role,
        content: formatTurnText(activeThreadParent),
      },
      ...activeThreadReplies.map((r) => ({
        role: r.role,
        content: formatTurnText(r),
      })),
    ].filter((t) => t.content.trim().length > 0);

    try {
      const { summary, model } = await summarizeThread({
        model: selectedModel,
        pinnedMessages: localPinnedContents,
        threadMessages: threadTurns,
      });

      const summaryMsg: Message = {
        id: generateId('msg'),
        chatId: activeChatId,
        parentId: null,
        role: 'assistant',
        content: summary,
        isPinned: false,
        sourceThreadId: activeThreadParent.id,
        sourceKind: 'summary',
        model,
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, summaryMsg]);

      window.setTimeout(() => {
        triggerHighlight(summaryMsg.id);
      }, 90);
    } catch (err) {
      setSummarizeError(
        err instanceof Error ? err.message : 'Unable to summarize this thread.'
      );
    } finally {
      setIsSummarizing(false);
    }
  }, [
    activeChatId,
    rightPanel.mode,
    activeThreadParent,
    activeChatMessages,
    activeThreadReplies,
    selectedModel,
    triggerHighlight,
  ]);

  // --- Publish an individual threaded message to Main Chat ---
  const handlePublishThreadMessage = useCallback(
    (sourceMessage: Message) => {
      if (!activeChatId) return;

      const publishedMsg: Message = {
        id: generateId('msg'),
        chatId: activeChatId,
        parentId: null,
        role: sourceMessage.role,
        content: sourceMessage.content,
        image: sourceMessage.image,
        attachments: sourceMessage.attachments,
        isPinned: false,
        sourceThreadId: sourceMessage.parentId ?? undefined,
        sourceKind: 'published',
        model: sourceMessage.model,
        effort: sourceMessage.effort,
        createdAt: Date.now(),
      };

      setMessages((prev) => [...prev, publishedMsg]);

      window.setTimeout(() => {
        triggerHighlight(publishedMsg.id);
      }, 90);
    },
    [activeChatId, triggerHighlight]
  );

  const isMainStreaming = streamingTarget?.scope === 'main';
  const isThreadStreaming = streamingTarget?.scope === 'thread';

  const openBillingGuide = useCallback(() => {
    setSetupGuideMode('billing');
    setManualSetupGuideOpen(true);
  }, []);

  if (manualSetupGuideOpen || (!serverConfigured && !setupDismissed)) {
    return (
      <SetupGuide
        mode={manualSetupGuideOpen ? setupGuideMode : 'setup'}
        isChecking={checkingSetup}
        onRecheck={recheckServerConfig}
        dismissLabel={
          serverConfigured ? 'Back to workspace' : 'Explore interface anyway'
        }
        onDismiss={() => {
          setSetupDismissed(true);
          setManualSetupGuideOpen(false);
          setSetupGuideMode('setup');
        }}
      />
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-tm-bg text-tm-text transition-colors duration-150">
      {/* Left Sidebar: Chats + Search + Appearance + Settings */}
      <Sidebar
        chats={chats}
        activeChatId={activeChatId}
        onSelectChat={handleSelectChat}
        onCreateChat={handleCreateChat}
        onRenameChat={handleRenameChat}
        onDeleteChat={handleDeleteChat}
        onOpenGlobalSearch={() => handleOpenGlobalSearch('', 'all')}
        onOpenSettings={() => setSettingsOpen(true)}
        updateStatus={updateStatus}
        isApplyingUpdate={applyingUpdate}
        updateResult={updateResult}
        onApplyUpdate={handleApplyUpdate}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        desktopCollapsed={desktopSidebarCollapsed}
        onToggleDesktopCollapse={() =>
          setDesktopSidebarCollapsed((prev) => !prev)
        }
      />

      {/* Center Panel: Main Chat */}
      <main className="relative flex min-w-0 flex-1 flex-col bg-tm-bg">
        {activeChat ? (
          <>
            {/* Minimal Frosted Top Header: Sidebar Toggle + Inline Chat Title + Find + Threads + Pinned */}
            <header className="z-10 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-tm-border bg-tm-bg/85 px-4 backdrop-blur-md sm:px-6">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text lg:hidden"
                  aria-label="Open chats sidebar"
                >
                  <Menu className="h-4.5 w-4.5" />
                </button>
                {desktopSidebarCollapsed && (
                  <button
                    type="button"
                    onClick={() => setDesktopSidebarCollapsed(false)}
                    className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg text-tm-text-subtle transition-colors hover:bg-tm-hover hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent lg:inline-flex"
                    aria-label="Show sidebar"
                    title="Show sidebar (⌘\)"
                  >
                    <PanelLeftOpen className="h-4 w-4" />
                  </button>
                )}

                {isEditingHeaderTitle ? (
                  <input
                    ref={headerTitleInputRef}
                    type="text"
                    value={headerTitleDraft}
                    onChange={(e) => setHeaderTitleDraft(e.target.value)}
                    onBlur={commitHeaderTitleRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitHeaderTitleRename();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        cancelHeaderTitleRename();
                      }
                    }}
                    aria-label="Rename chat"
                    className="min-w-0 max-w-[380px] flex-1 rounded-lg border border-tm-accent bg-tm-elevated px-2.5 py-1 font-display text-[15px] font-semibold tracking-[-0.015em] text-tm-text outline-none ring-2 ring-tm-accent/20"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={startHeaderTitleRename}
                    title="Click to rename"
                    className="-ml-1.5 min-w-0 max-w-full rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-tm-hover focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-tm-accent"
                  >
                    <h1 className="truncate font-display text-[15.5px] font-semibold tracking-[-0.015em] text-tm-text">
                      {activeChat.title}
                    </h1>
                  </button>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span className="mr-1 hidden text-[12.5px] text-tm-text-subtle sm:inline whitespace-nowrap">
                  {composerMode === 'image'
                    ? 'Nano Banana'
                    : `${getModelDisplayName(selectedModel)} · ${EFFORT_DETAILS[thinkingEffort].shortLabel}`}
                </span>

                <button
                  type="button"
                  onClick={handleToggleLocalSearch}
                  aria-pressed={localSearchOpen}
                  aria-label="Find in this chat"
                  title="Find in this chat (⌘F)"
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent ${
                    localSearchOpen
                      ? 'border-tm-accent-border bg-tm-accent-soft text-tm-accent-text hover:bg-tm-accent-soft-hover'
                      : 'border-tm-border bg-tm-elevated text-tm-text-muted hover:border-tm-border-strong hover:bg-tm-hover hover:text-tm-text'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" />
                </button>

                {threadSummaries.length > 0 && (
                  <button
                    type="button"
                    onClick={handleToggleThreadsPanel}
                    aria-pressed={rightPanel.mode === 'threads'}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap ${
                      rightPanel.mode === 'threads'
                        ? 'border-tm-accent bg-tm-accent text-tm-accent-fg hover:bg-tm-accent-hover'
                        : 'border-tm-border bg-tm-elevated text-tm-text-muted hover:border-tm-border-strong hover:bg-tm-hover hover:text-tm-text'
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>Threads ({threadSummaries.length})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleTogglePinnedPanel}
                  aria-pressed={rightPanel.mode === 'pinned'}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap ${
                    rightPanel.mode === 'pinned'
                      ? 'border-tm-accent bg-tm-accent text-tm-accent-fg hover:bg-tm-accent-hover'
                      : pinnedMessages.length > 0
                        ? 'border-tm-accent-border bg-tm-accent-soft text-tm-accent-text hover:bg-tm-accent-soft-hover'
                        : 'border-tm-border bg-tm-elevated text-tm-text-muted hover:border-tm-border-strong hover:bg-tm-hover hover:text-tm-text'
                  }`}
                >
                  <Pin className="h-3.5 w-3.5" />
                  <span>
                    {pinnedMessages.length > 0
                      ? `Pinned (${pinnedMessages.length})`
                      : 'Pinned'}
                  </span>
                </button>
              </div>
            </header>

            {/* Collapsible Local In-Chat Find Bar */}
            {localSearchOpen && (
              <LocalSearchBar
                query={localSearchQuery}
                onChangeQuery={setLocalSearchQuery}
                scope={localSearchScope}
                onChangeScope={setLocalSearchScope}
                matches={localSearchMatches}
                activeIndex={clampedLocalSearchIndex}
                onPrev={handleLocalSearchPrev}
                onNext={handleLocalSearchNext}
                onPromoteToGlobal={() => {
                  const q = localSearchQuery;
                  setLocalSearchOpen(false);
                  handleOpenGlobalSearch(q, 'all');
                }}
                onClose={() => {
                  setLocalSearchOpen(false);
                  setLocalSearchQuery('');
                }}
                focusNonce={localSearchFocusNonce}
              />
            )}

            {/* Main Chat Stream (parentId === null) */}
            <div className="relative min-h-0 flex-1">
              <div
                ref={mainScrollRef}
                onScroll={handleMainScroll}
                className={`h-full overflow-y-auto tm-scroll ${
                  mainMessages.length === 0 ? 'tm-surface-glow' : ''
                }`}
              >
              {mainMessages.length === 0 ? (
                <div className="mx-auto flex min-h-full max-w-[740px] flex-col justify-center px-5 py-12 sm:px-6">
                  <div className="font-display text-[12.5px] font-semibold tracking-[0.08em] text-tm-accent-text">
                    LATRL
                  </div>

                  <h2 className="mt-2.5 max-w-[24ch] font-display text-[clamp(1.65rem,2.7vw,2.1rem)] font-semibold leading-[1.18] tracking-[-0.03em] text-tm-text [text-wrap:balance]">
                    Think and build in threads.
                  </h2>

                  <p className="mt-3 max-w-[56ch] text-[14.5px] leading-relaxed text-tm-text-subtle">
                    Start a chat, branch side questions into focused threads, or
                    switch to{' '}
                    <span className="font-medium text-tm-text">Build</span> or{' '}
                    <span className="font-medium text-tm-text">Image</span> in
                    the bar below.
                  </p>

                  <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {STARTER_PROMPTS.map((item) => {
                      const Icon =
                        item.mode === 'build'
                          ? Code2
                          : item.mode === 'image'
                            ? ImageIcon
                            : MessageSquare;
                      return (
                        <button
                          key={item.text}
                          type="button"
                          onClick={() => {
                            setComposerMode(item.mode);
                            sendMessage(item.text, null, item.mode);
                          }}
                          className="tm-shadow-card group flex flex-col justify-between rounded-2xl border border-tm-border bg-tm-elevated p-4 text-left transition-all duration-150 hover:-translate-y-0.5 hover:border-tm-accent-border active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent"
                        >
                          <div>
                            <div className="mb-3 inline-flex h-8.5 w-8.5 items-center justify-center rounded-xl bg-tm-accent-soft text-tm-accent-text transition-colors group-hover:bg-tm-accent group-hover:text-tm-accent-fg">
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="font-display text-[14px] font-semibold tracking-[-0.01em] text-tm-text">
                              {item.title}
                            </div>
                            <p className="mt-1.5 line-clamp-3 text-[13px] leading-[1.52] text-tm-text-subtle transition-colors group-hover:text-tm-text-muted">
                              {item.text}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="mx-auto max-w-[780px] space-y-2 px-2 pb-10 pt-6 sm:px-6">
                  {mainMessages.map((msg) => (
                    <MessageItem
                      key={msg.id}
                      message={msg}
                      variant="main"
                      replyCount={replyCountsByParent.get(msg.id) ?? 0}
                      isThreadActive={
                        rightPanel.mode === 'thread' &&
                        rightPanel.parentMessageId === msg.id
                      }
                      isPreviewActive={
                        rightPanel.mode === 'preview' &&
                        rightPanel.messageId === msg.id
                      }
                      isHighlighted={highlightedMessageId === msg.id}
                      isSearchMatch={localSearchMatchIds?.has(msg.id)}
                      isActiveSearchMatch={activeLocalMatch?.id === msg.id}
                      isStreaming={streamingTarget?.messageId === msg.id}
                      isGeneratingImage={
                        streamingTarget?.messageId === msg.id &&
                        streamingTarget.kind === 'image'
                      }
                      mediaCache={imageCache}
                      onReplyInThread={handleOpenThread}
                      onTogglePin={handleTogglePin}
                      onOpenSourceThread={handleOpenThread}
                      onOpenPreview={handleOpenPreview}
                      onOpenImagePreview={handleOpenImagePreview}
                      onOpenBillingGuide={openBillingGuide}
                    />
                  ))}
                  <div ref={mainBottomRef} className="h-6" />
                </div>
              )}
              </div>

              {showMainScrollDown && mainMessages.length > 0 && (
                <button
                  type="button"
                  onClick={scrollMainToBottom}
                  aria-label="Scroll to latest message"
                  title="Jump to bottom"
                  className="tm-shadow-popover absolute bottom-3 left-1/2 z-20 inline-flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full border border-tm-border bg-tm-elevated/95 text-tm-text-muted backdrop-blur-sm transition-all duration-150 hover:border-tm-border-strong hover:text-tm-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Floating Main Chat Composer with soft top scroll fade */}
            <div className="relative shrink-0 bg-tm-bg px-4 pb-5 pt-1 sm:px-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 -top-7 h-7 bg-gradient-to-t from-tm-bg to-transparent"
              />
              <div className="mx-auto max-w-[760px]">
                {mainError && (
                  <div
                    role="alert"
                    className="mb-2.5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-tm-danger-border bg-tm-danger-bg px-3.5 py-2 text-[13px] text-tm-danger"
                  >
                    <span>{mainError}</span>
                    <div className="flex items-center gap-3">
                      {/billing|paid plan/i.test(mainError) && (
                        <button
                          type="button"
                          onClick={openBillingGuide}
                          className="text-xs font-semibold underline whitespace-nowrap"
                        >
                          Add paid plan →
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setMainError(null)}
                        className="text-xs font-medium underline whitespace-nowrap"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

                <Composer
                  placeholder={
                    composerMode === 'image'
                      ? rightPanel.mode === 'image'
                        ? 'Describe edits to refine the inspected image…'
                        : 'Describe an image to generate with Nano Banana…'
                      : rightPanel.mode === 'preview'
                        ? 'Describe changes to refine the live preview…'
                        : composerMode === 'build'
                          ? 'Describe an interactive app, component, or visual to build…'
                          : 'Ask Latrl'
                  }
                  onSend={(text, atts) =>
                    sendMessage(text, null, undefined, atts)
                  }
                  isStreaming={isMainStreaming}
                  onStop={stopActiveStream}
                  autoFocusKey={activeChat.id}
                  mode={composerMode}
                  onChangeMode={setComposerMode}
                  aspectRatio={aspectRatio}
                  onChangeAspectRatio={setAspectRatio}
                  selectedModel={selectedModel}
                  onChangeModel={handleChangeModel}
                  thinkingEffort={thinkingEffort}
                  onChangeThinkingEffort={handleChangeThinkingEffort}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-1 flex-col">
            <header
              className={`flex h-14 shrink-0 items-center border-b border-tm-border px-4 ${
                desktopSidebarCollapsed ? '' : 'lg:hidden'
              }`}
            >
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle hover:bg-tm-hover hover:text-tm-text lg:hidden"
                aria-label="Open chats sidebar"
              >
                <Menu className="h-4.5 w-4.5" />
              </button>
              {desktopSidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => setDesktopSidebarCollapsed(false)}
                  className="hidden h-8 w-8 items-center justify-center rounded-lg text-tm-text-subtle hover:bg-tm-hover hover:text-tm-text lg:inline-flex"
                  aria-label="Show sidebar"
                  title="Show sidebar (⌘\)"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              )}
            </header>
            <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
              <h1 className="font-display text-[20px] font-semibold text-tm-text">
                No active chat
              </h1>
              <p className="mt-1.5 max-w-[36ch] text-[14px] text-tm-text-subtle">
                Create a new chat to start organizing ideas with nested threads,
                pinned context, live previews, and image generation.
              </p>
              <button
                type="button"
                onClick={handleCreateChat}
                className="mt-5 inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-tm-accent pl-3.5 pr-4 text-[13.5px] font-medium leading-none text-tm-accent-fg transition-all duration-150 hover:bg-tm-accent-hover active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tm-accent whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} />
                <span className="translate-y-[0.5px]">New chat</span>
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Right Contextual Panel (Hidden by Default; Threads | Thread | Pinned | Live Preview | Image Inspector) */}
      <RightPanel
        panelState={rightPanel}
        onClose={() => setRightPanel({ mode: 'closed' })}
        parentMessage={activeThreadParent}
        threadReplies={activeThreadReplies}
        onSendThreadMessage={(text, atts) => {
          if (rightPanel.mode === 'thread') {
            sendMessage(text, rightPanel.parentMessageId, undefined, atts);
          }
        }}
        isThreadStreaming={isThreadStreaming}
        streamingMessageId={streamingTarget?.messageId ?? null}
        streamingKind={streamingTarget?.kind ?? null}
        onStopStreaming={stopActiveStream}
        threadError={threadError}
        onSummarizeThread={handleSummarizeThread}
        isSummarizing={isSummarizing}
        summarizeError={summarizeError}
        composerMode={composerMode}
        onChangeComposerMode={setComposerMode}
        aspectRatio={aspectRatio}
        onChangeAspectRatio={setAspectRatio}
        selectedModel={selectedModel}
        onChangeModel={handleChangeModel}
        thinkingEffort={thinkingEffort}
        onChangeThinkingEffort={handleChangeThinkingEffort}
        threadSummaries={threadSummaries}
        onOpenThread={handleOpenThread}
        onShowAllThreads={handleShowAllThreads}
        pinnedMessages={pinnedMessages}
        imageCache={imageCache}
        onTogglePin={handleTogglePin}
        onJumpToMessage={handleJumpToMessage}
        onPublishToMain={handlePublishThreadMessage}
        onOpenPreview={handleOpenPreview}
        onOpenImagePreview={handleOpenImagePreview}
        onOpenBillingGuide={openBillingGuide}
        highlightedMessageId={highlightedMessageId}
        searchMatchIds={localSearchMatchIds}
        activeSearchMatchId={activeLocalMatch?.id ?? null}
        disableThreadAutoFocus={localSearchOpen}
      />

      {/* Global Search Command Palette (Cmd+K / Ctrl+K) */}
      <GlobalSearchModal
        open={globalSearchOpen}
        initialQuery={globalSearchInitialQuery}
        initialScope={globalSearchInitialScope}
        chats={chats}
        messages={messages}
        activeChatId={activeChatId}
        onClose={() => setGlobalSearchOpen(false)}
        onSelectChat={handleSelectChat}
        onJumpToResult={handleJumpToMessage}
      />

      {/* Local-First Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        serverConfigured={serverConfigured}
        isCheckingServer={checkingSetup}
        onRecheckServer={recheckServerConfig}
        onOpenSetupGuide={() => {
          setSetupGuideMode('setup');
          setManualSetupGuideOpen(true);
        }}
        selectedModel={selectedModel}
        onChangeModel={handleChangeModel}
        thinkingEffort={thinkingEffort}
        onChangeThinkingEffort={handleChangeThinkingEffort}
        themeId={themeId}
        onChangeTheme={setThemeId}
        chatCount={chats.length}
        messageCount={messages.length}
        mediaCount={Object.keys(imageCache).length}
        onExportBackup={handleExportBackup}
        onClearAllChats={handleClearAllChats}
        updateStatus={updateStatus}
        isCheckingUpdate={checkingUpdate}
        isApplyingUpdate={applyingUpdate}
        updateResult={updateResult}
        updateError={updateError}
        onCheckForUpdates={handleCheckForUpdates}
        onApplyUpdate={handleApplyUpdate}
      />
    </div>
  );
}
