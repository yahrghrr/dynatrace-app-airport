import React, { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { Health } from "../sim";

// ---------------------------------------------------------------------------
// Palette: night-shift control tower
// ---------------------------------------------------------------------------
export const C = {
  bg: "#050816",
  panel: "rgba(13, 20, 45, 0.72)",
  border: "rgba(99, 102, 241, 0.25)",
  text: "#e2e8f0",
  sub: "#94a3b8",
  dim: "#64748b",
  cyan: "#22d3ee",
  blue: "#60a5fa",
  violet: "#a78bfa",
  magenta: "#f472b6",
  green: "#34d399",
  amber: "#fbbf24",
  red: "#fb7185",
  orange: "#fb923c",
};
export const HEALTH: Record<Health, string> = { ok: C.green, warn: C.amber, crit: C.red };
export const HEALTH_LABEL: Record<Health, string> = { ok: "Healthy", warn: "Degraded", crit: "Critical" };

export const fmt = (v: number | undefined | null, digits = 0, unit = "") =>
  v === undefined || v === null || Number.isNaN(v)
    ? "–"
    : `${v.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits })}${unit}`;
export const compact = (v: number) => (v >= 1e6 ? `${fmt(v / 1e6, 1)}M` : v >= 1e4 ? `${fmt(v / 1e3, 1)}k` : fmt(v));
/** HH:MM in Malaysia time */
export const myt = (ms: number) => {
  const d = new Date(ms + 8 * 3600000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
};
/** human duration from minutes */
export const dur = (min: number) => (!Number.isFinite(min) ? "–" : min < 60 ? `${Math.round(min)} min` : min < 2880 ? `${fmt(min / 60, 1)} h` : `${fmt(min / 1440, 0)} d`);
export const ago = (iso: string | number) => {
  const ms = typeof iso === "number" ? iso : Date.parse(iso);
  const m = Math.max(0, Math.round((Date.now() - ms) / 60000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

// ---------------------------------------------------------------------------
// Global CSS (keyframes, background, panels)
// ---------------------------------------------------------------------------
const CSS = `
main:has(.klia-root){padding:0!important;background:#050816!important}
.klia-root{position:relative;min-height:calc(100vh - 48px);color:${C.text};background:
  radial-gradient(1200px 600px at 10% -10%, rgba(34,211,238,.14), transparent 60%),
  radial-gradient(900px 600px at 100% 0%, rgba(167,139,250,.16), transparent 60%),
  radial-gradient(900px 700px at 50% 120%, rgba(244,114,182,.10), transparent 60%),
  linear-gradient(180deg,#050816 0%,#070b22 100%);}
.klia-root:before{content:"";position:absolute;inset:0;pointer-events:none;opacity:.35;background-image:
  linear-gradient(rgba(99,102,241,.08) 1px,transparent 1px),linear-gradient(90deg,rgba(99,102,241,.08) 1px,transparent 1px);
  background-size:42px 42px;mask-image:linear-gradient(180deg,#000 0%,transparent 70%);}
.klia-panel{position:relative;background:${C.panel};border:1px solid ${C.border};border-radius:18px;padding:16px 18px;
  backdrop-filter:blur(14px);box-shadow:0 0 0 1px rgba(255,255,255,.02) inset,0 18px 40px -20px rgba(0,0,0,.8);min-width:0}
.klia-panel.glow:after{content:"";position:absolute;inset:-1px;border-radius:18px;padding:1px;pointer-events:none;
  background:linear-gradient(120deg,rgba(34,211,238,.6),rgba(167,139,250,.2),rgba(244,114,182,.6));
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask-composite:exclude}
.klia-title{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#cbd5e1}
.klia-grad{background:linear-gradient(90deg,#67e8f9,#a78bfa 50%,#f9a8d4);-webkit-background-clip:text;background-clip:text;color:transparent}
.klia-num{font-variant-numeric:tabular-nums;font-feature-settings:"tnum"}
.klia-dtlink{display:inline-flex;align-items:center;gap:4px;cursor:pointer;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:700;white-space:nowrap;border:1px solid;transition:transform .15s,box-shadow .15s}
.klia-dtlink:hover{transform:translateY(-1px);box-shadow:0 0 14px currentColor}
.klia-btn{cursor:pointer;border:1px solid ${C.border};background:rgba(30,41,82,.6);color:${C.text};padding:6px 12px;border-radius:10px;font-size:12px;font-weight:600;transition:all .15s}
.klia-btn:hover{border-color:${C.cyan};box-shadow:0 0 12px rgba(34,211,238,.35)}
.klia-btn.on{background:linear-gradient(90deg,rgba(34,211,238,.25),rgba(167,139,250,.25));border-color:${C.cyan}}
.klia-row{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:12px;border:1px solid transparent;transition:all .15s}
.klia-row:hover{background:rgba(99,102,241,.08);border-color:rgba(99,102,241,.25)}
.klia-click{cursor:pointer}
@keyframes klia-pulse{0%{box-shadow:0 0 0 0 currentColor}70%{box-shadow:0 0 0 8px transparent}100%{box-shadow:0 0 0 0 transparent}}
.klia-dot{display:inline-block;border-radius:50%;flex:none}
.klia-dot.pulse{animation:klia-pulse 1.6s infinite}
@keyframes klia-dash{to{stroke-dashoffset:-40}}
.klia-flow{stroke-dasharray:6 14;animation:klia-dash 1.2s linear infinite}
.klia-flow.fast{animation-duration:.6s}.klia-flow.slow{animation-duration:2.8s}
@keyframes klia-blink{50%{opacity:.25}}
.klia-blink{animation:klia-blink 1.2s ease-in-out infinite}
@keyframes klia-scan{0%{transform:translateY(-100%)}100%{transform:translateY(100%)}}
@keyframes klia-ticker{0%{transform:translateX(0)}100%{transform:translateX(-50%)}}
@keyframes klia-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes klia-spin{to{transform:rotate(360deg)}}
@keyframes klia-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.klia-in{animation:klia-in .5s ease both}
.klia-table{width:100%;border-collapse:separate;border-spacing:0 4px;font-size:12px}
.klia-table th{text-align:left;font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:${C.dim};font-weight:700;padding:0 8px}
.klia-table td{padding:7px 8px;background:rgba(15,23,42,.55);border-top:1px solid rgba(99,102,241,.12);border-bottom:1px solid rgba(99,102,241,.12)}
.klia-table td:first-child{border-left:1px solid rgba(99,102,241,.12);border-radius:10px 0 0 10px}
.klia-table td:last-child{border-right:1px solid rgba(99,102,241,.12);border-radius:0 10px 10px 0}
.klia-table tr.hot td{background:rgba(251,113,133,.08);border-color:rgba(251,113,133,.3)}
.klia-scroll::-webkit-scrollbar{width:6px;height:6px}.klia-scroll::-webkit-scrollbar-thumb{background:rgba(99,102,241,.4);border-radius:6px}
`;
export const GlobalStyles = () => <style>{CSS}</style>;

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
export const Page = ({ title, kicker, subtitle, actions, children }: { title: ReactNode; kicker?: string; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) => (
  <div className="klia-root">
    <div style={{ position: "relative", padding: "22px 26px 60px", display: "flex", flexDirection: "column", gap: 18, maxWidth: 1760, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }} className="klia-in">
        <div>
          {kicker && <div style={{ fontSize: 11, letterSpacing: ".22em", fontWeight: 800, color: C.cyan, textTransform: "uppercase" }}>{kicker}</div>}
          <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.15, letterSpacing: "-.01em" }} className="klia-grad">
            {title}
          </div>
          {subtitle && <div style={{ fontSize: 13, color: C.sub, marginTop: 4, maxWidth: 980 }}>{subtitle}</div>}
        </div>
        {actions && <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>{actions}</div>}
      </div>
      {children}
    </div>
  </div>
);

export const Grid = ({ cols, min = 260, gap = 16, children, style }: { cols?: string; min?: number; gap?: number; children: ReactNode; style?: CSSProperties }) => (
  <div style={{ display: "grid", gridTemplateColumns: cols ?? `repeat(auto-fit, minmax(${min}px, 1fr))`, gap, ...style }}>{children}</div>
);

export const Panel = ({
  title,
  subtitle,
  right,
  children,
  glow,
  style,
  pad,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  glow?: boolean;
  style?: CSSProperties;
  pad?: number;
}) => (
  <div className={`klia-panel klia-in${glow ? " glow" : ""}`} style={{ ...(pad !== undefined ? { padding: pad } : {}), ...style }}>
    {(title || right) && (
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginBottom: 12 }}>
        <div>
          {title && <div className="klia-title">{title}</div>}
          {subtitle && <div style={{ fontSize: 12, color: C.sub, marginTop: 3 }}>{subtitle}</div>}
        </div>
        {right && <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>{right}</div>}
      </div>
    )}
    {children}
  </div>
);

export const Dot = ({ health, size = 9, pulse }: { health: Health; size?: number; pulse?: boolean }) => (
  <span
    className={`klia-dot${pulse ?? health !== "ok" ? " pulse" : ""}`}
    style={{ width: size, height: size, background: HEALTH[health], color: HEALTH[health], boxShadow: `0 0 10px ${HEALTH[health]}` }}
  />
);

export const Badge = ({ color = C.cyan, children, solid }: { color?: string; children: ReactNode; solid?: boolean }) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 5,
      padding: "2px 8px",
      borderRadius: 999,
      fontSize: 10.5,
      fontWeight: 800,
      letterSpacing: ".04em",
      whiteSpace: "nowrap",
      color: solid ? "#0b1020" : color,
      background: solid ? color : `${color}1f`,
      border: `1px solid ${color}55`,
    }}
  >
    {children}
  </span>
);

