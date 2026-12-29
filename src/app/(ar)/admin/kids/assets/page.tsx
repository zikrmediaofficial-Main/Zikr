import type { Metadata } from "next";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { AdminCard } from "@/features/admin/components/ui/admin-card";
import { AdminTable, type AdminColumn } from "@/features/admin/components/ui/admin-table";
import { requireAdminPermission } from "@/features/admin/services/admin";
import { supabaseServerAdminRequest } from "@/lib/supabase/server";
import { areMediaAssetRightsVerified, classifyMediaAssetKind } from "@/features/media/services/media-asset-classification";

export const dynamic = "force-dynamic";

type AssetRow = {
  id: string;
  title: string | null;
  name: string | null;
  asset_type: string | null;
  media_type: string | null;
  mime_type: string | null;
  size_bytes: number | null;
  rights_verified: boolean | null;
  verified_rights: boolean | null;
  metadata: Record<string, unknown> | null;
};

function isKidsAsset(asset: AssetRow) {
  const metadata = asset.metadata ?? {};
  const tags = [
    asset.asset_type, asset.media_type,
    metadata.scope, metadata.section, metadata.module, metadata.game_slug,
    metadata.game_id, metadata.asset_role,
  ].map((value) => String(value ?? "").toLowerCase()).join(" ");
  return /kids|kid|children|game|أطفال|لعبة/.test(tags);
}

const number = (value: number) => value.toLocaleString("ar-EG-u-nu-latn");

const sizeLabel = (bytes: number | null) =>
  bytes === null ? "غير معروف" : `${number(Math.round(bytes / 1024))} KB`;

const roleLabel = (asset: AssetRow) =>
  String(asset.metadata?.asset_role ?? asset.metadata?.game_slug ?? asset.metadata?.game_id ?? "غير محدد");

export const metadata: Metadata = { title: "الأصول | الأدمن" };

