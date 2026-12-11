'use client';

import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from '@/components/ui/container';
import { Button } from '@/components/ui/button';
import { useEffect, useRef, useState, useTransition } from 'react';
import { recordAnswerRatingAction, sendChatMessage, type ChatResult } from './actions';
import {
  contextForPrompt,
  describeCompanionContext,
  readCompanionContext,
  type CompanionContext,
} from '@/features/spiritual-ai/services/companion-context';
import { shareConversationImage, type ShareTurn } from '@/features/spiritual-ai/services/share-card';
import {
  clearAnswerLog,
  logAnswer,
  rateAnswer,
  readAnswerLog,
  type AnswerLogEntry,
  type AnswerRating,
} from '@/features/spiritual-ai/services/answer-log';

const QUICK_PROMPTS = [
  'أشعر بالحزن والضيق هذه الأيام ولا أعرف ماذا أفعل',
  'ما حكم الإسلام في الربا والقروض البنكية بالفائدة؟',
  'عندي قلق شديد من المستقبل وأفكاري لا تهدأ',
  'أذنبت كثيرًا وأريد التوبة، كيف أبدأ؟',
  'أحتاج أدعية وأذكار لتيسير الرزق',
  'ما حكم الغيبة والنميمة في الإسلام؟',
  'أريد شرحًا مبسطًا لحديث أو آية مع مصدرها',
  'ما قصة غزوة بدر وما أهم دروسها؟',
  'اعمل لي خطة عبادة أسبوعية',
];

const TYPE_BADGE: Record<string, { label: string; color: string }> = {
  fatwa:    { label: 'فتوى شرعية',      color: 'bg-amber-100 text-amber-900 border-amber-400' },
  spiritual:{ label: 'إرشاد روحاني',    color: 'bg-emerald-100 text-emerald-900 border-emerald-400' },
  dhikr:    { label: 'أذكار ودعاء',     color: 'bg-sky-100 text-sky-900 border-sky-400' },
  general:  { label: 'معلومة إسلامية',  color: 'bg-violet-100 text-violet-900 border-violet-400' },
  plan:     { label: 'خطة عبادة أسبوعية', color: 'bg-teal-100 text-teal-900 border-teal-400' },
};

/** Why the model did not compose an answer, in the reader's words. */
const MODEL_ERROR_LABEL: Record<string, string> = {
  no_key: 'مفتاح النموذج مش متسجل على السيرفر',
  quota: 'حد استخدام النموذج خلص',
  unavailable: 'النموذج مش متاح دلوقتي',
  auth: 'مفتاح النموذج مرفوض',
  model: 'اسم النموذج مش موجود',
  timeout: 'النموذج خد وقت أطول من المسموح',
  empty: 'النموذج رجع رد فاضي',
  uncited: 'الإجابة ماجابتش أي مرجع من المصادر',
  unknown: 'خطأ غير معروف',
};

function answerLayers(content: string, layers?: { summary: string; step?: string }) {
  const body = content.trim();
  const summary = layers?.summary?.trim() ?? '';
  if (!summary) return { summary: '', detail: body };
  const bare = summary.replace(/…$/, '').trim();
  if (bare && body.startsWith(bare)) {
    return { summary: bare, detail: body.slice(bare.length).replace(/^[\s\n]+/, '') };
  }
  return { summary, detail: body };
}

type Message = {
  role: 'user' | 'assistant';
  content: string;
  result?: ChatResult;
  /** The entry this answer wrote to the answer log, so a rating can find it. */
  logId?: string;
};

type SavedChat = {
  id: string;
  name: string;
  createdAt: string;
  messages: Message[];
};

const SAVED_CHATS_KEY = 'zikr-companion-chats-v1';
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const toArabicDigits = (value: number) => String(value).split('').map((d) => AR_DIGITS[Number(d)] ?? d).join('');

