'use client';

import { useState, useCallback } from 'react';
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

// ─── Static poems ────────────────────────────────────────────────────────────

import { islamicPoems, POETRY_CATEGORIES } from '@/features/poetry/data/fallback';
import { useLanguage } from '@/components/layout/language-provider';

// The page's own copy, in both languages. A poem, its title, its poet and its category are
// that poem's own words and stay Arabic: this is a poetry page, not an editorial one.
const ALL_CATEGORIES = 'all';

const copy = {
  ar: {
    all: 'الكل',
    heading: 'الشعر الإسلامي',
    intro: 'استمتع بروائع الشعر الإسلامي، وشارك قصائدك مع المجتمع',
    tabBrowse: 'تصفح',
    tabCommunity: 'المجتمع',
    tabWrite: 'اكتب',
    communityTitle: 'قصائد المجتمع',
    communityNote: 'القصائد التي تنشئها هنا مؤقتة في هذه الجلسة ولا تُحفظ على الخادم بعد.',
    publish: '+ نشر قصيدة',
    emptyTitle: 'لا توجد قصائد بعد',
    emptyBody: 'كن أول من ينشر قصيدة في مجتمع ذِكر',
    emptyAction: 'اكتب أول قصيدة',
    writeTitle: 'انشر قصيدتك',
    writeIntro: 'شارك إبداعك مع مجتمع ذِكر',
    titleLabel: 'عنوان القصيدة *',
    titlePlaceholder: 'أدخل عنوان قصيدتك...',
    poetLabel: 'اسم الشاعر (اختياري)',
    poetPlaceholder: "اسمك أو 'مجهول'",
    anonymous: 'مجهول',
    contentLabel: 'نص القصيدة *',
    contentPlaceholder: 'اكتب أبياتك هنا...',
    publishAction: 'نشر القصيدة',
    clear: 'مسح',
    errorBoth: 'يرجى إدخال العنوان والنص',
    unlike: 'إلغاء الإعجاب',
    like: 'إعجاب',
    copyPoem: 'نسخ القصيدة',
    share: 'مشاركة',
    copied: 'تم النسخ',
    deletePoem: 'حذف القصيدة',
    delete: 'حذف',
    dateLocale: 'ar-SA',
  },
  en: {
    all: 'All',
    heading: 'Islamic poetry',
    intro: 'Read fine Islamic poetry, and share your own with the community',
    tabBrowse: 'Browse',
    tabCommunity: 'Community',
    tabWrite: 'Write',
    communityTitle: 'Community poems',
    communityNote: 'Poems you write here last for this session only. They are not saved to the server yet.',
    publish: '+ Publish a poem',
    emptyTitle: 'No poems yet',
    emptyBody: 'Be the first to publish a poem on ZIKR',
    emptyAction: 'Write the first poem',
    writeTitle: 'Publish your poem',
    writeIntro: 'Share your work with the ZIKR community',
    titleLabel: 'Poem title *',
    titlePlaceholder: 'Enter your poem title...',
    poetLabel: 'Poet name (optional)',
    poetPlaceholder: "Your name, or 'Anonymous'",
    anonymous: 'Anonymous',
    contentLabel: 'Poem text *',
    contentPlaceholder: 'Write your verses here...',
    publishAction: 'Publish the poem',
    clear: 'Clear',
    errorBoth: 'Please enter both a title and the poem text',
    unlike: 'Remove your like',
    like: 'Like',
    copyPoem: 'Copy the poem',
    share: 'Share',
    copied: 'Copied',
    deletePoem: 'Delete the poem',
    delete: 'Delete',
    dateLocale: 'en-GB',
  },
} as const;

type PoetryCopy = (typeof copy)['ar'] | (typeof copy)['en'];


// ─── Types ────────────────────────────────────────────────────────────────────

interface UserPoem {
  id: string;
  title: string;
  poet: string;
  content: string;
  likes: number;
  liked: boolean;
  createdAt: Date;
}

type Tab = 'browse' | 'community' | 'write';

// ─── Sub-components ──────────────────────────────────────────────────────────

