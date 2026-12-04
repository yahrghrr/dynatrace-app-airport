import React from "react";
import { useNavigate } from "react-router-dom";
import { useApp } from "../state";
import { bhs, breachText, flights, gates, forecasts, headline, journey, network, sample, systems, traffic, worst, type Health } from "../sim";
import { useTenantProblems } from "../data";
import { C, HEALTH, HEALTH_LABEL, Badge, Dot, Grid, Kpi, Page, Panel, SimTag, Spark, fmt, myt } from "../components/ui";
import { AskAi, ProblemsHeader, ScenarioPanel, TenantProblems } from "../components/widgets";

/** animated radar with departing flights as blips */
const Radar = ({ now, health }: { now: number; health: Health }) => {
  const fl = flights(now, {});
  const size = 250;
  const c = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: "block" }}>
      <defs>
        <radialGradient id="rg" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#0e7490" stopOpacity=".35" />
          <stop offset="1" stopColor="#020617" stopOpacity=".2" />
        </radialGradient>
        <linearGradient id="sweep" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={C.cyan} stopOpacity="0" />
          <stop offset="1" stopColor={C.cyan} stopOpacity=".55" />
        </linearGradient>
      </defs>
      <circle cx={c} cy={c} r={c - 4} fill="url(#rg)" stroke={`${C.cyan}66`} />
      {[0.25, 0.5, 0.75].map((k) => (
        <circle key={k} cx={c} cy={c} r={(c - 4) * k} fill="none" stroke={`${C.cyan}33`} />
      ))}
      <line x1={4} x2={size - 4} y1={c} y2={c} stroke={`${C.cyan}22`} />
      <line y1={4} y2={size - 4} x1={c} x2={c} stroke={`${C.cyan}22`} />
      <g style={{ transformOrigin: `${c}px ${c}px`, animation: "klia-spin 4s linear infinite" }}>
        <path d={`M${c},${c} L${size - 4},${c} A${c - 4},${c - 4} 0 0,0 ${c + (c - 4) * Math.cos(-0.6)},${c + (c - 4) * Math.sin(-0.6)} Z`} fill="url(#sweep)" />
      </g>
      {fl.map((f, i) => {
        const a = (i / fl.length) * Math.PI * 2 + now / 900000;
        const r = 30 + ((i * 37) % 85);
        const col = f.itRisk > 0.3 ? C.red : C.green;
        return (
          <g key={`${f.flight}-${i}`}>
            <circle cx={c + r * Math.cos(a)} cy={c + r * Math.sin(a)} r={3} fill={col} style={{ filter: `drop-shadow(0 0 4px ${col})` }} className={f.itRisk > 0.3 ? "klia-blink" : undefined} />
            {i < 5 && (
              <text x={c + r * Math.cos(a) + 5} y={c + r * Math.sin(a) - 4} fontSize={8} fill={C.sub}>
                {f.flight}
              </text>
            )}
          </g>
        );
      })}
      <circle cx={c} cy={c} r={7} fill={HEALTH[health]} style={{ filter: `drop-shadow(0 0 10px ${HEALTH[health]})` }} />
      <text x={c} y={c + 24} textAnchor="middle" fontSize={9} fill={C.sub} fontWeight={700} letterSpacing=".15em">
        KUL / WMKK
      </text>
    </svg>
  );
};