export const HealthBadge = ({ health }: { health: Health }) => (
  <Badge color={HEALTH[health]}>
    <Dot health={health} size={6} pulse={false} />
    {HEALTH_LABEL[health].toUpperCase()}
  </Badge>
);

export const SimTag = () => (
  <span title="Simulated KLIA telemetry (digital twin). Real Dynatrace data is marked LIVE.">
    <Badge color={C.violet}>DIGITAL TWIN</Badge>
  </span>
);
export const LiveTag = () => (
  <span title="Real data queried from this Dynatrace environment via DQL">
    <Badge color={C.green}>
      <span className="klia-dot pulse" style={{ width: 6, height: 6, background: C.green, color: C.green }} />
      LIVE TENANT
    </Badge>
  </span>
);

// ---------------------------------------------------------------------------
// KPI tile
// ---------------------------------------------------------------------------
export const Kpi = ({
  label,
  value,
  unit,
  sub,
  color = C.cyan,
  spark,
  health,
  onClick,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  sub?: ReactNode;
  color?: string;
  spark?: number[];
  health?: Health;
  onClick?: () => void;
}) => (
  <div
    className={`klia-panel klia-in${onClick ? " klia-click" : ""}`}
    onClick={onClick}
    style={{ padding: "14px 16px", overflow: "hidden", borderColor: health && health !== "ok" ? `${HEALTH[health]}88` : undefined }}
  >
    <div style={{ position: "absolute", inset: 0, background: `radial-gradient(260px 90px at 100% 0%, ${color}22, transparent 70%)`, pointerEvents: "none" }} />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
      <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", color: C.sub }}>{label}</div>
      {health && <Dot health={health} size={8} />}
    </div>
    <div className="klia-num" style={{ fontSize: 30, fontWeight: 800, marginTop: 4, color: "#fff", textShadow: `0 0 18px ${color}66`, lineHeight: 1.1 }}>
      {value}
      {unit && <span style={{ fontSize: 14, color: C.sub, fontWeight: 600, marginLeft: 3 }}>{unit}</span>}
    </div>
    {sub && <div style={{ fontSize: 11.5, color: C.sub, marginTop: 3 }}>{sub}</div>}
    {spark && spark.length > 1 && (
      <div style={{ marginTop: 6 }}>
        <Spark values={spark} color={color} height={30} />
      </div>
    )}
  </div>
);

