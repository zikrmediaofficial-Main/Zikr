"use client";

import type { CSSProperties } from "react";
import type { ShiftReport, ShiftView } from "./passengers";

/**
 * The shift on screen: Arabic, right to left, DOM.
 *
 * DOM and not text in the scene, because the scene's budget is draw calls and a
 * number in the world is a texture upload per frame. The HUD is one absolutely
 * positioned layer over the canvas: it costs the renderer nothing, it is sharp at
 * any pixel ratio, and a phone's own font rendering does the Arabic shaping.
 *
 * Latin digits, deliberately. Arabic-Indic zero is a dot, so a fare of zero and a
 * clock at zero both read as a speck in the corner of the box. A number on screen
 * has to be a number.
 *
 * No English anywhere: the game is Arabic on an English page too, so there is no
 * language switch here at all.
 */

const INK = "#fdf3d7";
const GOLD = "#f2c14e";
const GLASS = "rgba(6, 20, 26, 0.84)";
const GLASS_SOFT = "rgba(6, 20, 26, 0.62)";
const EDGE = "rgba(242, 193, 78, 0.34)";
const FONT = "'Noto Kufi Arabic', 'Noto Sans Arabic', 'Segoe UI', Tahoma, system-ui, sans-serif";

/** Latin digits, no grouping surprises, no Arabic-Indic. */
const num = (value: number) => Math.round(value).toLocaleString("en-US");

const money = (value: number) => `${num(value)} ج.م`;

function clock(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

function metres(value: number) {
  return value >= 1000 ? `${(value / 1000).toFixed(1)} كم` : `${num(value)} م`;
}

const chip: CSSProperties = {
  flex: "1 1 0",
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  gap: 1,
  padding: "5px 4px",
  borderRadius: 11,
  border: `1px solid ${EDGE}`,
  background: GLASS,
  lineHeight: 1.1,
};

const chipLabel: CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  color: "rgba(253, 243, 215, 0.72)",
  whiteSpace: "nowrap",
};

const chipValue: CSSProperties = {
  fontSize: 16,
  fontWeight: 800,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  maxWidth: "100%",
};

/** The arrow: up is straight ahead, and it turns with the car. */
function Arrow({ bearing }: { bearing: number }) {
  const degrees = (bearing * 180) / Math.PI;
  return (
    <div
      style={{
        flex: "0 0 auto",
        width: 46,
        height: 46,
        borderRadius: 23,
        display: "grid",
        placeItems: "center",
        border: `1px solid ${EDGE}`,
        background: GLASS,
      }}
      aria-hidden="true"
    >
      <svg width="28" height="28" viewBox="0 0 24 24" style={{ transform: `rotate(${degrees}deg)` }}>
        <path d="M12 3 L19 20 L12 16 L5 20 Z" fill={GOLD} stroke="rgba(0,0,0,0.35)" strokeWidth="0.8" />
      </svg>
    </div>
  );
}

