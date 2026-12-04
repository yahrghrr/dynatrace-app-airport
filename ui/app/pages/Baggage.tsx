import React, { useState } from "react";
import { useApp } from "../state";
import { BHS_LINKS, bhs, bhsAlarms, intensity, ppsServices, sample, type BhsNode } from "../sim";
import { C, HEALTH, AreaChart, Badge, Dot, Gauge, Grid, HealthBadge, Kpi, Legend, Meter, Page, Panel, SimTag, fmt, myt, useWidth } from "../components/ui";
import { AskAi } from "../components/widgets";
import { PpsChain, PpsTable } from "../components/PassengerProcessing";

const KIND_LABEL: Record<BhsNode["kind"], string> = {
  induction: "Induction",
  eds: "Hold baggage screening",
  sorter: "Sorter",
  store: "Storage",
  makeup: "Make-up",
  reclaim: "Reclaim",
  transfer: "Transfer",
};

const Schematic = ({ nodes, selected, onSelect }: { nodes: BhsNode[]; selected: string; onSelect: (id: string) => void }) => {
  const [ref, w] = useWidth<HTMLDivElement>();
  const vw = 880;
  const vh = 380;
  const scale = w / vw;
  const by = Object.fromEntries(nodes.map((n) => [n.id, n]));
  return (
    <div ref={ref} style={{ width: "100%" }}>
      <svg width={w} height={vh * scale} viewBox={`0 0 ${vw} ${vh}`} style={{ display: "block" }}>
        <defs>
          <pattern id="belt" width="10" height="10" patternUnits="userSpaceOnUse">
            <rect width="10" height="10" fill="rgba(148,163,184,.05)" />
          </pattern>
        </defs>
        {["CHECK-IN", "SCREENING", "SORTATION", "STORE & MAKE-UP", "AIRSIDE"].map((z, i) => (
          <g key={z}>
            <rect x={10 + i * 175} y={8} width={165} height={vh - 16} rx={14} fill="url(#belt)" stroke="rgba(99,102,241,.15)" />
            <text x={92 + i * 175} y={26} textAnchor="middle" fill={C.dim} fontSize={10} fontWeight={800} letterSpacing=".15em">
              {z}
            </text>
          </g>
        ))}
        {BHS_LINKS.map(([a, b]) => {
          const A = by[a];
          const B = by[b];
          if (!A || !B) return null;
          const stopped = A.health === "crit" || B.health === "crit";
          const col = stopped ? C.red : A.health === "warn" || B.health === "warn" ? C.amber : C.cyan;
          const mx = (A.x + B.x) / 2;
          const d = `M${A.x},${A.y} C${mx},${A.y} ${mx},${B.y} ${B.x},${B.y}`;
          return (
            <g key={a + b}>
              <path d={d} fill="none" stroke={col} strokeOpacity={0.15} strokeWidth={10} />
              <path d={d} fill="none" stroke={col} strokeWidth={2.4} className={`klia-flow ${stopped ? "slow" : A.load > 70 ? "fast" : ""}`} style={{ filter: `drop-shadow(0 0 4px ${col})` }} />
              {!stopped && (
                <rect width={9} height={6} rx={1.5} fill="#fde68a">
                  <animateMotion dur={`${3 - A.load / 60}s`} repeatCount="indefinite" path={d} rotate="auto" />
                </rect>
              )}
            </g>
          );
        })}
        {nodes.map((n) => {
          const col = HEALTH[n.health];
          const sel = n.id === selected;
          return (
            <g key={n.id} onClick={() => onSelect(n.id)} style={{ cursor: "pointer" }}>
              {n.health !== "ok" && (
                <rect x={n.x - 70} y={n.y - 26} width={140} height={52} rx={12} fill="none" stroke={col}>
                  <animate attributeName="opacity" values="0.9;0.1;0.9" dur="1.2s" repeatCount="indefinite" />
                </rect>
              )}
              <rect
                x={n.x - 66}
                y={n.y - 22}
                width={132}
                height={44}
                rx={10}
                fill={sel ? "rgba(34,211,238,.18)" : "rgba(11,18,48,.95)"}
                stroke={sel ? C.cyan : col}
                strokeWidth={sel ? 2 : 1.3}
                style={{ filter: `drop-shadow(0 0 ${sel ? 10 : 5}px ${sel ? C.cyan : col})` }}
              />
              <circle cx={n.x - 54} cy={n.y - 9} r={4} fill={col} />
              <text x={n.x - 44} y={n.y - 5} fill="#fff" fontSize={10.5} fontWeight={700}>
                {n.name.length > 20 ? `${n.name.slice(0, 19)}…` : n.name}
              </text>
              <text x={n.x - 58} y={n.y + 12} fill={C.sub} fontSize={9.5}>
                {fmt(n.load)}% · {fmt(n.tempC)}°C · {fmt(n.vibration, 1)}mm/s
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const ISO_ZONES = [
  { z: "A", max: 2.8, c: C.green, d: "new machine" },
  { z: "B", max: 4.5, c: C.cyan, d: "unrestricted" },
  { z: "C", max: 7.1, c: C.amber, d: "restricted" },
  { z: "D", max: 12, c: C.red, d: "damage" },
];

export const Baggage = () => {
  const { now, scenarios } = useApp();
  const [sel, setSel] = useState("s2");
  const b = bhs(now, scenarios);
  const node = b.nodes.find((n) => n.id === sel) ?? b.nodes[0];
  const alarms = bhsAlarms(now, scenarios);
  const jam = intensity(scenarios, "bhs-sorter-jam", now);
  const pps = ppsServices(now, scenarios);
  const sbd = pps.find((s) => s.id === "sita-sbd");
  const bsm = pps.find((s) => s.id === "sita-bsm");
  const dcsSvc = pps.find((s) => s.id === "am-cm");
  const idx = b.nodes.findIndex((n) => n.id === node.id);
  const tempSeries = [
    { name: `${node.name} temp °C`, color: C.orange, points: sample((t) => bhs(t, scenarios).nodes[idx].tempC, now, 60, 2) },
  ];
  const vibSeries = [{ name: "Vibration mm/s", color: C.violet, points: sample((t) => bhs(t, scenarios).nodes[idx].vibration, now, 60, 2) }];
  const thr = [
    { name: "Bags / h", color: C.cyan, points: sample((t) => bhs(t, scenarios).bagsPerHour, now, 60, 2) },
    { name: "EDS screened / h", color: C.violet, points: sample((t) => bhs(t, scenarios).edsPerHour, now, 60, 2) },
  ];
  const resilience = [
    { c: "Tilt-tray sorters S1/S2", red: "Twin loop, 2N", drill: "12 Nov", mtbf: 1840, mttr: 22, spof: false, ok: jam === 0 },
    { c: "EDS CT banks", red: "N+1 CT per bank", drill: "28 Oct", mtbf: 3120, mttr: 35, spof: false, ok: true },
    { c: "Early bag store cranes", red: "Crane pair", drill: "03 Nov", mtbf: 2600, mttr: 40, spof: false, ok: b.ebsFill < 85 },
    { c: "Satellite transfer line", red: "Single path", drill: "—", mtbf: 2200, mttr: 55, spof: true, ok: true },
    { c: "BHS SCADA servers", red: "Hot standby", drill: "20 Nov", mtbf: 8760, mttr: 6, spof: false, ok: true },
    { c: "PLC network (PROFINET ring)", red: "MRP ring", drill: "15 Nov", mtbf: 9800, mttr: 4, spof: false, ok: true },
    { c: "BRS ↔ DCS interface", red: "Active/active", drill: "18 Nov", mtbf: 4300, mttr: 12, spof: false, ok: true },
  ];

  return (
    <Page
      kicker="Passenger processing services · OT baggage handling"
      title="Bag Drop & Baggage Handling Resiliency"
      subtitle="PLC, SCADA and sensor telemetry (PROFINET, OPC UA, Modbus/TCP) ingested through Dynatrace extensions and OpenPipeline, correlated with the passenger processing services that feed it (Amadeus check-in, SITA Bag Drop, SITA BagMessage and BagManager) so Davis can find root cause across the IT/OT boundary."
      actions={
        <>
          <SimTag />
          <Badge color={C.orange}>IEC 62443 zone</Badge>
          <AskAi label="Assess BHS resilience" />
        </>
      }
    >
      <Panel
        title="Passenger processing services → BHS"
        subtitle="Every bag starts as an Amadeus check-in, is tagged and injected at a SITA Bag Drop, announced by a SITA BSM, sorted by the BHS and reconciled in SITA BagManager"
        glow
        right={
          <>
            <Badge color="#60a5fa">Amadeus check-in</Badge>
            <Badge color="#f472b6">SITA bag drop & baggage</Badge>
          </>
        }
      >
        <PpsChain />
        <Grid min={170} gap={10} style={{ margin: "4px 0 14px" }}>
          <Kpi label="Amadeus DCS check-in" value={fmt(dcsSvc?.rtMs ?? 0)} unit="ms" health={dcsSvc?.health} color="#60a5fa" sub={`${fmt(dcsSvc?.txPerMin ?? 0)} tx/min`} />
          <Kpi label="SITA Bag Drop tag & inject" value={fmt(sbd?.rtMs ?? 0)} unit="ms" health={sbd?.health} color="#f472b6" sub={`${fmt(sbd?.txPerMin ?? 0)} bags/min · ${fmt(sbd?.errPct ?? 0, 1)} % rejects`} />
          <Kpi label="SITA BSM delivery" value={fmt(bsm?.rtMs ?? 0)} unit="ms" health={bsm?.health} color="#f472b6" sub="DCS → BHS / BagManager" />
          <Kpi label="Bag drop availability" value={fmt(sbd?.availability ?? 0, 2)} unit="%" health={sbd?.health} color={C.green} sub="48 SITA units, MTB L5" />
        </Grid>
        <PpsTable />
      </Panel>

      <Grid min={160} gap={12}>
        <Kpi label="Bags / hour" value={fmt(b.bagsPerHour)} color={C.cyan} spark={thr[0].points.map((p) => p.v)} health={jam > 0 ? "crit" : "ok"} />
        <Kpi label="Sorter availability" value={fmt(b.sorterAvail, 2)} unit="%" color={C.green} health={b.sorterAvail < 99 ? "crit" : b.sorterAvail < 99.8 ? "warn" : "ok"} />
        <Kpi label="Jams / 1k bags" value={fmt(b.jamsPer1k, 1)} color={C.amber} health={b.jamsPer1k > 4 ? "crit" : b.jamsPer1k > 1.5 ? "warn" : "ok"} />
        <Kpi label="Mis-sort rate" value={fmt(b.missortPct, 2)} unit="%" color={C.violet} health={b.missortPct > 1 ? "crit" : b.missortPct > 0.4 ? "warn" : "ok"} />
        <Kpi label="EBS fill" value={fmt(b.ebsFill)} unit="%" color={C.blue} health={b.ebsFill > 85 ? "crit" : b.ebsFill > 70 ? "warn" : "ok"} />
        <Kpi label="Mis-connect risk" value={fmt(b.misconnectRisk)} unit="bags" color={C.magenta} health={b.misconnectRisk > 60 ? "crit" : b.misconnectRisk > 20 ? "warn" : "ok"} />
      </Grid>

      <Grid cols="minmax(0,2.2fr) minmax(0,1fr)" gap={16}>
        <Panel title="BHS digital twin · live" subtitle="Click a component. Dashes = bag flow; red = stopped; yellow trays = bags in transit." glow>
          <Schematic nodes={b.nodes} selected={sel} onSelect={setSel} />
        </Panel>
        <Panel title={node.name} subtitle={`${KIND_LABEL[node.kind]} · ${node.plc}`} right={<HealthBadge health={node.health} />}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 12.5 }}>
            {[
              ["Protocol", node.protocol],
              ["Redundancy", node.redundancy],
              ["Load", `${fmt(node.load)} %`],
              ["Drive temperature", `${fmt(node.tempC, 1)} °C`],
              ["Vibration (ISO 10816)", `${fmt(node.vibration, 2)} mm/s`],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid rgba(148,163,184,.1)", paddingBottom: 6 }}>
                <span style={{ color: C.sub }}>{k}</span>
                <strong className="klia-num">{v}</strong>
              </div>
            ))}
            <div>
              <div style={{ fontSize: 11, color: C.sub, marginBottom: 6 }}>ISO 10816 vibration zone</div>
              <div style={{ display: "flex", gap: 3 }}>
                {ISO_ZONES.map((z, i) => {
                  const lo = i ? ISO_ZONES[i - 1].max : 0;
                  const on = node.vibration >= lo && node.vibration < z.max;
                  return (
                    <div key={z.z} style={{ flex: 1, textAlign: "center", padding: "5px 0", borderRadius: 6, background: on ? z.c : `${z.c}22`, color: on ? "#0b1020" : z.c, fontWeight: 800, fontSize: 11, boxShadow: on ? `0 0 12px ${z.c}` : undefined }}>
                      {z.z}
                      <div style={{ fontSize: 9, fontWeight: 600 }}>{z.d}</div>
                    </div>
                  );
                })}
              </div>
            </div>
            <AreaChart series={tempSeries} height={110} threshold={{ v: 75, label: "Trip 75 °C" }} unit="°" />
            <AreaChart series={vibSeries} height={90} threshold={{ v: 7.1, label: "Zone D" }} />
          </div>
        </Panel>
      </Grid>

      <Grid cols="minmax(0,1fr) minmax(0,1.5fr)" gap={16}>
        <Panel title="Resilience score" subtitle="redundancy, failover health and recovery capacity">
          <div style={{ display: "flex", justifyContent: "space-around", flexWrap: "wrap", gap: 10 }}>
            <Gauge value={b.resilience} label="Resilience" color={b.resilience > 80 ? C.green : b.resilience > 60 ? C.amber : C.red} size={140} suffix="" digits={0} />
            <Gauge value={b.sorterAvail} label="Sorter avail." color={C.cyan} size={120} digits={2} />
            <Gauge value={100 - b.ebsFill} label="EBS headroom" color={C.violet} size={120} digits={0} />
          </div>
          <div style={{ marginTop: 10, fontSize: 12, color: C.sub, lineHeight: 1.6 }}>
            {jam > 0 ? (
              <span>
                <strong style={{ color: C.red }}>S2 is down.</strong> Twin-loop redundancy is absorbing load through S1 at {fmt(b.nodes[5].load)} %. Recovery capacity is
                reduced; an S1 fault now would stop departures sortation.
              </span>
            ) : (
              <span>
                Both sorter loops healthy. Any single component can fail without stopping sortation, except the <strong style={{ color: C.amber }}>satellite transfer line</strong>{" "}
                (single path).
              </span>
            )}
          </div>
        </Panel>
        <Panel title="Redundancy & failover matrix" subtitle="last failover drill, MTBF and MTTR per subsystem">
          <table className="klia-table">
            <thead>
              <tr>
                <th>Subsystem</th>
                <th>Redundancy</th>
                <th>Last drill</th>
                <th>MTBF h</th>
                <th>MTTR min</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {resilience.map((r) => (
                <tr key={r.c} className={!r.ok ? "hot" : undefined}>
                  <td style={{ fontWeight: 700 }}>{r.c}</td>
                  <td>{r.spof ? <Badge color={C.amber}>⚠ {r.red}</Badge> : <Badge color={C.green}>{r.red}</Badge>}</td>
                  <td>{r.drill}</td>
                  <td className="klia-num">{fmt(r.mtbf)}</td>
                  <td className="klia-num">{r.mttr}</td>
                  <td>{r.ok ? <Dot health="ok" pulse={false} /> : <Badge color={C.red}>DEGRADED</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </Grid>

      <Grid cols="minmax(0,1.3fr) minmax(0,1fr)" gap={16}>
        <Panel title="Sortation throughput" subtitle="last 2 h" right={<Legend items={thr} />}>
          <AreaChart series={thr} height={220} />
        </Panel>
        <Panel title="SCADA alarm journal" subtitle="PLC alarms ingested as logs & events">
          <div className="klia-scroll" style={{ maxHeight: 240, overflow: "auto", display: "flex", flexDirection: "column", gap: 4, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 11.5 }}>
            {alarms.map((a, i) => {
              const col = a.sev === "crit" ? C.red : a.sev === "warn" ? C.amber : C.cyan;
              return (
                <div key={i} style={{ display: "flex", gap: 8, padding: "5px 8px", borderRadius: 8, background: `${col}12`, borderLeft: `3px solid ${col}` }}>
                  <span style={{ color: C.dim }}>{myt(a.at)}</span>
                  <span style={{ color: col, fontWeight: 800, width: 38 }}>{a.sev.toUpperCase()}</span>
                  <span style={{ color: C.sub, width: 80 }}>{a.src}</span>
                  <span style={{ flex: 1 }}>{a.msg}</span>
                </div>
              );
            })}
          </div>
        </Panel>
      </Grid>

      <Panel title="Component load" subtitle="utilisation per BHS segment">
        <Grid min={220} gap={12}>
          {b.nodes.map((n) => (
            <div key={n.id} className="klia-click" onClick={() => setSel(n.id)}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                <span>
                  <Dot health={n.health} size={7} /> {n.name}
                </span>
                <span className="klia-num">{fmt(n.load)} %</span>
              </div>
              <Meter value={n.load} color={HEALTH[n.health]} />
            </div>
          ))}
        </Grid>
      </Panel>
    </Page>
  );
};
