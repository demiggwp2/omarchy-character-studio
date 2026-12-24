import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Download,
  Edit3,
  Film,
  Image as ImageIcon,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Settings,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  BookOpen,
  X,
} from 'lucide-react';
import type { BotMode, Character, ChatMessage, ChatSession, MediaAttachment, StudioSettings } from '../../shared/types';
import {
  createCharacter,
  createSession,
  deleteCharacter,
  deleteSession,
  fetchCharacters,
  fetchMessages,
  fetchSessions,
  fetchSettings,
  saveSettings,
  streamChat,
  updateCharacter,
  uploadMedia,
} from './api';
import { CharacterModal } from './components/CharacterModal';
import { SettingsModal } from './components/SettingsModal';

const MODE_META: Record<BotMode, { label: string; icon: React.ReactNode; badge: string }> = {
  character: {
    label: 'AI Character',
    icon: <Sparkles className="h-3.5 w-3.5" />,
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  },
  story: {
    label: 'Story Generator',
    icon: <BookOpen className="h-3.5 w-3.5" />,
    badge: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  },
  image_prompt: {
    label: 'Image Prompt',
    icon: <ImageIcon className="h-3.5 w-3.5" />,
    badge: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  },
  custom_agent: {
    label: 'Custom Agent',
    icon: <Terminal className="h-3.5 w-3.5" />,
    badge: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  },
};

