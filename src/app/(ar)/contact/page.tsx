'use client';

import { useState } from 'react';
import { Container } from '@/components/ui/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/layout/language-provider';
import { Mail, Video, Globe, Send, CheckCircle, Music2 } from 'lucide-react';
import {
  OFFICIAL_FACEBOOK_URL,
  OFFICIAL_TIKTOK_URL,
  OFFICIAL_YOUTUBE_URL,
} from '@/features/social/services/official-channels';

/**
 * The page is our own copy, so it follows the language of the tree it is rendered in.
 * An English reader on /en/contact used to get the whole form and every label in Arabic.
 */
const copy = {
  ar: {
    heading: 'تواصل معنا',
    intro:
      'نسعد باستقبال استفساراتك واقتراحاتك، ونراجع الرسائل بحسب نوع الطلب وأولوية المعالجة.',
    channelsTitle: 'قنوات التواصل',
    email: 'البريد الإلكتروني',
    youtube: 'قناة يوتيوب',
    facebook: 'فيسبوك',
    tiktok: 'تيك توك',
    whenTitle: 'متى نردّ؟',
    when: [
      'الاستفسارات التقنية: تُراجع تباعًا عبر البريد',
      'اقتراحات المحتوى: تُراجع بعد التحقق من ملاءمتها',
      'الشراكات والإعلانات: تُراجع بحسب طبيعة الطلب',
    ],
    quickTitle: 'أسئلة شائعة',
    quick: [
      'المنصة مجانية تماماً',
      'نراجع المحتوى ونوضح مصدره عند توفره',
      'نعمل على دعم المتصفحات والأجهزة الحديثة',
    ],
    formTitle: 'أرسل رسالة',
    name: 'الاسم *',
    namePlaceholder: 'اسمك الكريم',
    emailLabel: 'البريد الإلكتروني *',
    emailPlaceholder: 'بريدك الإلكتروني',
    subject: 'الموضوع',
    subjectPlaceholder: 'موضوع رسالتك',
    message: 'الرسالة *',
    messagePlaceholder: 'اكتب رسالتك هنا...',
    missing: 'الاسم والبريد الإلكتروني والرسالة مطلوبة.',
    failed: 'حدث خطأ أثناء الإرسال، حاول مرة أخرى.',
    offline: 'تعذّر الاتصال بالخادم، حاول لاحقاً.',
    sending: 'جاري الإرسال...',
    send: 'إرسال الرسالة',
    sentTitle: 'تم الإرسال بنجاح!',
    sentBody: 'شكراً لك، سنردّ عليك في أقرب وقت ممكن.',
    sendAnother: 'إرسال رسالة أخرى',
    verseCaption: 'سورة المائدة — الآية 2',
  },
  en: {
    heading: 'Contact us',
    intro:
      'We welcome your questions and suggestions. Messages are reviewed according to what they ask for and how urgent they are.',
    channelsTitle: 'Where to reach us',
    email: 'Email',
    youtube: 'YouTube channel',
    facebook: 'Facebook',
    tiktok: 'TikTok',
    whenTitle: 'When do we reply?',
    when: [
      'Technical questions: reviewed in the order they arrive, by email',
      'Content suggestions: reviewed once we have checked they fit',
      'Partnerships and advertising: reviewed according to the request',
    ],
    quickTitle: 'Quick answers',
    quick: [
      'The platform is completely free',
      'We review content and show its source where one exists',
      'We support current browsers and devices',
    ],
    formTitle: 'Send a message',
    name: 'Name *',
    namePlaceholder: 'Your name',
    emailLabel: 'Email *',
    emailPlaceholder: 'Your email',
    subject: 'Subject',
    subjectPlaceholder: 'What your message is about',
    message: 'Message *',
    messagePlaceholder: 'Write your message here...',
    missing: 'Name, email and message are required.',
    failed: 'Something went wrong while sending. Please try again.',
    offline: 'We could not reach the server. Please try again later.',
    sending: 'Sending...',
    send: 'Send message',
    sentTitle: 'Message sent',
    sentBody: 'Thank you. We will reply as soon as we can.',
    sendAnother: 'Send another message',
    verseCaption: "Surah al-Ma'idah, verse 2",
  },
} as const;

