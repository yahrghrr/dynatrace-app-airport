import React from "react";
import { useApp } from "../state";
import { ppsServices, VENDOR_COLOR, type PpsService } from "../sim";
import { C, HEALTH, Badge, Dot, HealthBadge, fmt, useWidth } from "./ui";

const STAGES: PpsService["stage"][] = ["Check-in", "Bag drop", "Baggage", "Boarding"];

/**
 * Passenger processing services: Amadeus check-in, SITA bag drop & baggage
 * messaging, common-use and boarding, shown as one service chain feeding BHS.
 */
export const PpsChain = () => {
  const { now, scenarios } = useApp();
  const svcs = ppsServices(now, scenarios);
  const [ref, w] = useWidth<HTMLDivElement>();
  const steps = [
    { label: "Check-in", sub: "Altéa DCS · kiosk · web", ids: ["am-cm", "am-kiosk", "am-web"], vendor: "Amadeus" as const },
    { label: "CUPPS", sub: "common-use workstations", ids: ["cupps"], vendor: "Airport" as const },
    { label: "Bag Drop", sub: "tag read · weigh · inject", ids: ["sita-sbd"], vendor: "SITA" as const },
    { label: "BagMessage", sub: "BSM DCS → BHS", ids: ["sita-bsm"], vendor: "SITA" as const },
    { label: "BHS induction", sub: "sorters · EDS · make-up", ids: [], vendor: "Airport" as const },
    { label: "BagManager", sub: "reconcile & load", ids: ["sita-bm"], vendor: "SITA" as const },
  ];
  const n = steps.length;
  const gap = w / n;
  return (
    <div ref={ref} style={{ width: "100%" }}>
      <svg width={w} height={118} style={{ display: "block" }}>
        {steps.slice(0, -1).map((s, i) => {
          const hs = steps[i + 1].ids.map((id) => svcs.find((x) => x.id === id)?.health ?? "ok");
          const bad = hs.includes("crit") ? C.red : hs.includes("warn") ? C.amber : C.cyan;
          return (
            <line
              key={s.label}
              x1={gap * i + gap / 2 + 56}
              x2={gap * (i + 1) + gap / 2 - 56}
              y1={58}
              y2={58}
              stroke={bad}
              strokeWidth={2.5}
              className={`klia-flow ${bad === C.red ? "slow" : ""}`}
              style={{ filter: `drop-shadow(0 0 4px ${bad})` }}
            />
          );
        })}
        {steps.map((s, i) => {
          const items = s.ids.map((id) => svcs.find((x) => x.id === id)).filter((x): x is PpsService => !!x);
          const h = items.some((x) => x.health === "crit") ? "crit" : items.some((x) => x.health === "warn") ? "warn" : "ok";
          const col = VENDOR_COLOR[s.vendor];
          const cx = gap * i + gap / 2;
          const rt = items.length ? items.reduce((a, x) => a + x.rtMs, 0) / items.length : NaN;
          return (
            <g key={s.label}>
              {h !== "ok" && (
                <rect x={cx - 60} y={30} width={120} height={56} rx={14} fill="none" stroke={HEALTH[h]}>
                  <animate attributeName="opacity" values="0.9;0.1;0.9" dur="1.2s" repeatCount="indefinite" />
                </rect>
              )}
              <rect x={cx - 56} y={34} width={112} height={48} rx={12} fill="rgba(11,18,48,.95)" stroke={col} strokeWidth={1.5} style={{ filter: `drop-shadow(0 0 7px ${col})` }} />
              <text x={cx} y={22} textAnchor="middle" fontSize={9.5} fontWeight={800} fill={col} letterSpacing=".12em">
                {s.vendor.toUpperCase()}
              </text>
              <circle cx={cx - 46} cy={46} r={4} fill={HEALTH[h]} />
              <text x={cx} y={55} textAnchor="middle" fontSize={11} fontWeight={800} fill="#fff">
                {s.label}
              </text>
              <text x={cx} y={71} textAnchor="middle" fontSize={10} fill={HEALTH[h]} fontWeight={700}>
                {Number.isFinite(rt) ? `${fmt(rt)} ms` : "OT"}
              </text>
              <text x={cx} y={104} textAnchor="middle" fontSize={10} fill={C.sub}>
                {s.sub}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const PpsTable = ({ stages = STAGES }: { stages?: PpsService["stage"][] }) => {
  const { now, scenarios } = useApp();
  const svcs = ppsServices(now, scenarios).filter((s) => stages.includes(s.stage));
  return (
    <table className="klia-table">
      <thead>
        <tr>
          <th>Stage</th>
          <th>Service</th>
          <th>Vendor</th>
          <th>Touchpoints</th>
          <th>Tx / min</th>
          <th>Response</th>
          <th>Errors</th>
          <th>Avail.</th>
          <th>Health</th>
        </tr>
      </thead>
      <tbody>
        {svcs.map((s) => (
          <tr key={s.id} className={s.health === "crit" ? "hot" : undefined}>
            <td style={{ color: C.sub, fontWeight: 700 }}>{s.stage}</td>
            <td>
              <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                <Dot health={s.health} size={7} />
                {s.name}
              </div>
              <div style={{ fontSize: 10.5, color: C.sub }}>{s.role}</div>
            </td>
            <td>
              <Badge color={VENDOR_COLOR[s.vendor]}>{s.vendor}</Badge>
            </td>
            <td style={{ fontSize: 11, color: C.sub }}>{s.touchpoints}</td>
            <td className="klia-num">{fmt(s.txPerMin)}</td>
            <td className="klia-num" style={{ color: s.rtMs > 1000 ? C.red : C.text }}>
              {fmt(s.rtMs)} ms
            </td>
            <td className="klia-num" style={{ color: s.errPct > 1 ? C.red : C.text }}>
              {fmt(s.errPct, 2)} %
            </td>
            <td className="klia-num">{fmt(s.availability, 2)} %</td>
            <td>
              <HealthBadge health={s.health} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
