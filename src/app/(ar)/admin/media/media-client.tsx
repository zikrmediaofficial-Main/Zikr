"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Container } from "@/components/ui/container";
import { Button } from "@/components/ui/button";
import { AdminCard, AdminCardGrid } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { PurgeGeneratedVideosControl } from "@/features/admin/components/purge-generated-videos-control";
import { redirectToAdminStepUp } from "@/features/admin/utils/step-up-client";
import { ADMIN_MEDIA_LIST_LIMIT, isAllowedMediaImageType, MAX_MEDIA_IMAGE_BYTES, MEDIA_IMAGE_ACCEPT } from "@/features/media/services/media-asset-limits";

import { AdminPageHeader } from "@/features/admin/components/ui/admin-page-header";
type Asset = {
  id: string;
  name: string;
  title: string | null;
  media_type: string;
  asset_type: string | null;
  url: string;
  mime_type: string | null;
  size_bytes: number | null;
  license: string | null;
  attribution: string | null;
  rights_verified: boolean;
  verified_rights: boolean;
  published: boolean;
  source_id: string | null;
};

const folders = ["media", "homepage", "stories", "articles", "videos", "competitions", "branding", "kids"];

export default function AdminMediaPage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  // Where the total came from. The exact count is one query and the list is another, and either can
  // fail alone; the page says which one it is reading rather than presenting both as the same fact.
  const [countBasis, setCountBasis] = useState<"exact" | "list" | "atLeastList" | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [warning, setWarning] = useState("");
  const [title, setTitle] = useState("");
  const [altText, setAltText] = useState("");
  const [license, setLicense] = useState("");
  const [attribution, setAttribution] = useState("");
  const [folder, setFolder] = useState("media");
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/media", { cache: "no-store" });
      const payload = (await response.json().catch(() => ({}))) as { assets?: Asset[]; totalCount?: number | null; countBasis?: "exact" | "list" | "atLeastList"; error?: string };
      if (!response.ok) throw new Error(payload.error || "تعذر تحميل مكتبة الوسائط.");
      setAssets(Array.isArray(payload.assets) ? payload.assets : []);
      setTotalCount(typeof payload.totalCount === "number" && Number.isSafeInteger(payload.totalCount) ? payload.totalCount : null);
      setCountBasis(payload.countBasis ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر تحميل مكتبة الوسائط.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const pendingRights = useMemo(() => assets.filter((a) => !(a.rights_verified && a.verified_rights)).length, [assets]);
  const published = useMemo(() => assets.filter((a) => a.published).length, [assets]);

  const columns: readonly AdminColumn<Asset>[] = [
    {
      key: "asset",
      header: "الأصل",
      className: "min-w-[10rem]",
      render: (asset) => (
        <>
          <p className="font-semibold text-brand-cream/85">{asset.title ?? asset.name}</p>
          <p className="mt-1 text-[11px] text-ink-faint" dir="ltr">
            {asset.mime_type ?? asset.media_type}
          </p>
        </>
      ),
    },
    { key: "folder", header: "المجلد", className: "min-w-[7rem] text-brand-cream/55", render: (asset) => asset.asset_type ?? "media" },
    {
      key: "url",
      header: "الرابط",
      className: "min-w-[8rem] text-brand-cream/45",
      render: (asset) => <span dir="ltr">{asset.url}</span>,
    },
    {
      key: "license",
      header: "الترخيص",
      className: "min-w-[6rem] text-brand-cream/45",
      render: (asset) => [asset.license, asset.attribution].filter(Boolean).join(" · ") || "—",
    },
    {
      key: "rights",
      header: "الحقوق",
      className: "min-w-[6rem]",
      render: (asset) =>
        asset.rights_verified && asset.verified_rights ? (
          <span className="text-emerald-300">موثقة</span>
        ) : (
          <span className="text-amber-300">تحتاج توثيق</span>
        ),
    },
    {
      key: "published",
      header: "الحالة",
      className: "min-w-[4.5rem]",
      render: (asset) => (asset.published ? <span className="text-emerald-300">منشور</span> : <span className="text-amber-300">مخفي</span>),
    },
    {
      key: "actions",
      header: "الإجراء",
      className: "min-w-[8rem]",
      render: (asset) => {
        const rightsOk = asset.rights_verified && asset.verified_rights;
        return (
          <div className="flex flex-wrap gap-2">
            {!rightsOk && <Button variant="outline" disabled={busy} onClick={() => void mutate(asset.id, "verify_rights")}>توثيق الحقوق</Button>}
            {rightsOk && !asset.published && <Button variant="outline" disabled={busy} onClick={() => void mutate(asset.id, "publish")}>نشر</Button>}
            {asset.published && <Button variant="outline" disabled={busy} onClick={() => void mutate(asset.id, "unpublish")}>إلغاء النشر</Button>}
          </div>
        );
      },
    },
  ];


  function selectFile(nextFile: File | null, input: HTMLInputElement) {
    setError("");
    if (!nextFile) {
      setFile(null);
      return;
    }
    if (!isAllowedMediaImageType(nextFile.type)) {
      input.value = "";
      setFile(null);
      setError("الصيغ المدعومة: JPG وPNG وWEBP وGIF.");
      return;
    }
    if (nextFile.size <= 0 || nextFile.size > MAX_MEDIA_IMAGE_BYTES) {
      input.value = "";
      setFile(null);
      setError("حجم الصورة يجب ألا يتجاوز 3 ميجابايت.");
      return;
    }
    setFile(nextFile);
  }

  async function upload() {
    setError(""); setMessage(""); setWarning("");
    if (!file) return setError("اختر صورة أولًا.");
    if (!license.trim() && !attribution.trim()) return setError("أدخل الترخيص أو بيانات النسب.");
    setBusy(true);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("title", title.trim() || file.name);
      form.set("alt_text_ar", altText.trim());
      form.set("license", license.trim());
      form.set("attribution", attribution.trim());
      form.set("folder", folder);
      const response = await fetch("/api/admin/media", { method: "POST", body: form });
      const payload = await response.json().catch(() => ({})) as { error?: string; auditRecorded?: boolean };
      if (!response.ok) throw new Error(payload.error || "فشل رفع الأصل.");
      if (payload.auditRecorded === false) {
        setWarning("تم رفع الأصل وحفظه، لكن تعذر تسجيل حدث التدقيق. لا تعِد رفعه؛ راجع مسؤول النظام.");
      } else {
        setMessage("تم رفع الأصل وتسجيله كغير منشور حتى توثيق الحقوق.");
      }
      setTitle(""); setAltText(""); setLicense(""); setAttribution(""); setFile(null);
      const input = document.getElementById("media-file") as HTMLInputElement | null;
      if (input) input.value = "";
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "فشل رفع الأصل.");
    } finally { setBusy(false); }
  }

  async function mutate(id: string, action: "verify_rights" | "publish" | "unpublish") {
    setError(""); setMessage(""); setWarning(""); setBusy(true);
    try {
      const response = await fetch("/api/admin/media", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; nextPath?: string; auditRecorded?: boolean };
      if (!response.ok && payload.error === "step_up_required" && redirectToAdminStepUp(payload.nextPath)) return;
      if (!response.ok) throw new Error(payload.error || "تعذر تنفيذ الإجراء.");
      if (payload.auditRecorded === false) {
        setWarning("تم تنفيذ الإجراء، لكن تعذر تسجيل حدث التدقيق. لا تكرر الإجراء؛ راجع مسؤول النظام.");
      } else {
        setMessage("تم تنفيذ الإجراء.");
      }
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر تنفيذ الإجراء.");
    } finally { setBusy(false); }
  }

  return (
    <Container className="py-10 space-y-6" dir="rtl">
      <AdminPageHeader
  eyebrow={<>MEDIA LIBRARY</>}
        title="الذاكرة والمكتبة الداخلية"
        description={<>ذاكرة ملفات الموقع والفيديوهات المولّدة، وأصول الوسائط وحقوق استخدامها. احتفظ بمخرجات التوليد داخل ZIKR وأدر الملفات من مكان واحد.</>}
      />

      {error && <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-brand-cream/60">{error}</div>}
      {warning && <div role="alert" className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-sm text-brand-cream/60">{warning}</div>}
      {message && <div role="status" className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-brand-cream/60">{message}</div>}

      <PurgeGeneratedVideosControl onCompleted={load} />

      <AdminCardGrid columns={3}>
        <AdminCard><p className="text-xs text-ink-faint">إجمالي الأصول</p><p className="mt-2 text-3xl font-bold text-brand-cream">{totalCount ?? "غير متاح"}</p></AdminCard>
        <AdminCard><p className="text-xs text-ink-faint">حقوق تحتاج مراجعة ضمن أحدث 300 أصل</p><p className="mt-2 text-3xl font-bold text-amber-200">{pendingRights}</p></AdminCard>
        <AdminCard><p className="text-xs text-ink-faint">منشور ضمن أحدث 300 أصل</p><p className="mt-2 text-3xl font-bold text-emerald-200">{published}</p></AdminCard>
      </AdminCardGrid>

      {countBasis === "list" ? (
        <p className="text-xs leading-6 text-brand-cream/40">
          الإجمالي عُدَّ من الجدول نفسه: تعذر في هذه القراءة سؤال قاعدة البيانات عن العدد، والقراءة أعادت أقل من حد العرض ({ADMIN_MEDIA_LIST_LIMIT} صفًا)، فالقائمة هي الجدول كله وطولها هو العدد.
        </p>
      ) : totalCount === null && !error ? (
        <p className="text-xs leading-6 text-amber-200/70">
          لم يُقرأ إجمالي الأصول في هذه الصفحة، فلا يُعرض صفرًا: تعذر سؤال قاعدة البيانات عن العدد، والجدول أكبر من حد العرض ({ADMIN_MEDIA_LIST_LIMIT} صفًا) فطول القائمة لا يكفي. أعد تحميل الصفحة، وإن تكرر تعذر القراءة فافحص اتصال قاعدة البيانات.
        </p>
      ) : null}

      <AdminCard title="رفع أصل جديد" className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان الأصل" className="rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream" />
          <input value={altText} maxLength={500} onChange={(e) => setAltText(e.target.value)} placeholder="النص البديل بالعربية" className="rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream" />
          <input value={license} maxLength={120} onChange={(e) => setLicense(e.target.value)} placeholder="الترخيص" className="rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream" />
          <input value={attribution} maxLength={300} onChange={(e) => setAttribution(e.target.value)} placeholder="النسب / صاحب الحقوق" className="rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream" />
          <select value={folder} onChange={(e) => setFolder(e.target.value)} className="rounded-xl border border-brand-gold/15 bg-black/30 p-3 text-brand-cream">{folders.map((value) => <option key={value} value={value}>{value}</option>)}</select>
          <input id="media-file" type="file" accept={MEDIA_IMAGE_ACCEPT} onChange={(e) => selectFile(e.target.files?.[0] ?? null, e.currentTarget)} className="rounded-xl border border-brand-gold/15 bg-black/30 p-2 text-xs text-brand-cream" />
        </div>
        <Button variant="primary" disabled={busy || !file} onClick={() => void upload()}>{busy ? "جاري التنفيذ..." : "رفع وتسجيل الأصل"}</Button>
      </AdminCard>

      <p className="text-xs text-ink-faint">يعرض الجدول أحدث 300 أصل؛ إجمالي العدد أعلاه محسوب من قاعدة البيانات. مؤشرا الحقوق وحالة النشر محسوبان على هذه الـ300 فقط.</p>

      <AdminCard padded={false}>
        <AdminTable
          rows={assets}
          unavailable={Boolean(error)}
          getRowKey={(asset) => asset.id}
          emptyTitle="لا توجد أصول حتى الآن."
          emptyDescription="استخدم نموذج الرفع بالأعلى لتسجيل أول أصل."
          columns={columns}
        />
        <p className="border-t border-brand-gold/8 px-4 py-3 text-xs text-ink-faint">
          مؤشرا الحقوق والنشر محسوبان على أحدث 300 أصل فقط، لا على المكتبة كاملة.
        </p>
      </AdminCard>
    </Container>
  );
}
