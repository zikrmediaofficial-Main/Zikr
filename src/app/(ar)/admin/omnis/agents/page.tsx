export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { Container } from "@/components/ui/container";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { OMNIS_AGENTS, isOmnisAgentsEnabled } from "@/features/admin/omnis/agents";
import { listProposals, type StoredProposal } from "@/features/admin/omnis/agent-store";
import { fileProposalAction, reviewProposalAction } from "./actions";

export const metadata: Metadata = { title: "الوكلاء ومراجعة الاقتراحات | ZIKR OMNIS" };

const input = "w-full rounded-lg border border-brand-gold/15 bg-black/30 px-3 py-2 text-sm";
const btn = "rounded-lg border border-brand-gold/30 bg-brand-gold/10 px-3 py-1.5 text-xs font-semibold text-brand-gold";

export default async function OmnisAgentsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requireAdminPermission("system.manage");
  const { ok, error } = await searchParams;
  let proposals: StoredProposal[] = [];
  let loadError: string | null = null;
  try {
    proposals = await listProposals();
  } catch {
    loadError = "تعذرت قراءة الاقتراحات. إن لم تُطبَّق ملفات الترحيل بعد فهذا متوقع.";
  }
  return (
    <Container className="space-y-7 py-8 md:py-10" dir="rtl">
      <header className="space-y-3">
        <Link href="/admin/omnis" className="text-xs text-brand-gold/70 hover:text-brand-gold">← OMNIS</Link>
        <h1 className="text-3xl font-bold text-brand-gold">الوكلاء ومراجعة الاقتراحات</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">
          الوكلاء {isOmnisAgentsEnabled() ? "مفعّلون" : "متوقفون (OMNIS_AGENTS_ENABLED)"}. الوكيل يقرأ بنطاقه ويقترح فقط؛ لا يطبّق شيئًا. المراجعة بشرية بصلاحية الوكيل، والتطبيق الفعلي يتم يدويًا خارج هذه الصفحة ثم يُعلَّم "طُبّق". لا يوجد بعد مشغّل يستدعي نموذجًا لتوليد الاقتراحات تلقائيًا: الاقتراحات تُسجَّل عبر هذا النموذج أو واجهة الخادم.
        </p>
      </header>
      {ok ? <p role="status" className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-sm text-brand-cream/60">{ok}</p> : null}
      {error || loadError ? <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-sm text-brand-cream/60">{error ?? loadError}</p> : null}

      <AdminCardGrid columns={3}>
        {OMNIS_AGENTS.map((a) => (
          <AdminCard key={a.key} title={a.label}>
            <div className="space-y-1 text-xs text-brand-cream/60">
              <p>صلاحية المراجعة: <span className="font-mono" dir="ltr">{a.permission}</span></p>
              <p>الأدوات: <span dir="ltr">{a.tools.join(", ")}</span></p>
              <p>الجداول: <span dir="ltr">{a.readTables.join(", ") || "none"}</span></p>
              <p>الميزانية اليومية: {a.dailyTokenBudget.toLocaleString("en")} توكن · {a.maxProposalsPerDay} اقتراح</p>
            </div>
          </AdminCard>
        ))}
      </AdminCardGrid>

      <AdminCard title="تسجيل اقتراح لوكيل">
      <form action={fileProposalAction} className="space-y-2">
        <select name="agent" className={input}>{OMNIS_AGENTS.map((a) => <option key={a.key} value={a.key}>{a.label}</option>)}</select>
        <input name="title" placeholder="العنوان" required maxLength={200} className={input} />
        <input name="target" placeholder="الهدف (ملف أو جدول أو إعداد)" required maxLength={200} className={input} />
        <textarea name="diff" placeholder="التغيير المقترح (diff)" rows={6} required dir="ltr" className={`${input} font-mono`} />
        <button type="submit" className={btn}>تسجيل</button>
      </form>
      </AdminCard>

      <section className="space-y-2">
        <h2 className="font-bold text-brand-gold">الاقتراحات</h2>
        <div className="space-y-3 text-sm">
          {proposals.map((p) => (
            <AdminCard key={p.id} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{p.title}</span><span className="text-xs text-brand-cream/50">{p.agent_key} · {p.status} · {formatAdminDateTime(p.created_at, { locale: "ar-EG" })}</span></div>
              <p className="font-mono text-xs text-brand-cream/50" dir="ltr">{p.target}</p>
              <pre className="max-h-48 overflow-auto rounded-lg bg-black/40 p-3 text-xs" dir="ltr">{p.diff}</pre>
              <form action={reviewProposalAction} className="flex flex-wrap gap-2">
                <input type="hidden" name="id" value={p.id} />
                {p.status === "pending" ? (<><button name="to" value="approved" className={btn}>اعتماد</button><button name="to" value="rejected" className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs text-red-200">رفض</button></>) : null}
                {p.status === "approved" ? <button name="to" value="applied" className={btn}>تم تطبيقه يدويًا</button> : null}
              </form>
            </AdminCard>
          ))}
          {!proposals.length && !loadError ? <p className="text-xs text-brand-cream/40">لا اقتراحات.</p> : null}
        </div>
      </section>
    </Container>
  );
}