export default function SpiritualAIPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [speakingIndex, setSpeakingIndex] = useState<number | null>(null);
  const [savedChats, setSavedChats] = useState<SavedChat[]>([]);
  const [savedOpen, setSavedOpen] = useState(false);
  const [saveMode, setSaveMode] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [savedQuery, setSavedQuery] = useState('');
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [isPending, startTransition] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // What the device already knows about the reader's day: next prayer, today's
  // wird, adhkar finished, lessons done. Read once on mount, sent as data.
  const [deviceContext, setDeviceContext] = useState<CompanionContext>({});
  const deviceContextRef = useRef<CompanionContext>({});
  const listenAndReadRef = useRef(false);
  useEffect(() => {
    const context = readCompanionContext();
    deviceContextRef.current = context;
    setDeviceContext(context);
    setAnswerLog(readAnswerLog());
  }, []);
  const [answerLog, setAnswerLog] = useState<AnswerLogEntry[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  const [logUnhelpfulOnly, setLogUnhelpfulOnly] = useState(false);
  // «اسمع واقرا»: read every answer aloud as it arrives, for people who would
  // rather listen. Remembered on the device, and off until the reader asks.
  const [listenAndRead, setListenAndRead] = useState(false);
  useEffect(() => {
    try {
      setListenAndRead(window.localStorage.getItem('zikr-companion-listen-and-read-v1') === 'on');
    } catch {
      // A blocked store just means the mode starts off.
    }
  }, []);
  useEffect(() => {
    listenAndReadRef.current = listenAndRead;
  }, [listenAndRead]);
  const toggleListenAndRead = () => {
    setListenAndRead((value) => {
      const next = !value;
      try {
        window.localStorage.setItem('zikr-companion-listen-and-read-v1', next ? 'on' : 'off');
      } catch {
        // Best-effort; the mode still works for this session.
      }
      if (!next) stopSpeaking();
      return next;
    });
  };
  const visibleLog = logUnhelpfulOnly ? answerLog.filter((entry) => entry.rating === 'not-useful') : answerLog;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isPending]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SAVED_CHATS_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) setSavedChats(parsed as SavedChat[]);
    } catch {
      // A corrupt or blocked store just means no saved conversations.
    }
  }, []);

  const persistChats = (next: SavedChat[]) => {
    setSavedChats(next);
    try {
      window.localStorage.setItem(SAVED_CHATS_KEY, JSON.stringify(next));
    } catch {
      // Storage full or blocked: the list still works for this session.
    }
  };

  const saveCurrentChat = () => {
    if (messages.length === 0) return;
    const name = saveName.trim() || `محادثة ${toArabicDigits(savedChats.length + 1)}`;
    persistChats([
      { id: String(Date.now()), name, createdAt: new Date().toISOString(), messages },
      ...savedChats,
    ]);
    setSaveName('');
    setSaveMode(false);
    setSavedOpen(true);
  };

  const turnsForImage = (list: Message[]): ShareTurn[] =>
    list.map((message) => ({
      role: message.role,
      text: message.content,
      references: message.role === 'assistant'
        ? (message.result?.citations ?? []).map((citation) => citation.reference)
        : undefined,
    }));

  // The picture is drawn on the device from what is already on screen: the
  // conversation is not uploaded anywhere to make it.
  const shareChatAsImage = async (list: Message[], name: string) => {
    if (list.length === 0 || sharing) return;
    setSharing(true);
    setShareNote(null);
    try {
      const outcome = await shareConversationImage({ title: name, turns: turnsForImage(list) }, name);
      setShareNote(
        outcome === 'shared'
          ? 'اتجهّزت الصورة واتفتح اختيار المشاركة.'
          : outcome === 'downloaded'
            ? 'اتجهّزت الصورة واتنزلت على الجهاز.'
            : 'مش قادر أجهّز الصورة على المتصفح ده.',
      );
    } catch {
      setShareNote('مش قادر أجهّز الصورة على المتصفح ده.');
    } finally {
      setSharing(false);
    }
  };

  const openSavedChat = (chat: SavedChat) => {
    stopSpeaking();
    setMessages(chat.messages);
    setSavedOpen(false);
  };

  const deleteSavedChat = (id: string) => {
    persistChats(savedChats.filter((chat) => chat.id !== id));
  };

  const visibleChats = savedChats.filter((chat) => {
    const query = savedQuery.trim();
    if (!query) return true;
    return chat.name.includes(query) || chat.messages.some((message) => message.content.includes(query));
  });

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
    setSpeakingIndex(null);
  };

  const speakMessage = (index: number, msg: Message) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const verses = msg.result?.verses?.map((v) => `${v.text}. ${v.reference}`).join(' ') ?? '';
    const step = msg.result?.layers?.step ?? '';
    const text = [msg.content, verses, step].filter(Boolean).join(' ');
    if (!text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ar-SA';
    const arabicVoice = window.speechSynthesis.getVoices().find((voice) => voice.lang.toLowerCase().startsWith('ar'));
    if (arabicVoice) utterance.voice = arabicVoice;
    utterance.rate = 0.95;
    utterance.onend = () => setSpeakingIndex(null);
    utterance.onerror = () => setSpeakingIndex(null);
    setSpeakingIndex(index);
    window.speechSynthesis.speak(utterance);
  };

  const speakAnswer = (index: number, msg: Message) => {
    if (speakingIndex === index) {
      stopSpeaking();
      return;
    }
    speakMessage(index, msg);
  };

  const handleSend = (text?: string) => {
    const value = (text ?? input).trim();
    if (!value || isPending) return;
    setInput('');

    const userMsg: Message = { role: 'user', content: value };
    setMessages((prev) => [...prev, userMsg]);

    startTransition(async () => {
      const history = [...messages, userMsg]
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));
      try {
        const result = await sendChatMessage(value, history, contextForPrompt(deviceContextRef.current));
        const nextLog = logAnswer({
          question: value,
          type: result.type,
          summary: result.layers?.summary ?? result.message.split('\n')[0],
          sources: (result.citations ?? []).map((citation) => citation.reference),
          confidence: result.confidence,
          modelError: result.modelError,
        });
        setAnswerLog(nextLog);
        const assistantMessage: Message = {
          role: 'assistant',
          content: result.message,
          result,
          logId: nextLog[0]?.id,
        };
        setMessages((prev) => {
          const next = [...prev, assistantMessage];
          if (listenAndReadRef.current) {
            // Speak after React has painted the answer.
            window.setTimeout(() => speakMessage(next.length - 1, assistantMessage), 250);
          }
          return next;
        });
      } catch {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: 'تعذر الوصول إلى خدمة الإجابة الآن. حاول مرة أخرى، ويمكنك تصفح مصادر القرآن والحديث في مكتبة ZIKR مباشرة.',
          },
        ]);
      }
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="flex flex-col" style={{ minHeight: 'calc(100vh - 4rem)' }}>

      {/* ── Header ── */}
      <div className="border-b border-brand-gold/20 bg-black/40 backdrop-blur-sm sticky top-0 z-10">
        <Container className="py-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-full bg-brand-gold/20 border border-brand-gold/40 flex items-center justify-center text-brand-gold font-bold text-lg select-none">
            ر
          </div>
          <div>
            <h1 className="text-lg font-bold text-brand-gold">الرفيق الروحاني</h1>
            <p className="text-xs text-brand-cream/50">مساعدك الإسلامي — فتاوى · إرشاد روحاني · أذكار</p>
          </div>
        </Container>
      </div>

      {/* ── Chat area ── */}
      <div className="flex-1 overflow-y-auto">
        <Container className="py-6 space-y-5">

          {/* Saved conversations */}
          {(savedChats.length > 0 || messages.length > 0) && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {messages.length > 0 && !saveMode && (
                  <button
                    type="button"
                    onClick={() => setSaveMode(true)}
                    className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-3 py-1 text-xs text-brand-gold transition hover:bg-brand-gold/20"
                  >
                    احفظ المحادثة
                  </button>
                )}
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => shareChatAsImage(messages, 'محادثة الرفيق الروحاني')}
                    disabled={sharing}
                    className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-3 py-1 text-xs text-brand-gold transition hover:bg-brand-gold/20 disabled:opacity-50"
                  >
                    {sharing ? 'بجهّز الصورة…' : 'مشاركة كصورة'}
                  </button>
                )}
                {shareNote && (
                  <span className="text-xs text-brand-cream/45">{shareNote}</span>
                )}
                {savedChats.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSavedOpen((open) => !open)}
                    aria-expanded={savedOpen}
                    className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-brand-cream/70 transition hover:border-brand-gold/40 hover:text-brand-gold"
                  >
                    المحادثات المحفوظة ({toArabicDigits(savedChats.length)})
                  </button>
                )}
              </div>

              {saveMode && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand-gold/25 bg-white/[0.04] p-3">
                  <input
                    value={saveName}
                    onChange={(event) => setSaveName(event.target.value)}
                    placeholder="اسم المحادثة"
                    aria-label="اسم المحادثة"
                    className="min-w-0 flex-1 rounded-lg border border-brand-gold/25 bg-black/30 px-3 py-2 text-sm text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={saveCurrentChat}
                    className="rounded-lg bg-brand-gold/20 px-3 py-2 text-xs text-brand-gold transition hover:bg-brand-gold/30"
                  >
                    حفظ
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSaveMode(false);
                      setSaveName('');
                    }}
                    className="rounded-lg px-3 py-2 text-xs text-brand-cream/50 transition hover:text-brand-cream/80"
                  >
                    إلغاء
                  </button>
                </div>
              )}

              {savedOpen && savedChats.length > 0 && (
                <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <input
                    value={savedQuery}
                    onChange={(event) => setSavedQuery(event.target.value)}
                    placeholder="ابحث في المحادثات المحفوظة"
                    aria-label="بحث في المحادثات المحفوظة"
                    className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold/50 focus:outline-none"
                  />
                  {visibleChats.length === 0 ? (
                    <p className="py-2 text-center text-xs text-brand-cream/40">مفيش محادثة بالاسم أو الكلمة دي.</p>
                  ) : (
                    <ul className="divide-y divide-white/5">
                      {visibleChats.map((chat) => (
                        <li key={chat.id} className="flex items-center justify-between gap-2 py-2">
                          <button
                            type="button"
                            onClick={() => openSavedChat(chat)}
                            className="min-w-0 flex-1 text-right"
                          >
                            <span className="block truncate text-sm text-brand-cream/80">{chat.name}</span>
                            <span className="block text-[11px] text-brand-cream/35">
                              {toArabicDigits(chat.messages.length)} رسالة ·{' '}
                              {new Date(chat.createdAt).toLocaleDateString('ar-EG')}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => shareChatAsImage(chat.messages, chat.name)}
                            disabled={sharing}
                            aria-label={`شارك محادثة ${chat.name} كصورة`}
                            className="shrink-0 rounded-lg px-2 py-1 text-[11px] text-brand-gold/70 transition hover:text-brand-gold disabled:opacity-50"
                          >
                            صورة
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteSavedChat(chat.id)}
                            aria-label={`احذف محادثة ${chat.name}`}
                            className="shrink-0 rounded-lg px-2 py-1 text-[11px] text-brand-cream/35 transition hover:text-red-300"
                          >
                            حذف
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Empty state */}
          {messages.length === 0 && (
            <div className="space-y-8">
              <p className="text-center text-brand-cream/60 leading-8 pt-6 max-w-lg mx-auto">
                اسألني في القرآن والتفسير والحديث والسيرة والفقه والأخلاق والأذكار وقصص الأنبياء والغزوات والفتوحات، وسأبحث أولًا في مكتبة ZIKR وأعرض المصادر المتاحة بوضوح.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {QUICK_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => handleSend(p)}
                    className="text-right p-4 rounded-xl border border-brand-gold/20 bg-white/[0.03] hover:border-brand-gold/50 hover:bg-brand-gold/5 transition-all text-brand-cream/75 hover:text-brand-cream text-sm leading-7"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Messages */}
          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-start' : 'justify-end'}`}>
              {msg.role === 'user' ? (
                /* User bubble */
                <div className="max-w-[80%] bg-brand-gold/15 border border-brand-gold/25 rounded-2xl rounded-tr-sm px-5 py-3">
                  <p className="text-brand-cream leading-7">{msg.content}</p>
                </div>
              ) : (
                /* Assistant bubble */
                <div className="max-w-[88%] w-full space-y-3">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {msg.result?.type && TYPE_BADGE[msg.result.type] && (
                      <span className={`text-xs px-3 py-0.5 rounded-full border ${TYPE_BADGE[msg.result.type].color}`}>
                        {TYPE_BADGE[msg.result.type].label}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => speakAnswer(i, msg)}
                      aria-pressed={speakingIndex === i}
                      aria-label={speakingIndex === i ? 'إيقاف القراءة الصوتية' : 'اسمع الإجابة بصوت الجهاز'}
                      className="rounded-full border border-brand-gold/25 bg-brand-gold/10 px-3 py-0.5 text-xs text-brand-gold transition hover:bg-brand-gold/20"
                    >
                      {speakingIndex === i ? 'إيقاف الصوت' : 'اسمع الإجابة'}
                    </button>
                  </div>

                  {(() => {
                    const { summary, detail } = answerLayers(msg.content, msg.result?.layers);
                    return (
                      <>
                        {summary && (
                          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3">
                            <p className="text-xs font-bold text-amber-800">الخلاصة</p>
                            <p className="mt-1 text-[15px] font-bold leading-7 text-stone-900">{summary}</p>
                          </div>
                        )}
                        {detail && (
                          <div className="bg-white/[0.05] border border-white/10 rounded-2xl rounded-tl-sm px-5 py-4">
                            <p className="leading-8 text-brand-cream whitespace-pre-wrap">{detail}</p>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* Evidence */}
                  {((msg.result?.verses?.length ?? 0) > 0 || (msg.result?.citations?.length ?? 0) > 0) && (
                    <p className="text-[11px] font-bold text-brand-gold">الدليل</p>
                  )}

                  {/* Quran verses */}
                  {msg.result?.verses && msg.result.verses.length > 0 && (
                    <div className="space-y-2">
                      {msg.result.verses.map((v, vi) => (
                        <div key={vi} className="border border-brand-gold/25 bg-brand-gold/5 rounded-xl px-4 py-3">
                          <p className="text-brand-gold/90 leading-9 text-lg font-arabic">{v.text}</p>
                          <p className="text-xs text-brand-cream/40 mt-1">{v.reference}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Dhikr suggestions */}
                  {msg.result?.dhikr && msg.result.dhikr.length > 0 && (
                    <div className="border border-emerald-500/20 bg-emerald-950/20 rounded-xl px-4 py-3 space-y-2">
                      <p className="text-xs text-emerald-400/70">أذكار مقترحة</p>
                      {msg.result.dhikr.map((d, di) => (
                        <p key={di} className="text-emerald-300/80 leading-7 text-sm">{d}</p>
                      ))}
                    </div>
                  )}

                  {/* Trust and citation metadata */}
                  {(msg.result?.citations?.length || msg.result?.scholarNotice) && (
                    <div className="rounded-xl border border-brand-gold/15 bg-black/25 px-4 py-3 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs text-brand-gold/80">المراجع والثقة</p>
                        {msg.result?.confidence && (
                          <span className="rounded-full border border-brand-gold/40 bg-brand-gold/15 px-3 py-0.5 text-[11px] font-bold text-stone-800">
                            الثقة: {msg.result.confidence === 'medium' ? 'متوسطة' : msg.result.confidence === 'high' ? 'عالية' : 'منخفضة'}
                          </span>
                        )}
                      </div>
                      {msg.result?.citations && msg.result.citations.length > 0 && (
                        <ul className="space-y-2">
                          {msg.result.citations.map((citation, ci) => (
                            <li key={`${citation.reference}-${ci}`} className="text-xs leading-6 text-brand-cream/55">
                              <span className="text-brand-gold/80">{citation.label}</span> — {citation.url ? (
                                <a href={citation.url} className="text-brand-cream/75 underline decoration-brand-gold/30 underline-offset-2 hover:text-brand-gold">
                                  {citation.reference}
                                </a>
                              ) : citation.reference}
                              <span className="block text-brand-cream/35 line-clamp-2">{citation.source}</span>
                              <span className="block text-[10px] text-brand-cream/25">
                                {citation.authority === 'primary' ? 'مصدر أصلي/نصي' : citation.authority === 'site' ? 'محتوى ZIKR' : 'مصدر مساعد'}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {msg.result?.methodNote && (
                        <p className="text-[11px] leading-6 text-brand-cream/40">
                          <span className="text-brand-gold/70">{msg.result.methodNote.label}</span> —{' '}
                          {msg.result.methodNote.source}
                        </p>
                      )}
                      {msg.result?.scholarNotice && (
                        <p className="border-t border-white/10 pt-2 text-xs leading-6 text-brand-cream/45">
                          {msg.result.scholarNotice}
                        </p>
                      )}
                    </div>
                  )}

                  {msg.result?.plan && msg.result.plan.days.length > 0 && (
                    <div className="overflow-hidden rounded-xl border border-teal-300 bg-teal-50">
                      <p className="border-b border-teal-200 px-4 py-2 text-sm font-bold text-teal-900">خطة الأسبوع</p>
                      <p className="border-b border-teal-200 px-4 py-2.5 text-sm text-stone-800">
                        كل يوم:{' '}
                        <Link href={msg.result.plan.daily.href} className="font-bold text-emerald-900 underline decoration-emerald-400">
                          {msg.result.plan.daily.label}
                        </Link>
                      </p>
                      <ul className="divide-y divide-teal-200">
                        {msg.result.plan.days.map((day) => (
                          <li key={day.date} className="space-y-1.5 px-4 py-3">
                            <p className="text-sm font-bold text-stone-900">{day.day}</p>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href={day.href}
                                className="rounded-full border border-emerald-400 bg-white px-3 py-1 text-sm font-bold text-emerald-900"
                              >
                                {day.portion}
                              </Link>
                              <Link href={day.extra.href} className="text-sm text-stone-800 underline decoration-stone-400">
                                {day.extra.label}
                              </Link>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {msg.result?.layers?.step && (
                    <div className="rounded-xl border border-emerald-700/30 bg-emerald-50 px-4 py-3">
                      <p className="text-[11px] font-bold text-emerald-800">خطوة النهاردة</p>
                      <p className="mt-1 text-sm leading-7 text-stone-800">{msg.result.layers.step}</p>
                    </div>
                  )}

                  {msg.logId && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm text-brand-cream/50">الإجابة دي:</span>
                      {([
                        { value: 'useful' as AnswerRating, label: 'مفيد' },
                        { value: 'not-useful' as AnswerRating, label: 'مش مفيد' },
                      ]).map((option) => {
                        const chosen = answerLog.find((entry) => entry.id === msg.logId)?.rating === option.value;
                        return (
                          <button
                            key={option.value}
                            type="button"
                            onClick={() => {
                              setAnswerLog(rateAnswer(msg.logId as string, option.value));
                              const entry = answerLog.find((row) => row.id === msg.logId);
                              void recordAnswerRatingAction({
                                answerType: entry?.type ?? msg.result?.type ?? 'general',
                                references: entry?.sources ?? [],
                                rating: option.value,
                              });
                            }}
                            aria-pressed={chosen}
                            className={`rounded-full border px-3 py-1 text-sm transition ${
                              chosen
                                ? 'border-brand-gold bg-brand-gold/20 text-brand-gold'
                                : 'border-brand-gold/25 text-brand-cream/60 hover:text-brand-cream'
                            }`}
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {/* Typing indicator */}
          {isPending && (
            <div className="flex justify-end">
              <div className="bg-white/[0.05] border border-white/10 rounded-2xl rounded-tl-sm px-5 py-4">
                <span className="inline-flex items-center gap-1.5 text-brand-cream/40">
                  <span className="w-1.5 h-1.5 bg-brand-gold/50 rounded-full animate-bounce [animation-delay:0ms]" />
                  <span className="w-1.5 h-1.5 bg-brand-gold/50 rounded-full animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 bg-brand-gold/50 rounded-full animate-bounce [animation-delay:300ms]" />
                </span>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </Container>
      </div>

      {/* ── Input bar ── */}
      <div className="sticky bottom-0 border-t border-brand-gold/20 bg-black/80 backdrop-blur-sm">
        <Container className="max-h-[68vh] overflow-y-auto py-3 space-y-2">
          {logOpen && (
            <div className="space-y-3 rounded-xl border border-brand-gold/25 bg-white/[0.04] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-brand-gold">سجل الإجابات ({answerLog.length})</p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLogUnhelpfulOnly((value) => !value)}
                      className="rounded-full border border-brand-gold/30 px-3 py-1 text-sm text-brand-cream/70"
                    >
                      {logUnhelpfulOnly ? 'كل الإجابات' : 'اللي مش مفيد بس'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnswerLog(clearAnswerLog())}
                      className="rounded-full border border-white/15 px-3 py-1 text-sm text-brand-cream/50"
                    >
                      مسح
                    </button>
                  </div>
                </div>
                {visibleLog.length === 0 ? (
                  <p className="text-sm leading-7 text-brand-cream/55">
                    {answerLog.length === 0 ? 'مفيش إجابات محفوظة لسه. كل إجابة بتتسجل هنا لما تسأل.' : 'مفيش إجابة متقيّمة «مش مفيد».'}
                  </p>
                ) : (
                  <ul className="max-h-[30vh] space-y-2 overflow-y-auto">
                    {visibleLog.map((entry) => (
                      <li key={entry.id} className="rounded-lg border border-white/10 bg-black/25 p-3">
                        <p className="text-sm font-bold leading-6 text-brand-cream">{entry.question}</p>
                        <p className="mt-1 text-sm leading-6 text-brand-cream/60">{entry.summary}</p>
                        <p className="mt-1 text-sm text-brand-cream/45">
                          {TYPE_BADGE[entry.type]?.label ?? entry.type} · {entry.sources.length} مرجع ·{' '}
                          {entry.rating === 'useful' ? 'مفيد' : entry.rating === 'not-useful' ? 'مش مفيد' : 'بلا تقييم'}
                        </p>
                        {entry.modelError && (
                          <p className="mt-1 text-sm text-amber-300/80">
                            الإجابة دي من المصادر بس: {MODEL_ERROR_LABEL[entry.modelError] ?? entry.modelError}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            {messages.length > 0 ? (
              <button
                onClick={() => setMessages([])}
                className="text-sm text-brand-cream/40 hover:text-brand-cream/70 transition-colors"
              >
                بدء محادثة جديدة
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleListenAndRead}
                aria-pressed={listenAndRead}
                className={`rounded-full border px-3 py-1 text-sm transition ${
                  listenAndRead
                    ? 'border-brand-gold bg-brand-gold/20 text-brand-gold'
                    : 'border-brand-gold/25 text-brand-cream/55 hover:text-brand-cream'
                }`}
              >
                اسمع واقرا{listenAndRead ? ' · شغال' : ''}
              </button>
              <button
                type="button"
                onClick={() => setLogOpen((value) => !value)}
                aria-expanded={logOpen}
                className="text-sm text-brand-cream/50 hover:text-brand-cream/80 transition-colors"
              >
                سجل الإجابات{answerLog.length > 0 ? ` (${answerLog.length})` : ''}
              </button>
            </div>
          </div>
          {describeCompanionContext(deviceContext) && (
            <p className="mb-2 rounded-xl border border-brand-gold/30 bg-white/[0.06] px-3 py-2 text-sm leading-7 text-brand-cream/90">
              {describeCompanionContext(deviceContext)}
            </p>
          )}
          <div className="flex items-end gap-3">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="اكتب سؤالك أو ما تشعر به..."
              rows={1}
              disabled={isPending}
              aria-label="رسالتك للرفيق الروحاني"
              className="flex-1 resize-none rounded-xl border border-brand-gold/25 bg-white/5 px-4 py-3 text-brand-cream placeholder:text-brand-cream/30 focus:outline-none focus:border-brand-gold/60 leading-7 max-h-36 overflow-y-auto"
            />
            <Button
              onClick={() => handleSend()}
              disabled={!input.trim() || isPending}
              className="shrink-0"
              aria-label="إرسال الرسالة"
            >
              {isPending ? '...' : 'إرسال'}
            </Button>
          </div>
          <p className="text-xs text-brand-cream/20 text-center">
            الإجابات مبنية على المصادر المسترجعة من ZIKR وليست بديلًا عن الفتوى الرسمية أو العالم المتخصص
          </p>
        </Container>
      </div>

    </div>
  );
}
