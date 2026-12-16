'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { redirectToAdminStepUp } from '@/features/admin/utils/step-up-client';

/**
 * The approval act, on the video's own page.
 *
 * It lived only in the queue's review dialog, so a person who opened one video, saw that it
 * was waiting for review, and looked for the approve action where that action belongs found
 * nothing - and the only control nearby was a nav link named «المراجعة والاعتماد» that took
 * them back to the queue they came from. This is the same five checks and the same
 * approve_publish call, in the place the decision is made.
 *
 * The rules are the ones the queue learned the hard way: the button says why it is disabled,
 * a refusal is reported where the person is looking, a 2xx is not an acceptance until the
 * body says ok and the record reads back as approved.
 */

type ApprovalCheckKey = 'sourceVerified' | 'audioReviewed' | 'visualsReviewed' | 'captionsReviewed' | 'rightsReviewed';

const CHECKS: ReadonlyArray<{ key: ApprovalCheckKey; label: string; short: string }> = [
  { key: 'sourceVerified', label: 'راجعت المصدر الأصلي وتطابق النص معه.', short: 'المصدر' },
  { key: 'audioReviewed', label: 'استمعت إلى الصوت وتأكدت من وضوحه ومناسبته.', short: 'الصوت' },
  { key: 'visualsReviewed', label: 'راجعت المشاهد والتزمت بالهوية وسياسة المحتوى.', short: 'الصورة' },
  { key: 'captionsReviewed', label: 'راجعت الترجمة والعناوين وعدم وجود أخطاء ظاهرة.', short: 'الترجمة' },
  { key: 'rightsReviewed', label: 'تحققت من حقوق استخدام الصوت والصور والعناصر.', short: 'الحقوق' },
];

const EMPTY: Record<ApprovalCheckKey, boolean> = {
  sourceVerified: false,
  audioReviewed: false,
  visualsReviewed: false,
  captionsReviewed: false,
  rightsReviewed: false,
};

export function VideoApprovalPanel({ requestId }: { requestId: string }) {
  const [checks, setChecks] = useState<Record<ApprovalCheckKey, boolean>>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const done = CHECKS.filter((check) => checks[check.key]).length;
  const missing = CHECKS.filter((check) => !checks[check.key]).map((check) => check.short);

  async function approve() {
    if (busy) return;
    if (missing.length > 0) {
      setError('لم يُسجَّل الاعتماد: لم تُعلَّم هذه الفحوص بعد — ' + missing.join('، ') + '.');
      setMessage('');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/video-generation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: requestId, action: 'approve_publish', qaChecklist: checks }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && data?.error === 'step_up_required' && redirectToAdminStepUp(data?.nextPath)) return;
      if (!response.ok) throw new Error(data?.error || 'تعذر اعتماد الفيديو للنشر.');
      if (data?.ok !== true) throw new Error('رد الخادم لم يؤكد الاعتماد. لم يتغير شيء؛ أعد المحاولة.');
      setMessage('تم تسجيل اعتماد الفيديو للنشر. سيُعاد فحص المصدر والوسائط قبل أي نشر مجدول.');
      setChecks(EMPTY);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر اعتماد الفيديو للنشر.');
    } finally {
      setBusy(false);
    }
  }

  // The owner override skips the automated checks for one video and records why. It lives
  // here because this is where the checks live: it needs to know which ones are unticked,
  // and a second copy of that state is how the two flows drifted apart in the first place.
  async function ownerOverride() {
    if (busy) return;
    const skipped = CHECKS.filter((check) => !checks[check.key]).map((check) => check.label);
    const warning = [
      'اعتماد المالك اليدوي: الفحص التلقائي مش هيحكم على الفيديو ده.',
      skipped.length ? 'الفحوص التي ستُتخطى: ' + skipped.join('، ') + '.' : 'كل الفحوص المعلَّمة مكتملة، لكن الاعتماد هيتم يدويًا منك.',
      'العملية هتتسجل باسمك في سجل الإدارة. تكمل؟',
    ].join('\n');
    if (!window.confirm(warning)) return;
    const reason = window.prompt('اكتب سبب الاعتماد اليدوي (هيتسجل في السجل):', '');
    if (!reason || reason.trim().length < 3) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/video-generation', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: requestId, action: 'owner_approve', confirm: true, reason: reason.trim() }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && data?.error === 'step_up_required' && redirectToAdminStepUp(data?.nextPath)) return;
      if (!response.ok) throw new Error(data?.error || 'تعذر الاعتماد اليدوي.');
      if (data?.ok !== true) throw new Error('رد الخادم لم يؤكد الاعتماد اليدوي. لم يتغير شيء.');
      setMessage('تم الاعتماد اليدوي من المالك وتسجيله في سجل الإدارة.');
      setChecks(EMPTY);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر الاعتماد اليدوي.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-amber-300/20 bg-amber-300/5 p-5">
      <div>
        <h2 className="text-lg font-bold text-brand-gold">اعتماد الفيديو للنشر</h2>
        <p className="mt-1 text-sm leading-6 text-brand-cream/60">شاهد الفيديو كاملًا واستمع إلى الصوت، ثم علّم الفحوص الخمسة وسجّل الاعتماد.</p>
      </div>
      {error && <div role="alert" className="whitespace-pre-wrap break-words rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-brand-cream/85">{error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-sm text-brand-cream/85">{message}</div>}
      <div className="space-y-3">
        {CHECKS.map((check) => (
          <label key={check.key} className="flex cursor-pointer items-start gap-3 rounded-xl border border-brand-gold/10 bg-black/15 p-3 text-sm leading-6 text-brand-cream/80">
            <input
              type="checkbox"
              checked={checks[check.key]}
              onChange={(event) => setChecks((current) => ({ ...current, [check.key]: event.target.checked }))}
              className="mt-1 h-4 w-4 accent-amber-300"
            />
            <span>{check.label}</span>
          </label>
        ))}
      </div>
      <p role="status" className="text-xs leading-6 text-brand-cream/70">
        <span className={missing.length ? 'font-semibold text-amber-200/90' : 'font-semibold text-emerald-200/90'}>{done} من {CHECKS.length}</span>
        {missing.length ? ' — الزر معطّل حتى تُعلَّم الفحوص الخمسة. لم يتبقَّ: ' + missing.join('، ') + '.' : ' — الفحوص الخمسة مكتملة؛ الاعتماد جاهز للتسجيل.'}
      </p>
      <Button variant="primary" disabled={busy || missing.length > 0} onClick={() => void approve()}>
        {busy ? 'جاري تسجيل الاعتماد…' : 'اعتماد الفيديو للنشر'}
      </Button>
      <div className="rounded-xl border border-red-400/25 bg-red-500/10 p-4">
        <p className="text-xs leading-5 text-red-200/80">اعتماد المالك اليدوي يتخطى الفحوص الآلية لهذا الفيديو فقط، وبيتسجل باسمك في سجل الإدارة. استخدمه لما تكون راجعت الفيديو بنفسك.</p>
        <Button variant="outline" disabled={busy} onClick={() => void ownerOverride()}>
          {busy ? 'جاري الاعتماد اليدوي…' : 'اعتماد المالك (يدوي)'}
        </Button>
      </div>
    </section>
  );
}