// ---------------------------------------------------------------------------
// Charts (SVG)
// ---------------------------------------------------------------------------
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((e) => setW(Math.max(120, e[0].contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export const Spark = ({ values, color = C.cyan, height = 34, fill = true }: { values: number[]; color?: string; height?: number; fill?: boolean }) => {
  const id = useId().replace(/:/g, "");
  const [ref, w] = useWidth<HTMLDivElement>();
  const v = values.filter((x) => Number.isFinite(x));
  if (v.length < 2) return <div ref={ref} style={{ height }} />;
  const min = Math.min(...v);
  const max = Math.max(...v);
  const r = max - min || 1;
  const pts = v.map((x, i) => [(i / (v.length - 1)) * w, height - 3 - ((x - min) / r) * (height - 6)]);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
  return (
    <div ref={ref} style={{ width: "100%", height }}>
      <svg width={w} height={height} style={{ display: "block", overflow: "visible" }}>
        <defs>
          <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity=".45" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {fill && <path d={`${d}L${w},${height}L0,${height}Z`} fill={`url(#s${id})`} />}
        <path d={d} fill="none" stroke={color} strokeWidth={1.8} style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
        <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={2.8} fill="#fff" stroke={color} strokeWidth={1.5} />
      </svg>
    </div>
  );
};

export type Series = { name: string; color: string; points: { t: number; v: number }[]; dashed?: boolean };

export const AreaChart = ({
  series,
  band,
  height = 200,
  threshold,
  unit = "",
  nowAt,
  yMin,
  stacked,
}: {
  series: Series[];
  band?: { color: string; points: { t: number; lo: number; hi: number }[] };
  height?: number;
  threshold?: { v: number; label: string };
  unit?: string;
  nowAt?: number;
  yMin?: number;
  stacked?: boolean;
}) => {
  const id = useId().replace(/:/g, "");
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const padL = 44;
  const padR = 12;
  const padT = 10;
  const padB = 22;
  const all = series.flatMap((s) => s.points);
  if (!all.length) return <div ref={ref} style={{ height, display: "grid", placeItems: "center", color: C.dim, fontSize: 12 }}>No data</div>;
  const ts = [...all.map((p) => p.t), ...(band?.points.map((p) => p.t) ?? [])];
  const t0 = Math.min(...ts);
  const t1 = Math.max(...ts);
  // stacked: cumulative
  const stackedSeries = stacked
    ? series.map((s, si) => ({
        ...s,
        points: s.points.map((p, i) => ({ t: p.t, v: series.slice(0, si + 1).reduce((a, x) => a + (x.points[i]?.v ?? 0), 0), base: series.slice(0, si).reduce((a, x) => a + (x.points[i]?.v ?? 0), 0) })),
      }))
    : series.map((s) => ({ ...s, points: s.points.map((p) => ({ ...p, base: 0 })) }));
  const vs = [...stackedSeries.flatMap((s) => s.points.map((p) => p.v)), ...(band?.points.flatMap((p) => [p.lo, p.hi]) ?? []), ...(threshold ? [threshold.v] : [])];
  const vMax = Math.max(...vs) * 1.08 || 1;
  const vMin = yMin ?? Math.min(0, Math.min(...vs));
  const x = (t: number) => padL + ((t - t0) / (t1 - t0 || 1)) * (w - padL - padR);
  const y = (v: number) => padT + (1 - (v - vMin) / (vMax - vMin || 1)) * (height - padT - padB);
  const line = (pts: { t: number; v: number }[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const ticks = 4;
  const hoverT = hover !== null ? t0 + ((hover - padL) / (w - padL - padR)) * (t1 - t0) : null;
  const nearest = (pts: { t: number; v: number }[]) => (hoverT === null ? null : pts.reduce((a, p) => (Math.abs(p.t - hoverT) < Math.abs(a.t - hoverT) ? p : a), pts[0]));
  return (
    <div ref={ref} style={{ width: "100%", height, position: "relative" }}>
      <svg
        width={w}
        height={height}
        style={{ display: "block" }}
        onMouseMove={(e) => setHover(e.clientX - e.currentTarget.getBoundingClientRect().left)}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          {stackedSeries.map((s, i) => (
            <linearGradient key={i} id={`a${id}${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={s.color} stopOpacity={stacked ? 0.55 : 0.35} />
              <stop offset="1" stopColor={s.color} stopOpacity={stacked ? 0.15 : 0} />
            </linearGradient>
          ))}
        </defs>
        {Array.from({ length: ticks + 1 }, (_, i) => {
          const v = vMin + ((vMax - vMin) * i) / ticks;
          return (
            <g key={i}>
              <line x1={padL} x2={w - padR} y1={y(v)} y2={y(v)} stroke="rgba(148,163,184,.12)" />
              <text x={padL - 6} y={y(v) + 3} fill={C.dim} fontSize={10} textAnchor="end">
                {compact(v)}
                {unit}
              </text>
            </g>
          );
        })}
        {Array.from({ length: 5 }, (_, i) => {
          const t = t0 + ((t1 - t0) * i) / 4;
          return (
            <text key={i} x={x(t)} y={height - 6} fill={C.dim} fontSize={10} textAnchor={i === 0 ? "start" : i === 4 ? "end" : "middle"}>
              {myt(t)}
            </text>
          );
        })}
        {band && (
          <path
            d={`${band.points.map((p, i) => `${i ? "L" : "M"}${x(p.t)},${y(p.hi)}`).join("")}${[...band.points].reverse().map((p) => `L${x(p.t)},${y(p.lo)}`).join("")}Z`}
            fill={band.color}
            opacity={0.16}
          />
        )}
        {stackedSeries.map((s, i) => (
          <g key={s.name}>
            {!s.dashed && (
              <path
                d={`${line(s.points)}${[...s.points].reverse().map((p) => `L${x(p.t).toFixed(1)},${y(p.base).toFixed(1)}`).join("")}Z`}
                fill={`url(#a${id}${i})`}
              />
            )}
            <path d={line(s.points)} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? "5 4" : undefined} style={{ filter: `drop-shadow(0 0 5px ${s.color})` }} />
          </g>
        ))}
        {threshold && (
          <g>
            <line x1={padL} x2={w - padR} y1={y(threshold.v)} y2={y(threshold.v)} stroke={C.red} strokeDasharray="4 4" strokeWidth={1.4} />
            <text x={w - padR - 4} y={y(threshold.v) - 5} fill={C.red} fontSize={10} fontWeight={700} textAnchor="end">
              {threshold.label}
            </text>
          </g>
        )}
        {nowAt !== undefined && (
          <g>
            <line x1={x(nowAt)} x2={x(nowAt)} y1={padT} y2={height - padB} stroke={C.cyan} strokeWidth={1} strokeDasharray="2 3" />
            <text x={x(nowAt) + 4} y={padT + 9} fill={C.cyan} fontSize={10} fontWeight={700}>
              NOW
            </text>
          </g>
        )}
        {hover !== null && hover > padL && hover < w - padR && (
          <g>
            <line x1={hover} x2={hover} y1={padT} y2={height - padB} stroke="rgba(226,232,240,.35)" />
            {stackedSeries.map((s) => {
              const p = nearest(s.points);
              return p ? <circle key={s.name} cx={x(p.t)} cy={y(p.v)} r={3.5} fill="#fff" stroke={s.color} strokeWidth={2} /> : null;
            })}
          </g>
        )}
      </svg>
      {hover !== null && hoverT !== null && hover > padL && (
        <div
          style={{
            position: "absolute",
            top: 6,
            left: Math.min(hover + 12, w - 190),
            pointerEvents: "none",
            background: "rgba(2,6,23,.92)",
            border: `1px solid ${C.border}`,
            borderRadius: 10,
            padding: "6px 9px",
            fontSize: 11,
            minWidth: 150,
            zIndex: 2,
          }}
        >
          <div style={{ color: C.sub, marginBottom: 3 }}>{myt(hoverT)} MYT</div>
          {series.map((s) => {
            const p = nearest(s.points);
            return (
              <div key={s.name} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                <span style={{ color: s.color }}>● {s.name}</span>
                <span className="klia-num">
                  {p ? fmt(p.v, p.v < 10 ? 2 : 0) : "–"}
                  {unit}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const Legend = ({ items }: { items: { name: string; color: string }[] }) => (
  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 11, color: C.sub }}>
    {items.map((i) => (
      <span key={i.name} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
        <span style={{ width: 10, height: 3, borderRadius: 2, background: i.color, boxShadow: `0 0 6px ${i.color}` }} />
        {i.name}
      </span>
    ))}
  </div>
);

/** radial gauge 0..100 */
export const Gauge = ({ value, label, color, size = 120, suffix = "%", max = 100, digits = 1 }: { value: number; label: string; color: string; size?: number; suffix?: string; max?: number; digits?: number }) => {
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, value / max));
  const arc = 0.75;
  return (
    <div style={{ width: size, textAlign: "center" }}>
      <svg width={size} height={size} style={{ display: "block", margin: "0 auto" }}>
        <g transform={`rotate(135 ${size / 2} ${size / 2})`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(148,163,184,.15)" strokeWidth={9} strokeDasharray={`${c * arc} ${c}`} strokeLinecap="round" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={9}
            strokeDasharray={`${c * arc * frac} ${c}`}
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 6px ${color})`, transition: "stroke-dasharray .8s ease" }}
          />
        </g>
        <text x={size / 2} y={size / 2 + 6} textAnchor="middle" fill="#fff" fontSize={size / 6} fontWeight={800} className="klia-num">
          {fmt(value, digits)}
          <tspan fontSize={size / 11} fill={C.sub}>
            {suffix}
          </tspan>
        </text>
      </svg>
      <div style={{ fontSize: 11, color: C.sub, marginTop: -14, fontWeight: 600 }}>{label}</div>
    </div>
  );
};

export const Meter = ({ value, max = 100, color, height = 6 }: { value: number; max?: number; color: string; height?: number }) => (
  <div style={{ height, borderRadius: height, background: "rgba(148,163,184,.14)", overflow: "hidden", width: "100%" }}>
    <div
      style={{
        width: `${Math.max(0, Math.min(100, (100 * value) / max))}%`,
        height: "100%",
        borderRadius: height,
        background: `linear-gradient(90deg, ${color}99, ${color})`,
        boxShadow: `0 0 10px ${color}`,
        transition: "width .8s ease",
      }}
    />
  </div>
);

/** color scale for heatmaps: green → amber → red */
export const heatColor = (frac: number) => {
  const f = Math.max(0, Math.min(1, frac));
  const stops = [
    [52, 211, 153],
    [34, 211, 238],
    [251, 191, 36],
    [251, 113, 133],
  ];
  const s = f * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(s));
  const k = s - i;
  const c = stops[i].map((a, j) => Math.round(a + (stops[i + 1][j] - a) * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

export const Empty = ({ children }: { children: ReactNode }) => <div style={{ padding: 18, textAlign: "center", color: C.dim, fontSize: 12 }}>{children}</div>;
