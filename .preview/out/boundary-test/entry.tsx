
import { createRoot } from "react-dom/client";
import { AdminPanelBoundary } from "@/features/admin/components/ui/admin-panel-boundary";
import { QueueHealthPanel } from "@/app/(admin)/admin/social/queue-health-panel";
import { QueueSummaryTiles } from "@/app/(admin)/admin/social/queue-summary-tiles";
import { QueueCards } from "@/app/(admin)/admin/social/queue-cards";

function Boom(): never {
  throw new Error("boundary test: a child that cannot render");
}

// Every property read throws, so the panel's own render throws rather than the code that builds the
// value. That distinction is the whole point: a throw above the boundary is not the boundary's test.
function throwing(): never {
  return new Proxy({}, { get(): never { throw new Error("boundary test: this value cannot be read"); } }) as never;
}

function Page() {
  return (
    <div>
      <p id="sibling">sibling survives</p>
      <AdminPanelBoundary title="لوحة الاختبار">
        <Boom />
      </AdminPanelBoundary>
      <AdminPanelBoundary title="حالة النشر لكل منصة">
        <QueueHealthPanel platformStats={throwing()} loading={false} tiktokLinked={false} lastTikTokPost={null} />
      </AdminPanelBoundary>
      <AdminPanelBoundary title="ملخص الطابور">
        <QueueSummaryTiles
          tiles={[{ status: "queued", get label(): string { throw new Error("boundary test: tile label"); }, count: "1" }]}
          activeFilter="all"
          onToggle={() => {}}
        />
      </AdminPanelBoundary>
      <AdminPanelBoundary title="طابور النشر — بطاقات الهاتف">
        <QueueCards
          items={[{ id: "1", content_type: "video", get title(): string { throw new Error("boundary test: row title"); } } as never]}
          selected={[]}
          busy={false}
          loading={false}
          insightsGranted={false}
          onToggleSelect={() => {}}
        />
      </AdminPanelBoundary>
      <p id="after">after survives</p>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Page />);