export default function ContactPage() {
  const { isEnglish } = useLanguage();
  const text = copy[isEnglish ? 'en' : 'ar'];
  const textDir = isEnglish ? 'ltr' : 'rtl';
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [error, setError] = useState('');

  // The three publishing platforms sit together, in the same shape: YouTube,
  // Facebook and TikTok. Their URLs live in one module so a handle is corrected
  // in one place rather than in every page that shows it.
  const contactChannels = [
    { icon: Mail, label: text.email, value: 'zikrmediaofficial@gmail.com', href: 'mailto:zikrmediaofficial@gmail.com', color: 'text-sky-400' },
    { icon: Video, label: text.youtube, value: 'ZIKR | ذِكرٌ', href: OFFICIAL_YOUTUBE_URL, color: 'text-red-400' },
    { icon: Globe, label: text.facebook, value: 'Zikr Media Official', href: OFFICIAL_FACEBOOK_URL, color: 'text-blue-400' },
    { icon: Music2, label: text.tiktok, value: 'Zikr | ذكر', href: OFFICIAL_TIKTOK_URL, color: 'text-cyan-300' },
  ];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name || !form.email || !form.message) {
      setError(text.missing);
      return;
    }
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        setSubmitted(true);
      } else {
        setError(text.failed);
      }
    } catch {
      setError(text.offline);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen" dir={textDir}>
      {/* Hero */}
      <section className="py-16 bg-gradient-to-b from-[#071A13] to-transparent">
        <Container className="max-w-3xl text-center space-y-4">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-brand-gold">{text.heading}</h1>
          <p className="text-lg leading-8 text-brand-cream/70">
            {text.intro}
          </p>
        </Container>
      </section>

      <Container className="max-w-5xl py-12 space-y-12">
        {/* Contact channels */}
        <section>
          <h2 className="text-xl font-bold text-brand-gold mb-6">{text.channelsTitle}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {contactChannels.map((ch) => (
              <a
                key={ch.label}
                href={ch.href}
                target="_blank"
                rel="noopener noreferrer"
                className="group rounded-2xl border border-brand-gold/15 bg-black/20 p-5 text-center space-y-3 hover:border-brand-gold/35 hover:bg-black/30 transition-all"
              >
                <ch.icon className={`w-8 h-8 mx-auto ${ch.color} group-hover:scale-110 transition-transform`} />
                <p className="text-xs font-semibold text-brand-cream/50">{ch.label}</p>
                <p className="text-xs text-brand-gold/70 break-all">{ch.value}</p>
              </a>
            ))}
          </div>
        </section>

        {/* Contact form */}
        <section className="grid md:grid-cols-5 gap-8">
          {/* Info panel */}
          <div className="md:col-span-2 space-y-6">
            <Card className="p-6 space-y-4">
              <h3 className="font-bold text-brand-gold">{text.whenTitle}</h3>
              <ul className="space-y-3 text-sm text-brand-cream/60">
                {text.when.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="text-brand-gold shrink-0">◆</span>
                    {item}
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="p-6 space-y-4">
              <h3 className="font-bold text-brand-gold">{text.quickTitle}</h3>
              <ul className="space-y-3 text-sm text-brand-cream/60">
                {text.quick.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="text-brand-gold shrink-0">◆</span>
                    {item}
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          {/* Form */}
          <div className="md:col-span-3">
            <Card className="p-8 space-y-5">
              {submitted ? (
                <div className="py-12 text-center space-y-4">
                  <CheckCircle className="w-16 h-16 text-emerald-400 mx-auto" />
                  <h3 className="text-xl font-bold text-brand-gold">{text.sentTitle}</h3>
                  <p className="text-brand-cream/60">{text.sentBody}</p>
                  <Button variant="outline" onClick={() => { setSubmitted(false); setForm({ name: '', email: '', subject: '', message: '' }); }}>
                    {text.sendAnother}
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <h2 className="text-xl font-bold text-brand-gold">{text.formTitle}</h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-sm text-brand-cream/60">{text.name}</span>
                      <input
                        type="text"
                        value={form.name}
                        onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                        placeholder={text.namePlaceholder}
                        className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-4 py-2.5 text-sm text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold/50 focus:outline-none focus:ring-2 focus:ring-brand-gold/10 transition-colors"
                        dir={textDir}
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-sm text-brand-cream/60">{text.emailLabel}</span>
                      <input
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                        placeholder={text.emailPlaceholder}
                        className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-4 py-2.5 text-sm text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold/50 focus:outline-none focus:ring-2 focus:ring-brand-gold/10 transition-colors"
                        dir="ltr"
                      />
                    </label>
                  </div>

                  <label className="block space-y-1.5">
                    <span className="text-sm text-brand-cream/60">{text.subject}</span>
                    <input
                      type="text"
                      value={form.subject}
                      onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                      placeholder={text.subjectPlaceholder}
                      className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-4 py-2.5 text-sm text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold/50 focus:outline-none focus:ring-2 focus:ring-brand-gold/10 transition-colors"
                      dir={textDir}
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-sm text-brand-cream/60">{text.message}</span>
                    <textarea
                      rows={6}
                      value={form.message}
                      onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                      placeholder={text.messagePlaceholder}
                      className="w-full rounded-xl border border-brand-gold/20 bg-black/30 px-4 py-2.5 text-sm text-brand-cream placeholder:text-brand-cream/30 focus:border-brand-gold/50 focus:outline-none focus:ring-2 focus:ring-brand-gold/10 resize-none transition-colors"
                      dir={textDir}
                    />
                  </label>

                  {error && (
                    <p className="text-red-400 text-sm" role="alert" aria-live="polite">{error}</p>
                  )}

                  <Button type="submit" disabled={loading} className="w-full gap-2">
                    <Send className="w-4 h-4" />
                    {loading ? text.sending : text.send}
                  </Button>
                </form>
              )}
            </Card>
          </div>
        </section>

        {/* The verse is Arabic by nature and stays Arabic; only the caption follows the page. */}
        <section className="rounded-2xl border border-brand-gold/20 bg-brand-gold/5 p-8 text-center space-y-3">
          <p className="text-xl font-arabic leading-loose text-brand-cream" dir="rtl">
            ﴿ وَتَعَاوَنُوا عَلَى الْبِرِّ وَالتَّقْوَىٰ ﴾
          </p>
          <p className="text-brand-gold/50 text-sm">{text.verseCaption}</p>
        </section>
      </Container>
    </main>
  );
}