export default function App() {
  const [characters, setCharacters] = useState<Character[]>([]);
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [selectedChar, setSelectedChar] = useState<Character | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [chatError, setChatError] = useState('');
  const [chatNotice, setChatNotice] = useState('');
  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<MediaAttachment[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [settings, setSettings] = useState<StudioSettings | null>(null);
  const [showCharModal, setShowCharModal] = useState(false);
  const [editingChar, setEditingChar] = useState<Character | null>(null);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [acknowledgedMatureIds, setAcknowledgedMatureIds] = useState<Set<string>>(new Set());

  const bottomRef = useRef<HTMLDivElement>(null);

  async function loadCharacters() {
    const data = await fetchCharacters(modeFilter, search);
    setCharacters(data);
  }

  useEffect(() => {
    loadCharacters();
  }, [modeFilter, search]);

  useEffect(() => {
    fetchSettings().then(setSettings).catch(console.error);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  async function handleSelectCharacter(char: Character) {
    setSelectedChar(char);
    setChatError('');
    setChatNotice('');
    setPendingAttachments([]);
    const list = await fetchSessions(char.id);
    setSessions(list);
    if (list.length > 0) {
      setActiveSession(list[0]);
      setMessages(await fetchMessages(list[0].id));
    } else {
      const created = await createSession(char.id);
      setSessions([created]);
      setActiveSession(created);
      setMessages(await fetchMessages(created.id));
    }
  }

  async function handleNewSession() {
    if (!selectedChar) return;
    const created = await createSession(selectedChar.id);
    setSessions((prev) => [created, ...prev]);
    setActiveSession(created);
    setMessages(await fetchMessages(created.id));
    setPendingAttachments([]);
    setChatError('');
    setChatNotice('');
  }

  async function handleSelectSession(session: ChatSession) {
    setActiveSession(session);
    setMessages(await fetchMessages(session.id));
    setPendingAttachments([]);
    setChatError('');
    setChatNotice('');
  }

  async function handleDeleteSession(id: string) {
    await deleteSession(id);
    const remaining = sessions.filter((s) => s.id !== id);
    setSessions(remaining);
    if (activeSession?.id === id) {
      if (remaining.length > 0) {
        setActiveSession(remaining[0]);
        setMessages(await fetchMessages(remaining[0].id));
      } else {
        setActiveSession(null);
        setMessages([]);
      }
    }
  }

  async function handleFileAttach(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    setUploadingMedia(true);
    setChatError('');
    try {
      const uploaded: MediaAttachment[] = [];
      for (const file of files) {
        uploaded.push(await uploadMedia(file));
      }
      setPendingAttachments((prev) => [...prev, ...uploaded]);
    } catch (err) {
      setChatError((err as Error).message);
    } finally {
      setUploadingMedia(false);
    }
  }

  async function handleSend(textOverride?: string) {
    const content = (textOverride ?? input).trim();
    const attachmentsToSend = textOverride ? [] : pendingAttachments;
    if ((!content && attachmentsToSend.length === 0) || !activeSession || isStreaming) return;
    setInput('');
    if (!textOverride) setPendingAttachments([]);
    setChatError('');
    setIsStreaming(true);
    setStreamingText('');

    await streamChat(
      activeSession.id,
      content,
      {
        onUserMessage: (msg) => setMessages((prev) => [...prev, msg]),
        onToken: (token) => setStreamingText((prev) => prev + token),
        onNotice: (notice) => setChatNotice(notice),
        onDone: (msg) => {
          setMessages((prev) => [...prev, msg]);
          setStreamingText('');
          setIsStreaming(false);
        },
        onError: (err) => {
          setChatError(err);
          setStreamingText('');
          setIsStreaming(false);
        },
      },
      attachmentsToSend
    );
  }

  function handleExportMarkdown() {
    if (!selectedChar || !activeSession) return;
    const md = [
      `# ${selectedChar.name} — ${activeSession.title}`,
      '',
      ...messages.map((m) => `**${m.role === 'user' ? 'You' : selectedChar.name}**:\n\n${m.content}\n`),
    ].join('\n');
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedChar.name.toLowerCase().replace(/\s+/g, '-')}-session.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const needsMatureAck =
    selectedChar &&
    selectedChar.content_rating === 'mature' &&
    settings?.requireMatureConsent &&
    !acknowledgedMatureIds.has(selectedChar.id);

  return (
    <div className="flex h-screen flex-col bg-[#0b0d10] text-zinc-100">
      {/* Top Bar */}
      <header className="flex items-center justify-between border-b border-zinc-800/80 bg-[#0e1116] px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight text-zinc-100">Omarchy Character Studio</h1>
            <p className="font-mono text-[11px] text-zinc-500">
              {settings ? `${settings.model} @ ${settings.llmBaseUrl}` : 'Local-first AI Studio'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setEditingChar(null);
              setShowCharModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-emerald-400"
          >
            <Plus className="h-3.5 w-3.5" />
            New Persona
          </button>
          <button
            onClick={() => setShowSettingsModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
          >
            <Settings className="h-3.5 w-3.5" />
            Local LLM
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left Sidebar: Gallery / Persona Picker */}
        <aside className="flex w-80 flex-col border-r border-zinc-800/80 bg-[#0e1116]">
          <div className="space-y-2.5 border-b border-zinc-800/80 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search personas or tags..."
                className="w-full rounded-lg border border-zinc-800 bg-[#0b0d10] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1">
              {(['all', 'character', 'story', 'image_prompt', 'custom_agent'] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setModeFilter(m)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                    modeFilter === m
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {m === 'all' ? 'All' : MODE_META[m].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {characters.map((char) => {
              const meta = MODE_META[char.mode];
              const isSelected = selectedChar?.id === char.id;
              return (
                <div
                  key={char.id}
                  onClick={() => handleSelectCharacter(char)}
                  className={`group cursor-pointer rounded-xl border p-3 transition ${
                    isSelected
                      ? 'border-emerald-500/50 bg-emerald-500/5'
                      : 'border-zinc-800/80 bg-[#111419] hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {char.avatar_url ? (
                      <img
                        src={char.avatar_url}
                        alt={char.name}
                        className="h-10 w-10 shrink-0 rounded-lg object-cover ring-1 ring-zinc-700"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-sm font-semibold text-emerald-400">
                        {char.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <h3 className="truncate text-sm font-medium text-zinc-100">{char.name}</h3>
                        <div className="flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingChar(char);
                              setShowCharModal(true);
                            }}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                            title="Edit persona"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              await deleteCharacter(char.id);
                              if (selectedChar?.id === char.id) {
                                setSelectedChar(null);
                                setActiveSession(null);
                                setMessages([]);
                              }
                              loadCharacters();
                            }}
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
                            title="Delete persona"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-xs text-zinc-400">{char.tagline}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${meta.badge}`}
                        >
                          {meta.icon}
                          {meta.label}
                        </span>
                        {char.content_rating === 'mature' && (
                          <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                            Mature
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* Main Chat Area */}
        <main className="flex min-w-0 flex-1 flex-col">
          {!selectedChar ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/30">
                <MessageSquare className="h-7 w-7" />
              </div>
              <h2 className="text-lg font-semibold text-zinc-100">Select a Persona to Begin</h2>
              <p className="mt-1 max-w-md text-sm text-zinc-400">
                Choose one of the 4 paper-inspired modes on the left—AI Character, Story Generator, Image Prompt
                Director, or Custom Agent—or create your own local persona.
              </p>
            </div>
          ) : (
            <>
              {/* Persona Header + Session Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-[#0e1116]/60 px-5 py-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-zinc-100">{selectedChar.name}</h2>
                    {selectedChar.identity_role && (
                      <span className="text-xs text-zinc-500">• {selectedChar.identity_role}</span>
                    )}
                  </div>
                  {selectedChar.personality_traits.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {selectedChar.personality_traits.map((t) => (
                        <span
                          key={t}
                          className="rounded bg-zinc-800/80 px-1.5 py-0.5 text-[10px] text-zinc-300"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={activeSession?.id ?? ''}
                    onChange={(e) => {
                      const s = sessions.find((x) => x.id === e.target.value);
                      if (s) handleSelectSession(s);
                    }}
                    className="max-w-[200px] rounded-lg border border-zinc-800 bg-[#0b0d10] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-emerald-500 focus:outline-none"
                  >
                    {sessions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={handleNewSession}
                    className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800"
                    title="New chat session"
                  >
                    + Session
                  </button>
                  <button
                    onClick={handleExportMarkdown}
                    className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:text-zinc-100"
                    title="Export session as Markdown"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  {activeSession && (
                    <button
                      onClick={() => handleDeleteSession(activeSession.id)}
                      className="rounded-lg border border-zinc-800 bg-zinc-900 p-1.5 text-zinc-400 hover:text-red-400"
                      title="Delete current session"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Mature Boundary Banner (RQ3) */}
              {needsMatureAck ? (
                <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                  <div className="max-w-md rounded-xl border border-amber-500/30 bg-amber-500/5 p-6">
                    <ShieldAlert className="mx-auto mb-3 h-8 w-8 text-amber-400" />
                    <h3 className="text-base font-semibold text-amber-200">Mature Persona Boundary Notice</h3>
                    <p className="mt-2 text-xs leading-relaxed text-zinc-300">
                      <strong>{selectedChar.name}</strong> is tagged as <strong>Mature</strong>. All inference runs
                      locally on your Omarchy machine with local content-flagging enabled. Confirm to enter this
                      session.
                    </p>
                    <button
                      onClick={() =>
                        setAcknowledgedMatureIds((prev) => new Set(prev).add(selectedChar.id))
                      }
                      className="mt-4 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
                    >
                      Continue to Session
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Messages */}
                  <div className="flex-1 space-y-4 overflow-y-auto p-5">
                    {messages.map((m) => (
                      <div
                        key={m.id}
                        className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-2xl whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                            m.role === 'user'
                              ? 'bg-emerald-500/15 text-emerald-50 ring-1 ring-emerald-500/30'
                              : 'bg-[#141820] text-zinc-200 ring-1 ring-zinc-800'
                          }`}
                        >
                          {m.attachments && m.attachments.length > 0 && (
                            <div className="mb-2 flex flex-wrap gap-2">
                              {m.attachments.map((att, idx) =>
                                att.kind === 'video' ? (
                                  <video
                                    key={`${att.url}-${idx}`}
                                    src={att.url}
                                    controls
                                    className="max-h-64 max-w-full rounded-lg border border-zinc-700 bg-black"
                                  />
                                ) : (
                                  <img
                                    key={`${att.url}-${idx}`}
                                    src={att.url}
                                    alt={att.name}
                                    className="max-h-64 max-w-full rounded-lg border border-zinc-700 object-contain"
                                  />
                                )
                              )}
                            </div>
                          )}
                          {m.content}
                        </div>
                        {m.moderation_flags.length > 0 && (
                          <div className="mt-1 flex items-center gap-1 text-[10px] text-amber-400">
                            <ShieldAlert className="h-3 w-3" />
                            Local flag: {m.moderation_flags.map((f) => f.category).join(', ')}
                          </div>
                        )}
                      </div>
                    ))}

                    {isStreaming && (
                      <div className="flex flex-col items-start">
                        <div className="max-w-2xl whitespace-pre-wrap rounded-2xl bg-[#141820] px-4 py-3 text-sm leading-relaxed text-zinc-200 ring-1 ring-emerald-500/30">
                          {streamingText || 'Thinking...'}
                        </div>
                      </div>
                    )}

                    {chatError && (
                      <div
                        role="alert"
                        className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300"
                      >
                        <strong>Local LLM Error:</strong> {chatError}
                      </div>
                    )}

                    {chatNotice && (
                      <div
                        role="status"
                        className="flex items-start justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200"
                      >
                        <span>
                          <strong>Note:</strong> {chatNotice}
                        </span>
                        <button
                          type="button"
                          onClick={() => setChatNotice('')}
                          className="text-amber-300 hover:text-amber-100"
                          aria-label="Dismiss notice"
                        >
                          ×
                        </button>
                      </div>
                    )}

                    {/* Suggested Starter Activities (RQ2) */}
                    {messages.length <= 1 && selectedChar.suggested_activities.length > 0 && (
                      <div className="pt-2">
                        <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                          Suggested Activities
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {selectedChar.suggested_activities.map((act) => (
                            <button
                              key={act}
                              onClick={() => handleSend(act)}
                              className="rounded-lg border border-zinc-800 bg-[#111419] px-3 py-1.5 text-xs text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
                            >
                              {act}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div ref={bottomRef} />
                  </div>

                  {/* Composer */}
                  <div className="border-t border-zinc-800/80 bg-[#0e1116] p-4">
                    {pendingAttachments.length > 0 && (
                      <div className="mx-auto mb-2.5 flex max-w-3xl flex-wrap gap-2">
                        {pendingAttachments.map((att, idx) => (
                          <div
                            key={`${att.url}-${idx}`}
                            className="relative flex items-center gap-2 rounded-lg border border-zinc-700 bg-[#111419] p-1.5 pr-7"
                          >
                            {att.kind === 'video' ? (
                              <Film className="h-8 w-8 shrink-0 text-emerald-400" />
                            ) : (
                              <img
                                src={att.url}
                                alt={att.name}
                                className="h-8 w-8 shrink-0 rounded object-cover"
                              />
                            )}
                            <span className="max-w-[140px] truncate text-xs text-zinc-300">{att.name}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAttachments((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="absolute right-1 top-1 rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-red-400"
                              title="Remove attachment"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSend();
                      }}
                      className="mx-auto flex max-w-3xl gap-2"
                    >
                      <label
                        className={`inline-flex cursor-pointer items-center justify-center rounded-xl border border-zinc-800 bg-[#0b0d10] px-3 text-zinc-400 hover:border-emerald-500/50 hover:text-emerald-300 ${
                          uploadingMedia || isStreaming ? 'pointer-events-none opacity-40' : ''
                        }`}
                        title="Attach picture or video"
                      >
                        <Paperclip className="h-4 w-4" />
                        <input
                          type="file"
                          accept="image/*,video/*"
                          multiple
                          onChange={handleFileAttach}
                          className="hidden"
                        />
                      </label>
                      <input
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        disabled={isStreaming}
                        placeholder={
                          uploadingMedia ? 'Uploading media...' : `Message ${selectedChar.name}...`
                        }
                        className="flex-1 rounded-xl border border-zinc-800 bg-[#0b0d10] px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none disabled:opacity-50"
                      />
                      <button
                        type="submit"
                        disabled={isStreaming || uploadingMedia || (!input.trim() && pendingAttachments.length === 0)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-40"
                      >
                        <Send className="h-4 w-4" />
                        Send
                      </button>
                    </form>
                  </div>
                </>
              )}
            </>
          )}
        </main>
      </div>

      {showCharModal && (
        <CharacterModal
          initial={editingChar}
          onClose={() => setShowCharModal(false)}
          onSave={async (data) => {
            if (editingChar) {
              const updated = await updateCharacter(editingChar.id, data);
              if (selectedChar?.id === updated.id) setSelectedChar(updated);
            } else {
              const created = await createCharacter(data);
              await handleSelectCharacter(created);
            }
            await loadCharacters();
          }}
        />
      )}

      {showSettingsModal && settings && (
        <SettingsModal
          settings={settings}
          onClose={() => setShowSettingsModal(false)}
          onSave={async (patch) => {
            const updated = await saveSettings(patch);
            setSettings(updated);
          }}
        />
      )}
    </div>
  );
}
