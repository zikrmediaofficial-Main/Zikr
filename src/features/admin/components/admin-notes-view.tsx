import { LocaleLink as Link } from "@/components/layout/locale-link";
import { countLabel } from "@/lib/i18n/arabic-count";
import { formatAdminDateTime } from "@/features/admin/lib/format-date";
import { AdminTable } from "@/features/admin/components/ui/admin-table";
import {
  NOTE_ENTITY_LABELS,
  NOTE_ENTITY_TYPES,
  type AdminNote,
  type NoteEntityType,
} from "@/features/admin/services/notes";
import { resolveNoteAction } from "@/app/(admin)/admin/notes-actions";

/**
 * العرض وحده، بلا قراءة ولا صلاحية: تستدعيه الصفحة بعد أن تقرأ، ويستدعيه معاينة
 * الفريمات بنفس البيانات الوهمية. سبب الفصل أن الفريم يجب أن يكون هذا المكوّن
 * نفسه لا نسخة تشبهه؛ نسخة تشبه الشاشة ليست قياسًا للشاشة.
 */
export function AdminNotesView({
  rows,
  allRows,
  totalOpen,
  readable,
  filter,
  error,
}: {
  rows: readonly AdminNote[];
  allRows: readonly AdminNote[];
  totalOpen: number | null;
  readable: boolean;
  filter: NoteEntityType | null;
  error?: string;
}) {
  const byType = NOTE_ENTITY_TYPES.map((key) => ({
    key,
    label: NOTE_ENTITY_LABELS[key],
    count: allRows.filter((note) => note.entity_type === key).length,
  }));

  const cards = [
    {
      label: "ملاحظات مفتوحة",
      value: totalOpen,
      note: totalOpen === null ? "تعذّر العدّ الدقيق" : "من جدول admin_notes، الآن",
    },
    {
      label: "في هذه الصفحة",
      value: allRows.length,
      note: readable
        ? `أحدث ${countLabel(allRows.length, { one: "ملاحظة", two: "ملاحظتين", few: "ملاحظات", many: "ملاحظة" })}`
        : "تعذّرت القراءة",
    },
    {
      label: "محلولة",
      value: null,
      note: "لا تُعرض هنا: المحلولة تبقى في سجل التدقيق ووقتها",
    },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl px-3 py-6 sm:px-4 sm:py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-brand-gold">الملاحظات</h1>
        <p className="mt-2 max-w-3xl text-xs leading-relaxed text-ink-soft sm:text-sm">
          ملاحظة داخلية على فيلم أو منشور أو عنصر محتوى: ما بقي عليه قبل أن يُنشر أو يُعاد. تبقى مفتوحة حتى يغلقها أحد،
          وكل إنشاء وإغلاق يُسجَّل في سجل التدقيق باسم كاتبه ووقته. هذه ليست التذكيرات (تلك تخص المستخدمين) وليست سجل التدقيق.
        </p>
      </header>

      {error ? (
        <p role="alert" className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-ink">
          {error}
        </p>
      ) : null}

      {/* على الهاتف ثلاثة أرقام في صف واحد: البطاقة العريضة الواحدة تدفن الملاحظات
          تحت ثلاث شاشات، والصفحة كلها عن الملاحظات لا عن عدّها. */}
      <section className="mb-5 grid grid-cols-3 gap-2 sm:mb-6 sm:gap-3">
        {cards.map((card) => (
          <div key={card.label} className="rounded-2xl border border-brand-gold/10 bg-paper-raised p-3 sm:rounded-3xl sm:p-5">
            <p className="text-[11px] leading-tight text-ink-soft sm:text-xs">{card.label}</p>
            <p className="mt-1 text-xl font-bold text-brand-gold sm:mt-2 sm:text-2xl">{card.value ?? "—"}</p>
            <p className="mt-1 hidden text-[11px] text-ink-soft sm:block">{card.note}</p>
          </div>
        ))}
      </section>

      <nav className="mb-4 flex items-center gap-2 overflow-x-auto pb-1 text-xs sm:mb-5 sm:flex-wrap sm:overflow-visible sm:pb-0">
        <Link
          href="/admin/notes"
          className={`shrink-0 rounded-full border px-3 py-1 ${filter === null ? "border-brand-gold bg-brand-gold/15 text-brand-gold" : "border-brand-gold/25 text-ink-soft"}`}
        >
          الكل
        </Link>
        {byType.map((item) => (
          <Link
            key={item.key}
            href={`/admin/notes?type=${item.key}`}
            className={`shrink-0 rounded-full border px-3 py-1 ${filter === item.key ? "border-brand-gold bg-brand-gold/15 text-brand-gold" : "border-brand-gold/25 text-ink-soft"}`}
          >
            {item.label} ({item.count})
          </Link>
        ))}
      </nav>

      {/* تحت 640px الجدول يُمرَّر أفقيًا، وزر الإغلاق يصبح خارج الشاشة: أي أن الإجراء
          الوحيد في الصفحة يحتاج سحبًا جانبيًا. لذلك قائمة بطاقات على الهاتف، وجدول
          على العرض الكامل. نفس البيانات ونفس الفعل، لا نسخة ثانية من الصفحة. */}
      <ul className="space-y-2 sm:hidden">
        {rows.map((row) => (
          <li key={row.id} className="rounded-2xl border border-brand-gold/20 bg-paper-raised p-3">
            <p className="text-[11px] text-ink-soft">
              {NOTE_ENTITY_LABELS[row.entity_type]} · {row.entity_label ?? row.entity_id}
            </p>
            <p className="mt-1 text-sm text-ink">{row.body}</p>
            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-ink-soft">
              <span>
                {row.author_label ?? "مشرف"} · {formatAdminDateTime(row.created_at)}
              </span>
              <form action={resolveNoteAction}>
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="back" value="/admin/notes" />
                <button
                  type="submit"
                  className="rounded-full border border-brand-gold/30 px-3 py-1 text-xs text-brand-gold"
                >
                  إغلاق
                </button>
              </form>
            </div>
          </li>
        ))}
        {readable && rows.length === 0 ? (
          <li className="rounded-2xl border border-brand-gold/20 bg-paper-raised p-4 text-sm text-ink-soft">
            لا ملاحظات مفتوحة. كل ما كُتب على العناصر أُغلق.
          </li>
        ) : null}
        {!readable ? (
          <li className="rounded-2xl border border-brand-gold/20 bg-paper-raised p-4 text-sm text-ink-soft">
            تعذّرت قراءة الملاحظات، وهذا لا يعني أنها فارغة.
          </li>
        ) : null}
      </ul>

      <section className="hidden rounded-3xl border border-brand-gold/20 bg-paper-raised p-3 sm:block sm:p-5">
        <AdminTable
          caption="الملاحظات المفتوحة"
          rows={rows}
          getRowKey={(row) => row.id}
          unavailable={!readable}
          emptyTitle="لا ملاحظات مفتوحة."
          emptyDescription={
            readable
              ? "كل ما كُتب على العناصر أُغلق. الملاحظة الجديدة تُكتب من صفحة العنصر نفسه."
              : "تعذّرت قراءة الملاحظات، وهذا لا يعني أنها فارغة."
          }
          columns={[
            {
              key: "entity",
              header: "العنصر",
              break: "wrap",
              render: (row) => (
                <span className="text-ink">
                  <span className="text-xs text-ink-soft">{NOTE_ENTITY_LABELS[row.entity_type]}</span>
                  <br />
                  {row.entity_label ?? row.entity_id}
                </span>
              ),
            },
            {
              key: "body",
              header: "الملاحظة",
              break: "wrap",
              render: (row) => <span className="text-sm text-ink">{row.body}</span>,
            },
            {
              key: "author",
              header: "الكاتب",
              render: (row) => <span className="text-xs text-ink-soft">{row.author_label ?? "مشرف"}</span>,
            },
            {
              key: "created",
              header: "كُتبت",
              render: (row) => <span className="text-xs text-ink-soft">{formatAdminDateTime(row.created_at)}</span>,
            },
            {
              key: "action",
              header: "إجراء",
              render: (row) => (
                <form action={resolveNoteAction}>
                  <input type="hidden" name="id" value={row.id} />
                  <input type="hidden" name="back" value="/admin/notes" />
                  <button
                    type="submit"
                    className="rounded-full border border-brand-gold/30 px-3 py-1 text-xs text-brand-gold hover:bg-brand-gold/10"
                  >
                    إغلاق
                  </button>
                </form>
              ),
            },
          ]}
        />
      </section>
    </main>
  );
}