function StaticPoemCard({ poem }: { poem: (typeof islamicPoems)[0] }) {
  const { isEnglish } = useLanguage();
  const text: PoetryCopy = copy[isEnglish ? 'en' : 'ar'];
  const [likes, setLikes] = useState(0);
  const [liked, setLiked] = useState(false);
  const [copied, setCopied] = useState(false);

  function toggleLike() {
    setLiked((v) => {
      setLikes((l) => (v ? l - 1 : l + 1));
      return !v;
    });
  }

  function share() {
    const text = poem.verses.map((v) => `${v.first} | ${v.second}`).join('\n');
    navigator.clipboard.writeText(`${poem.title} — ${poem.poet}\n\n${text}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <Card className="space-y-4">
      <div className="flex justify-between items-start">
        <div>
          <h3 className="text-xl font-bold text-brand-gold">{poem.title}</h3>
          <p className="text-sm text-brand-cream/60">{poem.poet}</p>
        </div>
        <span className="text-xs bg-brand-gold/20 text-brand-gold px-3 py-1 rounded-full shrink-0">
          {poem.category}
        </span>
      </div>

      <div className="space-y-3 border-t border-brand-gold/20 pt-4">
        {poem.verses.map((verse, idx) => (
          <div key={idx} className="grid grid-cols-2 gap-4 text-center font-arabic text-lg leading-relaxed">
            <p className="text-brand-cream">{verse.first}</p>
            <p className="text-brand-cream/80">{verse.second}</p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-3 pt-2 border-t border-brand-gold/10">
        <button
          onClick={toggleLike}
          aria-pressed={liked}
          aria-label={liked ? text.unlike : text.like}
          className={`flex items-center gap-1.5 text-sm transition-colors ${liked ? 'text-rose-400' : 'text-brand-cream/40 hover:text-rose-400'}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill={liked ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
          </svg>
          {likes}
        </button>

        <button
          onClick={share}
          aria-label={text.copyPoem}
          className="flex items-center gap-1.5 text-sm text-brand-cream/40 hover:text-brand-gold transition-colors"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M7.217 10.907a2.25 2.25 0 100 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186l9.566-5.314m-9.566 7.5l9.566 5.314m0 0a2.25 2.25 0 103.935 2.186 2.25 2.25 0 00-3.935-2.186zm0-12.814a2.25 2.25 0 103.933-2.185 2.25 2.25 0 00-3.933 2.185z" />
          </svg>
          {copied ? text.copied : text.share}
        </button>
      </div>
    </Card>
  );
}

function UserPoemCard({ poem, onLike, onDelete }: { poem: UserPoem; onLike: (id: string) => void; onDelete: (id: string) => void }) {
  const { isEnglish } = useLanguage();
  const text: PoetryCopy = copy[isEnglish ? 'en' : 'ar'];
  const [copied, setCopied] = useState(false);

  function share() {
    navigator.clipboard.writeText(`${poem.title} — ${poem.poet}\n\n${poem.content}`).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <Card className="space-y-4 border-brand-gold/30">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-brand-gold/20 flex items-center justify-center shrink-0">
            <span className="text-brand-gold text-sm font-bold">{poem.poet[0]}</span>
          </div>
          <div>
            <p className="font-semibold text-brand-cream text-sm">{poem.poet}</p>
            <p className="text-xs text-brand-cream/40">
              {poem.createdAt.toLocaleDateString(text.dateLocale)}
            </p>
          </div>
        </div>
        <button
          onClick={() => onDelete(poem.id)}
          aria-label={text.deletePoem}
          className="text-brand-cream/20 hover:text-red-400 transition-colors text-xs"
        >
          {text.delete}
        </button>
      </div>

      <div>
        <h3 className="text-lg font-bold text-brand-gold mb-2">{poem.title}</h3>
        <p className="whitespace-pre-wrap text-brand-cream/90 font-arabic leading-relaxed text-sm">
          {poem.content}
        </p>
      </div>

      <div className="flex items-center gap-4 pt-2 border-t border-brand-gold/10">
        <button
          onClick={() => onLike(poem.id)}
          aria-pressed={poem.liked}
          aria-label={poem.liked ? text.unlike : text.like}
          className={`flex items-center gap-1.5 text-sm transition-colors ${poem.liked ? 'text-rose-400' : 'text-brand-cream/40 hover:text-rose-400'}`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill={poem.liked ? 'currentColor' : 'none'} viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
          </svg>
          {poem.likes}
        </button>
        <button
          onClick={share}
          aria-label={text.share}
          className="flex items-center gap-1.5 text-sm text-brand-cream/40 hover:text-brand-gold transition-colors"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M7.217 10.907a2.25 2.25 0 100 2.186m0-2.186c.18.324.283.696.283 1.093s-.103.77-.283 1.093m0-2.186l9.566-5.314m-9.566 7.5l9.566 5.314m0 0a2.25 2.25 0 103.935 2.186 2.25 2.25 0 00-3.935-2.186zm0-12.814a2.25 2.25 0 103.933-2.185 2.25 2.25 0 00-3.933 2.185z" />
          </svg>
          {copied ? text.copied : text.share}
        </button>
      </div>
    </Card>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function PoetryPage() {
  const { isEnglish } = useLanguage();
  const text: PoetryCopy = copy[isEnglish ? 'en' : 'ar'];
  const [tab, setTab] = useState<Tab>('browse');
  const [selectedCategory, setSelectedCategory] = useState<string>(ALL_CATEGORIES);
  const [userPoems, setUserPoems] = useState<UserPoem[]>([]);
  const [poemTitle, setPoemTitle] = useState('');
  const [poetName, setPoetName] = useState('');
  const [poemContent, setPoemContent] = useState('');
  const [submitError, setSubmitError] = useState('');

  const filteredPoems = selectedCategory === ALL_CATEGORIES
    ? islamicPoems
    : islamicPoems.filter((p) => p.category === selectedCategory);

  const handlePublish = useCallback(() => {
    if (!poemTitle.trim() || !poemContent.trim()) {
      setSubmitError(text.errorBoth);
      return;
    }
    setSubmitError('');
    const newPoem: UserPoem = {
      id: Date.now().toString(),
      title: poemTitle.trim(),
      poet: poetName.trim() || text.anonymous,
      content: poemContent.trim(),
      likes: 0,
      liked: false,
      createdAt: new Date(),
    };
    setUserPoems((prev) => [newPoem, ...prev]);
    setPoemTitle('');
    setPoetName('');
    setPoemContent('');
    setTab('community');
  }, [poemTitle, poetName, poemContent, text]);

  function toggleLike(id: string) {
    setUserPoems((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, liked: !p.liked, likes: p.liked ? p.likes - 1 : p.likes + 1 } : p,
      ),
    );
  }

  function deletePoem(id: string) {
    setUserPoems((prev) => prev.filter((p) => p.id !== id));
  }

  return (
    <Container className="py-12 space-y-8">
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold">{text.heading}</h1>
        <p className="text-brand-cream/70 max-w-2xl mx-auto leading-relaxed">{text.intro}</p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 bg-black/20 rounded-xl p-1 max-w-sm mx-auto">
        {([
          { key: 'browse', label: text.tabBrowse },
          { key: 'community', label: `${text.tabCommunity}${userPoems.length > 0 ? ` (${userPoems.length})` : ''}` },
          { key: 'write', label: text.tabWrite },
        ] as const).map(({ key, label }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex-1 py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
              tab === key ? 'bg-brand-gold text-black' : 'text-brand-cream/60 hover:text-brand-cream'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Browse tab */}
      {tab === 'browse' && (
        <div className="space-y-6">
          <div className="flex flex-wrap justify-center gap-3">
            {[{ key: ALL_CATEGORIES, label: text.all }, ...POETRY_CATEGORIES.map((cat) => ({ key: cat, label: cat }))].map((cat) => (
              <Button
                key={cat.key}
                variant={selectedCategory === cat.key ? 'primary' : 'outline'}
                onClick={() => setSelectedCategory(cat.key)}
              >
                {cat.label}
              </Button>
            ))}
          </div>

          <div className="space-y-6">
            {filteredPoems.map((poem) => (
              <StaticPoemCard key={poem.id} poem={poem} />
            ))}
          </div>
        </div>
      )}

      {/* Community tab */}
      {tab === 'community' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold text-brand-gold">{text.communityTitle}</h2>
              <p className="text-xs arabic-muted mt-1">{text.communityNote}</p>
            </div>
            <Button onClick={() => setTab('write')}>{text.publish}</Button>
          </div>

          {userPoems.length === 0 ? (
            <Card className="text-center py-12 space-y-4">
              <p className="text-brand-cream/50 text-lg">{text.emptyTitle}</p>
              <p className="text-brand-cream/30 text-sm">{text.emptyBody}</p>
              <Button onClick={() => setTab('write')}>{text.emptyAction}</Button>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {userPoems.map((poem) => (
                <UserPoemCard
                  key={poem.id}
                  poem={poem}
                  onLike={toggleLike}
                  onDelete={deletePoem}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Write tab */}
      {tab === 'write' && (
        <Card className="max-w-2xl mx-auto space-y-5 border-brand-gold/30">
          <h2 className="text-2xl font-bold text-brand-gold text-center">{text.writeTitle}</h2>
          <p className="text-sm text-center text-brand-cream/50">{text.writeIntro}</p>

          <div className="space-y-4">
            <div className="space-y-1">
              <label className="block text-sm text-brand-cream/70" htmlFor="poemTitle">{text.titleLabel}</label>
              <input
                id="poemTitle"
                value={poemTitle}
                onChange={(e) => setPoemTitle(e.target.value)}
                placeholder={text.titlePlaceholder}
                className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-3 text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-sm text-brand-cream/70" htmlFor="poetName">{text.poetLabel}</label>
              <input
                id="poetName"
                value={poetName}
                onChange={(e) => setPoetName(e.target.value)}
                placeholder={text.poetPlaceholder}
                className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-3 text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-sm text-brand-cream/70" htmlFor="poemContent">
                {text.contentLabel}
                <span className="mr-2 text-brand-cream/30">{poemContent.length}/1000</span>
              </label>
              <textarea
                id="poemContent"
                value={poemContent}
                onChange={(e) => setPoemContent(e.target.value.slice(0, 1000))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
                }}
                placeholder={text.contentPlaceholder}
                rows={10}
                dir="rtl"
                className="w-full rounded-lg border border-brand-gold/20 bg-black/20 p-4 text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold focus:outline-none resize-none font-arabic text-lg leading-relaxed"
              />
            </div>

            {submitError && (
              <p className="text-sm text-red-400">{submitError}</p>
            )}

            <div className="flex gap-3">
              <Button onClick={handlePublish} className="flex-1">
                {text.publishAction}
              </Button>
              <Button variant="ghost" onClick={() => { setPoemTitle(''); setPoetName(''); setPoemContent(''); setSubmitError(''); }}>
                {text.clear}
              </Button>
            </div>
          </div>
        </Card>
      )}
    </Container>
  );
}