export function RamlShiftHud({
  view,
  message,
  report,
}: {
  view: ShiftView;
  message: string;
  report: ShiftReport | null;
}) {
  const hailing = view.phase === "hailing";
  const onboard = view.phase === "onboard";

  return (
    <div
      dir="rtl"
      lang="ar"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        fontFamily: FONT,
        color: INK,
        textAlign: "right",
      }}
    >
      {/* The shift, in four numbers: which fare, what it has taken, what it must
          take, and how long is left. */}
      <div style={{ position: "absolute", top: 8, left: 8, right: 8, display: "flex", gap: 6 }}>
        <div style={chip}>
          <span style={chipLabel}>الشيفت</span>
          <strong style={chipValue}>
            {num(view.fareNumber)}/{num(view.faresTotal)}
          </strong>
        </div>
        <div style={{ ...chip, borderColor: "rgba(143, 227, 176, 0.45)" }}>
          <span style={chipLabel}>الحصيلة</span>
          <strong style={{ ...chipValue, color: "#9ff0c0" }}>{num(view.cash)}</strong>
        </div>
        <div style={chip}>
          <span style={chipLabel}>الهدف</span>
          <strong style={{ ...chipValue, color: GOLD }}>{num(view.target)}</strong>
        </div>
        <div style={chip}>
          <span style={chipLabel}>الوقت</span>
          <strong style={{ ...chipValue, color: view.clockLeft < 60 ? "#ffb3a7" : INK }}>{clock(view.clockLeft)}</strong>
        </div>
        {/* The damage on the car, while it is happening. It used to appear only in
            the report at the end of the shift, as a repair bill, so a player who
            scraped a wall was told nothing until the shift was over. */}
        <div style={{ ...chip, borderColor: view.damage >= 1 ? "rgba(255,122,102,0.55)" : EDGE }}>
          <span style={chipLabel}>خبطات</span>
          <strong style={{ ...chipValue, color: view.damage >= 1 ? "#ffb3a7" : INK }}>{num(view.damage)}</strong>
        </div>
      </div>

      {/* What to do now. The one line a player reads at a red light. */}
      {!report && view.placeAr ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "absolute",
            top: 62,
            left: 8,
            right: 8,
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "9px 10px",
            borderRadius: 16,
            border: `1px solid ${EDGE}`,
            background: GLASS,
            boxShadow: "0 6px 20px rgba(0,0,0,0.35)",
          }}
        >
          <Arrow bearing={view.bearing} />
          <div style={{ minWidth: 0, flex: "1 1 auto" }}>
            {/* The street the car is on, not the street it is going to. The card
                below already names the destination, and a driver who cannot read
                the name of the street under the wheels cannot use the map. Empty
                between streets, and then the line is not drawn at all. */}
            {view.street ? (
              <div style={{ fontSize: 11, fontWeight: 700, color: "rgba(253,243,215,0.62)", marginBottom: 1 }}>
                أنت في {view.street}
              </div>
            ) : null}
            <div style={{ fontSize: 11, fontWeight: 700, color: hailing ? "#ffd9a0" : "#9ff0c0" }}>
              {hailing ? `راكب مستني${view.familyAr ? ` · ${view.familyAr}` : ""}` : "ودّيه"}
            </div>
            <div
              style={{
                fontSize: 18,
                fontWeight: 900,
                lineHeight: 1.25,
                // A place name is not truncated on a phone: the one word a player
                // reads at a red light has to be the whole word.
                whiteSpace: "normal",
                overflowWrap: "anywhere",
              }}
            >
              {view.placeAr}
            </div>
          </div>
          <div style={{ flex: "0 0 auto", textAlign: "left" }}>
            <div style={{ fontSize: 20, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{metres(view.distance)}</div>
            {/* The speed, because the rule is "inside the ring while slow" and
                there is nothing else on screen that says how slow slow is. */}
            <div style={{ fontSize: 12, fontWeight: 800, color: view.speed > 6 ? "#ffb3a7" : "#9ff0c0" }}>
              {/* Backwards is a fact a driver should see: the number alone is the
                  same number in either gear. */}
              {view.speed < -0.2 ? `رجوع ${num(Math.abs(view.speed) * 3.6)}` : num(Math.abs(view.speed) * 3.6)} كم/س
            </div>
            {onboard ? (
              <div style={{ fontSize: 11, fontWeight: 700, color: "rgba(253,243,215,0.72)" }}>
                العداد {num(view.meter)}
              </div>
            ) : (
              <div style={{ fontSize: 11, fontWeight: 700, color: "rgba(253,243,215,0.72)" }}>قف عند الراكب</div>
            )}
          </div>
        </div>
      ) : null}

      {/* The passenger's patience, and the meter's own clock. Both are bars because
          a bar is read at a glance and a number is read at a stop. */}
      {!report && hailing ? (
        <div style={{ position: "absolute", top: 152, left: 14, right: 14 }}>
          <div style={{ height: 6, borderRadius: 3, background: "rgba(0,0,0,0.45)", overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.max(0, Math.min(1, view.patience)) * 100}%`,
                height: "100%",
                borderRadius: 3,
                background: view.patience < 0.3 ? "#ff7a66" : GOLD,
                transition: "width 120ms linear",
              }}
            />
          </div>
        </div>
      ) : null}

      {!report && onboard ? (
        <div style={{ position: "absolute", top: 152, left: 14, right: 14 }}>
          <div style={{ height: 6, borderRadius: 3, background: "rgba(0,0,0,0.45)", overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.max(0, Math.min(1, view.budgetUsed)) * 100}%`,
                height: "100%",
                borderRadius: 3,
                background: view.budgetUsed > 0.75 ? "#ff7a66" : "#9ff0c0",
                transition: "width 120ms linear",
              }}
            />
          </div>
        </div>
      ) : null}

      {message ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "absolute",
            top: 160,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            padding: "0 12px",
          }}
        >
          <div
            style={{
              maxWidth: "100%",
              padding: "8px 14px",
              borderRadius: 999,
              background: "rgba(20, 74, 52, 0.95)",
              border: "1px solid rgba(159, 240, 192, 0.5)",
              color: "#eafff2",
              fontSize: 14,
              fontWeight: 700,
              textAlign: "center",
              boxShadow: "0 6px 18px rgba(0,0,0,0.4)",
            }}
          >
            {message}
          </div>
        </div>
      ) : null}

      {/* A fare that was lost stays on the panel until somebody boards. The
          toast above is 2.6 s of wall clock and a driver is looking at the road;
          this is the line that says the shift did not skip a fare, the player
          missed one, and which place it was. */}
      {!report && view.notice ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "absolute",
            top: 200,
            left: 0,
            right: 0,
            display: "flex",
            justifyContent: "center",
            padding: "0 12px",
          }}
        >
          <div
            style={{
              maxWidth: "94%",
              padding: "6px 12px",
              borderRadius: 12,
              background: "rgba(74, 24, 20, 0.92)",
              border: "1px solid rgba(255, 122, 102, 0.55)",
              color: "#ffd9d2",
              fontSize: 12,
              fontWeight: 700,
              textAlign: "center",
            }}
          >
            {view.notice}
          </div>
        </div>
      ) : null}

      {report ? <ShiftCard report={report} /> : null}
    </div>
  );
}