export default async function KidsAssetsPage() {
  await requireAdminPermission("kids.read");

  let loaded = true;
  let assets: AssetRow[] = [];
  try {
    assets = await supabaseServerAdminRequest<AssetRow[]>(
      "/rest/v1/media_assets?select=id,title,name,asset_type,media_type,mime_type,size_bytes,rights_verified,verified_rights,metadata&order=created_at.desc&limit=300",
      { method: "GET" },
    );
  } catch (error) {
    loaded = false;
    console.error("[admin/kids/assets] failed to load assets:", error);
  }
  const kidsAssets = assets.filter(isKidsAsset);
  const verified = kidsAssets.filter(areMediaAssetRightsVerified).length;
  const unverified = kidsAssets.length - verified;
  const taggedAudio = kidsAssets.filter((asset) => classifyMediaAssetKind(asset) === "audio").length;
  const taggedVisual = kidsAssets.filter((asset) => classifyMediaAssetKind(asset) === "visual").length;
  const unclassified = kidsAssets.length - taggedAudio - taggedVisual;

  const columns: readonly AdminColumn<AssetRow>[] = [
    {
      key: "title",
      header: "الأصل",
      className: "min-w-[10rem]",
      render: (asset) => <p className="font-semibold text-brand-cream/90">{asset.title || asset.name || asset.id}</p>,
    },
    {
      key: "type",
      header: "النوع",
      break: "keep",
      className: "text-brand-cream/65",
      render: (asset) => asset.asset_type || asset.media_type || asset.mime_type || "unknown",
    },
    { key: "size", header: "الحجم", className: "min-w-[4.5rem] text-brand-cream/65", render: (asset) => <span dir="ltr">{sizeLabel(asset.size_bytes)}</span> },
    {
      key: "rights",
      header: "الحقوق",
      className: "min-w-[6rem]",
      render: (asset) =>
        areMediaAssetRightsVerified(asset) ? <span className="text-emerald-300">موثقة</span> : <span className="text-amber-300">تحتاج مراجعة</span>,
    },
    {
      key: "role",
      header: "الدور",
      break: "keep",
      className: "text-brand-cream/55",
      render: (asset) => roleLabel(asset),
    },
  ];

  return (
    <Container className="space-y-8 py-10 text-right" dir="rtl">
      <header className="space-y-2">
        <Link href="/admin/kids/games" className="text-xs text-brand-gold/60 hover:text-brand-gold">← سجل الألعاب</Link>
        <p className="mt-4 text-xs tracking-[0.2em] text-ink-faint">KIDS / ASSET GOVERNANCE</p>
        <h1 className="text-3xl font-bold text-brand-gold">أصول الألعاب والأطفال</h1>
        <p className="max-w-4xl text-sm leading-7 text-brand-cream/55">هذه الشاشة لا تعتبر كل الوسائط العامة أصولًا للأطفال. يظهر الأصل عند تصنيفه صراحةً بنوع kids أو ببيانات metadata.scope أو metadata.section أو metadata.game_slug أو metadata.game_id. تعرض القائمة أحدث 300 أصل فقط؛ استخدم مكتبة الوسائط للبحث عن الأصول الأقدم.</p>
      </header>

      {!loaded && <div role="alert" className="rounded-2xl border border-red-500/25 bg-red-500/10 p-4 text-sm text-brand-cream/60">تعذر قراءة مكتبة الوسائط. حالة الأصول غير متاحة وليست صفرًا.</div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Card><p className="text-xs text-brand-cream/40">أصول مرتبطة بالأطفال</p><p className="mt-2 text-3xl font-bold text-brand-gold">{loaded ? number(kidsAssets.length) : "غير متاح"}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">أصول صوتية</p><p className="mt-2 text-3xl font-bold text-sky-200">{loaded ? number(taggedAudio) : "غير متاح"}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">أصول مرئية</p><p className="mt-2 text-3xl font-bold text-emerald-300">{loaded ? number(taggedVisual) : "غير متاح"}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">أصول غير مصنفة</p><p className="mt-2 text-3xl font-bold text-brand-cream/70">{loaded ? number(unclassified) : "غير متاح"}</p></Card>
        <Card><p className="text-xs text-brand-cream/40">أصول تحتاج تدقيق حقوق</p><p className="mt-2 text-3xl font-bold text-amber-200">{loaded ? number(unverified) : "غير متاح"}</p></Card>
      </section>

      {loaded && kidsAssets.length === 0 && (
        <div role="status" className="rounded-2xl border border-amber-400/25 bg-amber-400/5 p-5 text-sm leading-7 text-brand-cream/60">
          لا توجد أصول موسومة حاليًا على أنها تخص الأطفال أو لعبة بعينها. هذا لا يعني أن مكتبة الوسائط العامة فارغة؛ يعني فقط أن تصنيفها كأصل للأطفال غير موثق في asset_type أو metadata. لا تنقل ملفات عامة إلى الألعاب قبل التحقق من الملكية والحقوق.
        </div>
      )}

      <section className="flex flex-wrap gap-3">
        <Link href="/admin/memory" className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-4 py-2 text-sm font-semibold text-brand-gold">فتح مكتبة الوسائط والذاكرة</Link>
        <Link href="/admin/kids" className="rounded-xl border border-brand-gold/15 px-4 py-2 text-sm text-brand-cream/70">محتوى الأطفال</Link>
      </section>

      {loaded && (
        <AdminCard
          padded={false}
          title="أحدث 300 أصل مصنّف"
          description="يظهر هنا ما صُنّف صراحةً كأصل للأطفال؛ الوسائط العامة تبقى في مكتبة الوسائط."
        >
          <AdminTable
            rows={kidsAssets}
            unavailable={!loaded}
            getRowKey={(asset) => asset.id}
            emptyTitle="لا توجد أصول مصنّفة للأطفال."
            emptyDescription="يظهر الأصل بعد تصنيفه في asset_type أو metadata."
            columns={columns}
          />
          <p className="border-t border-brand-gold/8 px-4 py-3 text-xs text-ink-faint">
            القائمة تعرض أحدث 300 أصل من مكتبة الوسائط، والأعداد في البطاقات أعلاه تخص هذه العينة. الحقوق
            تُقرأ من السجل ولا تُعدّل من هذه الشاشة.
          </p>
        </AdminCard>
      )}
    </Container>
  );
}