const DomainTile = ({ title, health, metric, sub, to, color }: { title: string; health: Health; metric: string; sub: string; to: string; color: string }) => {
  const nav = useNavigate();
  return (
    <div
      className="klia-panel klia-click klia-in"
      onClick={() => nav(to)}
      style={{ padding: "14px 16px", borderColor: health !== "ok" ? `${HEALTH[health]}aa` : undefined, overflow: "hidden" }}
    >
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: HEALTH[health], boxShadow: `0 0 14px ${HEALTH[health]}` }} />
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(220px 80px at 100% 0%, ${color}22, transparent 70%)` }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: ".06em", textTransform: "uppercase", color }}>{title}</span>
        <Dot health={health} />
      </div>
      <div className="klia-num" style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>
        {metric}
      </div>
      <div style={{ fontSize: 11.5, color: C.sub, marginTop: 2 }}>{sub}</div>
      <div style={{ fontSize: 11, color: HEALTH[health], marginTop: 6, fontWeight: 700 }}>{HEALTH_LABEL[health]} →</div>
    </div>
  );
};

export const Overview = () => {
  const { now, scenarios } = useApp();
  const nav = useNavigate();
  const { active } = useTenantProblems();
  const h = headline(now, scenarios);
  const st = journey(now, scenarios);
  const b = bhs(now, scenarios);
  const sys = systems(now, scenarios);
  const nw = network(now, scenarios);
  const fc = forecasts(now, scenarios);
  const gt = gates(now, scenarios);
  const breaches = fc.filter((f) => f.breachAtMin !== null);
  const secHealth: Health = scenarios["cyber-attack"] !== undefined ? "crit" : "warn";

  const domains = {
    passenger: worst(...st.map((s) => s.health)),
    baggage: worst(...b.nodes.map((n) => n.health)),
    systems: worst(...sys.filter((s) => s.tier === 1).map((s) => s.health), active.length > 3 ? "warn" : "ok"),
    network: worst(...nw.links.map((l) => l.health), ...nw.wifi.map((w) => w.health)),
    security: secHealth,
    gates: worst(...gt.services.map((s) => s.health), gt.conflicts > 2 ? "crit" : gt.conflicts ? "warn" : "ok"),
    predictive: breaches.length > 1 ? "crit" : breaches.length ? "warn" : ("ok" as Health),
  };
  const overall = worst(domains.passenger, domains.baggage, domains.systems, domains.network, domains.gates);
  const statusText = { ok: "ALL SYSTEMS NOMINAL", warn: "DEGRADED OPERATIONS", crit: "OPERATIONAL INCIDENT" }[overall];

  const paxSpark = sample((t) => 3600 * traffic(t), now, 48, 15).map((p) => p.v);
  const e2eSpark = sample((t) => journey(t, scenarios).reduce((a, s) => a + s.waitMin, 0), now, 30, 2).map((p) => p.v);
  const bagSpark = sample((t) => bhs(t, scenarios).bagsPerHour, now, 30, 2).map((p) => p.v);

  const ticker = [
    ...st.filter((s) => s.health !== "ok").map((s) => ({ c: HEALTH[s.health], t: `${s.name}: ${fmt(s.waitMin, 1)} min wait (SLA ${s.slaMin})` })),
    ...b.nodes.filter((n) => n.health !== "ok").map((n) => ({ c: HEALTH[n.health], t: `BHS ${n.name}: ${fmt(n.tempC)} °C · ${fmt(n.vibration, 1)} mm/s` })),
    ...sys.filter((s) => s.health !== "ok").map((s) => ({ c: HEALTH[s.health], t: `${s.name}: ${fmt(s.rtMs)} ms · ${fmt(s.errPct, 1)} % errors` })),
    ...breaches.map((f) => ({ c: C.violet, t: `Davis forecast: ${f.name} ${f.metric.toLowerCase()} → ${f.threshold}${f.unit}: ${breachText(f.breachAtMin).toLowerCase()}` })),
    ...active.map((p) => ({ c: C.red, t: `Dynatrace ${p.displayId}: ${p.name}` })),
    { c: C.green, t: `${fmt(h.dayPax)} passengers processed today` },
    { c: C.cyan, t: `BHS throughput ${fmt(b.bagsPerHour)} bags/h · sorter availability ${fmt(b.sorterAvail, 2)} %` },
    { c: C.cyan, t: `On-time performance ${fmt(h.otp)} %` },
  ];

  return (
    <Page
      kicker="Kuala Lumpur International Airport · Terminal 1"
      title="Airport Digital Control Tower"
      subtitle="One pane of glass across passenger processing (IT), baggage handling (OT), airport systems, network, NCII security and 2-hour predictive health, powered by Dynatrace Grail, Davis AI and AppSec."
      actions={
        <>
          <SimTag />
          <AskAi />
        </>
      }
    >
      {/* hero */}
      <div className="klia-panel glow klia-in" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 300px) 1fr", alignItems: "stretch" }}>
          <div style={{ display: "grid", placeItems: "center", padding: 20, background: "radial-gradient(circle at 50% 50%, rgba(34,211,238,.12), transparent 70%)" }}>
            <Radar now={now} health={overall} />
          </div>
          <div style={{ padding: "22px 24px", display: "flex", flexDirection: "column", gap: 16, justifyContent: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <span
                className={overall !== "ok" ? "klia-blink" : undefined}
                style={{
                  fontSize: 13,
                  fontWeight: 900,
                  letterSpacing: ".2em",
                  padding: "6px 14px",
                  borderRadius: 10,
                  color: "#0b1020",
                  background: HEALTH[overall],
                  boxShadow: `0 0 26px ${HEALTH[overall]}`,
                }}
              >
                {statusText}
              </span>
              <span style={{ color: C.sub, fontSize: 12 }}>
                {myt(now)} MYT · traffic bank {fmt(traffic(now) * 100)} % · {active.length} open Davis problem{active.length === 1 ? "" : "s"} in tenant
              </span>
            </div>
            <Grid min={150} gap={12}>
              <Kpi label="Passengers today" value={fmt(h.dayPax)} spark={paxSpark} color={C.cyan} />
              <Kpi label="Kerb → gate time" value={fmt(h.e2eMin, 0)} unit="min" spark={e2eSpark} color={C.violet} health={domains.passenger} />
              <Kpi label="Bags / hour" value={fmt(h.bagsPerHour)} spark={bagSpark} color={C.orange} health={domains.baggage} />
              <Kpi label="Systems availability" value={fmt(h.avail, 2)} unit="%" color={C.green} health={domains.systems} sub="16 airport systems" />
              <Kpi label="On-time perf." value={fmt(h.otp)} unit="%" color={C.blue} sub="next 14 departures" />
              <Kpi label="Cost at risk" value={`RM ${fmt(h.costMyr / 1000, 0)}k`} color={C.magenta} health={h.costMyr > 50000 ? "crit" : h.costMyr > 15000 ? "warn" : "ok"} sub="delay + mis-connects" onClick={() => nav("/flights")} />
            </Grid>
          </div>
        </div>
        {/* ticker */}
        <div style={{ borderTop: `1px solid ${C.border}`, background: "rgba(2,6,23,.6)", overflow: "hidden", whiteSpace: "nowrap", padding: "8px 0" }}>
          <div style={{ display: "inline-block", animation: `klia-ticker ${Math.max(30, ticker.length * 6)}s linear infinite` }}>
            {[...ticker, ...ticker].map((x, i) => (
              <span key={i} style={{ marginRight: 42, fontSize: 12.5, fontWeight: 600 }}>
                <span style={{ color: x.c, textShadow: `0 0 8px ${x.c}` }}>◆</span> {x.t}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* domain tiles */}
      <Grid min={175} gap={12}>
        <DomainTile title="Passenger journey" health={domains.passenger} color={C.cyan} to="/journey" metric={`${fmt(st[0].waitMin, 0)} / ${fmt(st[3].waitMin, 0)} min`} sub="check-in / immigration wait" />
        <DomainTile title="Baggage OT" health={domains.baggage} color={C.orange} to="/baggage" metric={`${b.resilience} / 100`} sub={`resilience · EBS ${fmt(b.ebsFill)} % full`} />
        <DomainTile title="Gates & aircraft" health={domains.gates} color={C.blue} to="/gates" metric={`${gt.conflicts} conflicts`} sub={`GAS feed lag ${fmt(gt.feedLagS, 0)} s · ${gt.holding} holding`} />
        <DomainTile title="Systems & AIOps" health={domains.systems} color={C.green} to="/aiops" metric={`${sys.filter((s) => s.health === "ok").length}/${sys.length} healthy`} sub={`${active.length} open problems in tenant`} />
        <DomainTile title="Network" health={domains.network} color={C.blue} to="/network" metric={`${fmt(Math.max(...nw.links.map((l) => l.lossPct)), 2)} % loss`} sub="worst link · core / Wi-Fi / OT" />
        <DomainTile title="Security · NCII" health={domains.security} color={C.magenta} to="/security" metric={scenarios["cyber-attack"] !== undefined ? "Under attack" : "Exposure watch"} sub="AppSec vulnerabilities & attacks" />
        <DomainTile title="Predictive 2h" health={domains.predictive} color={C.violet} to="/predict" metric={`${breaches.length} breach${breaches.length === 1 ? "" : "es"}`} sub="forecast within 120 min" />
      </Grid>

      <Grid cols="minmax(0,1.35fr) minmax(0,1fr) minmax(0,1fr)" gap={16}>
        <Panel title="Passenger flow · live" subtitle="Kerb to gate through MTB Level 5, Aerotrain and piers" right={<SimTag />}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {st.map((s, i) => (
              <div key={s.id} className="klia-row klia-click" onClick={() => nav("/journey")}>
                <span style={{ width: 22, height: 22, borderRadius: 22, display: "grid", placeItems: "center", fontSize: 11, fontWeight: 800, background: `${HEALTH[s.health]}22`, color: HEALTH[s.health], border: `1px solid ${HEALTH[s.health]}` }}>
                  {i + 1}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{s.name}</div>
                  <div style={{ fontSize: 11, color: C.sub }}>{s.where}</div>
                </div>
                <div style={{ width: 90 }}>
                  <Spark values={sample((t) => journey(t, scenarios)[i].waitMin, now, 20, 3).map((p) => p.v)} color={HEALTH[s.health]} height={24} fill={false} />
                </div>
                <div className="klia-num" style={{ textAlign: "right", width: 70 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: HEALTH[s.health] }}>{fmt(s.waitMin, 1)}m</div>
                  <div style={{ fontSize: 10, color: C.dim }}>{s.queue} queued</div>
                </div>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Davis problems · this tenant" right={<ProblemsHeader />}>
          <TenantProblems limit={7} />
        </Panel>
        <Panel title="Predicted to breach in the next 2 hours" subtitle="Davis forecast · prescriptive actions ready as Dynatrace Workflows" right={<Badge color={C.violet}>AI forecast</Badge>}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {fc
              .slice()
              .sort((a, b2) => b2.probability - a.probability)
              .slice(0, 6)
              .map((f) => {
                const hh: Health = f.breachAtMin !== null ? (f.breachAtMin < 45 ? "crit" : "warn") : "ok";
                return (
                  <div key={f.id} className="klia-row klia-click" onClick={() => nav("/predict")} style={{ alignItems: "flex-start", border: `1px solid ${HEALTH[hh]}44` }}>
                    <Dot health={hh} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>{f.name}</div>
                      <div style={{ fontSize: 11, color: C.sub }}>
                        {f.metric} → {f.threshold}
                        {f.unit}
                      </div>
                      <div style={{ fontSize: 12, marginTop: 4, color: HEALTH[hh], fontWeight: 700 }}>
                        {breachText(f.breachAtMin)} · p={fmt(f.probability * 100)}%
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </Panel>
      </Grid>

      <Panel title="Incident scenarios" subtitle="Inject an incident: it ripples through journey, BHS, network, forecasts, 3D map and flights" glow>
        <ScenarioPanel compact wide />
      </Panel>
    </Page>
  );
};