/** The end of the shift: the verdict first, then the numbers behind it. */
function ShiftCard({ report }: { report: ShiftReport }) {
  const verdict = report.success ? "نجحت" : "الهدف ما جاش";
  // What the fares earned, what the workshop took, and what is left. The repair
  // bill used to come off each fare as it settled, which is why the first fare a
  // player finished could read -121: the same money, but charged where it read
  // as a hole rather than as a bill.
  const line = report.repairs > 0
    ? `الدخل ${money(report.taken)}، الورشة خدت ${money(report.repairs)}، فاضل ${money(report.cash)}.`
    : `جمعت ${money(report.cash)} في ${num(report.delivered)} مشوار.`;
  const cells = [
    { label: "مشاوير", value: num(report.delivered) },
    { label: "ضايع", value: num(report.missed) },
    { label: "دخل", value: money(report.taken) },
    { label: "خبطات", value: money(report.repairs) },
    { label: "الصافي", value: money(report.cash) },
    { label: "الهدف", value: money(report.target) },
  ];

  return (
    <div
      style={{
        position: "absolute",
        left: 10,
        right: 10,
        top: 60,
        bottom: 96,
        display: "grid",
        placeItems: "center",
        borderRadius: 20,
        border: `1px solid ${report.success ? "rgba(159,240,192,0.55)" : "rgba(255,122,102,0.55)"}`,
        background: "rgba(6, 20, 26, 0.96)",
        padding: 14,
      }}
      role="status"
      aria-live="polite"
    >
      <div style={{ width: "100%", textAlign: "center" }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "rgba(253,243,215,0.7)" }}>خلص الشيفت</div>
        <div style={{ marginTop: 2, fontSize: 26, fontWeight: 900, color: report.success ? "#9ff0c0" : "#ffb3a7" }}>
          {verdict}
        </div>
        <div style={{ marginTop: 4, fontSize: 14, lineHeight: 1.6 }}>{line}</div>
        <div style={{ marginTop: 6, fontSize: 22, letterSpacing: 2, color: GOLD }} aria-label={`${num(report.stars)} من 3`}>
          {"★".repeat(report.stars)}
          <span style={{ color: "rgba(255,255,255,0.16)" }}>{"★".repeat(3 - report.stars)}</span>
        </div>
        <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
          {cells.map((cell) => (
            <div
              key={cell.label}
              style={{
                padding: "6px 8px",
                borderRadius: 12,
                border: "1px solid rgba(253,243,215,0.16)",
                background: GLASS_SOFT,
              }}
            >
              <div style={{ fontSize: 11, color: "rgba(253,243,215,0.65)" }}>{cell.label}</div>
              <div style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{cell.value}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The pause menu: two doors, both one tap, both Arabic.
 *
 * A paused shift used to offer one thing - carry on - so a child whose shift
 * could no longer be won had no way out but closing the page, and in the app
 * that means losing their place. The restart is the shell's own restart: it
 * rebuilds the scene and draws a fresh shift, so the car, the clock, the fares,
 * the cash, the passenger and the shift counter all go back to the start.
 *
 * The hint is here rather than on the pad because this is where a stuck player
 * looks, and because the pad has no room on a 320 px phone for a fifth button.
 */
export function RamlPauseMenu({ onResume, onRestart }: { onResume: () => void; onRestart: () => void }) {
  const button = (extra: CSSProperties): CSSProperties => ({
    width: "100%",
    minHeight: 52,
    borderRadius: 14,
    fontFamily: FONT,
    fontSize: 17,
    fontWeight: 800,
    cursor: "pointer",
    ...extra,
  });
  return (
    <div
      dir="rtl"
      lang="ar"
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 20,
        display: "grid",
        placeItems: "center",
        padding: 16,
        background: "rgba(4, 14, 19, 0.82)",
        fontFamily: FONT,
        color: INK,
        textAlign: "center",
      }}
    >
      <div style={{ width: "100%", maxWidth: 300, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 900, color: GOLD }}>اللعبة واقفة</div>
        <p style={{ margin: 0, fontSize: 12, lineHeight: 1.8, color: "rgba(253,243,215,0.78)" }}>
          علقت في حيطة؟ دُس مطوّل على الدواسة الشمال - اللي تحتها خط أحمر - وارجع لورا.
        </p>
        <button
          type="button"
          onClick={onResume}
          aria-label="متابعة"
          style={button({ border: "1px solid #fdf3d7", background: GOLD, color: "#1b1c1e" })}
        >
          متابعة
        </button>
        <button
          type="button"
          onClick={onRestart}
          aria-label="إعادة الشيفت"
          style={button({ border: "1px solid rgba(255,179,167,0.55)", background: "#3a1a1a", color: "#ffd9d2" })}
        >
          إعادة الشيفت
        </button>
      </div>
    </div>
  );
}
