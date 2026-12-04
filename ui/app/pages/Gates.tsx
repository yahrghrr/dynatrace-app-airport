import React from "react";
import { useApp } from "../state";
import { gates, intensity, sample, type Health } from "../sim";
import { C, HEALTH, AreaChart, Badge, Dot, Gauge, Grid, HealthBadge, Kpi, Legend, Page, Panel, SimTag, fmt, myt, useWidth } from "../components/ui";
import { AskAi } from "../components/widgets";

type Phase = ReturnType<typeof gates>["phases"][number];

/** aircraft journey from approach to take-off, with an animated aircraft */
const AircraftJourney = ({ phases }: { phases: Phase[] }) => {
  const [ref, w] = useWidth<HTMLDivElement>();
  const n = phases.length;
  const gap = w / n;
  const cx = (i: number) => gap * i + gap / 2;
  const y = 70;
  const groundY = 70;
  const path = `M${cx(0)},${y - 34} Q${cx(1)},${y - 6} ${cx(1)},${groundY} L${cx(n - 2)},${groundY} Q${cx(n - 1)},${groundY} ${cx(n - 1)},${y - 34}`;
  return (
    <div ref={ref} style={{ width: "100%" }}>
      <svg width={w} height={150} style={{ display: "block" }}>
        <path d={path} fill="none" stroke="rgba(148,163,184,.2)" strokeWidth={8} strokeLinecap="round" />
        <path d={path} fill="none" stroke={C.cyan} strokeWidth={2} className="klia-flow" style={{ filter: `drop-shadow(0 0 4px ${C.cyan})` }} />
        <g>
          <path d="M-9,0 L9,0 M0,-8 L0,8 M-4,6 L4,6" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" style={{ filter: "drop-shadow(0 0 6px #fff)" }} />
          <animateMotion dur="14s" repeatCount="indefinite" path={path} rotate="auto" />
        </g>
        {phases.map((p, i) => {
          const col = HEALTH[p.health];
          return (
            <g key={p.id}>
              {p.health !== "ok" && (
                <circle cx={cx(i)} cy={groundY} r={20} fill="none" stroke={col}>
                  <animate attributeName="r" from="14" to="30" dur="1.5s" repeatCount="indefinite" />
                  <animate attributeName="opacity" from="0.8" to="0" dur="1.5s" repeatCount="indefinite" />
                </circle>
              )}
              <circle cx={cx(i)} cy={groundY} r={14} fill="#0b1230" stroke={col} strokeWidth={2} style={{ filter: `drop-shadow(0 0 6px ${col})` }} />
              <text x={cx(i)} y={groundY + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill="#fff">
                {p.count}
              </text>
              <text x={cx(i)} y={18} textAnchor="middle" fontSize={12} fontWeight={800} fill={col} letterSpacing=".05em">
                {p.name.toUpperCase()}
              </text>
              <text x={cx(i)} y={groundY + 36} textAnchor="middle" fontSize={11} fill="#fff" fontWeight={700}>
                avg {fmt(p.avgMin, 0)} min
              </text>
              <text x={cx(i)} y={groundY + 53} textAnchor="middle" fontSize={10} fill={C.sub}>
                {p.sys}
              </text>
              <text x={cx(i)} y={groundY + 70} textAnchor="middle" fontSize={10} fill={C.dim}>
                {p.count} aircraft
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/** stand / gate occupancy Gantt, −1 h … +3 h */
const StandGantt = ({ data, now }: { data: ReturnType<typeof gates>; now: number }) => {
  const t0 = now - 60 * 60000;
  const t1 = now + 180 * 60000;
  const pct = (t: number) => `${(100 * (Math.max(t0, Math.min(t1, t)) - t0)) / (t1 - t0)}%`;
  const stands = [...new Set(data.blocks.map((b) => b.stand))];
  const ticks = Array.from({ length: 5 }, (_, i) => t0 + i * 60 * 60000);
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "48px 1fr", fontSize: 10, color: C.dim, marginBottom: 4 }}>
        <span />
        <div style={{ position: "relative", height: 14 }}>
          {ticks.map((t) => (
            <span key={t} style={{ position: "absolute", left: pct(t), transform: "translateX(-50%)" }}>
              {myt(t)}
            </span>
          ))}
        </div>
      </div>
      {stands.map((st) => (
        <div key={st} style={{ display: "grid", gridTemplateColumns: "48px 1fr", alignItems: "center", marginBottom: 4 }}>
          <span style={{ fontWeight: 800, fontSize: 12, color: st.startsWith("C") ? C.violet : st.startsWith("A") || st.startsWith("B") ? C.cyan : C.blue }}>{st}</span>
          <div style={{ position: "relative", height: 24, borderRadius: 6, background: "rgba(148,163,184,.06)" }}>
            <div style={{ position: "absolute", left: pct(now), top: -2, bottom: -2, width: 2, background: C.cyan, boxShadow: `0 0 8px ${C.cyan}`, zIndex: 2 }} />
            {data.blocks
              .filter((b) => b.stand === st)
              .map((b) => {
                const col = b.conflict ? C.red : b.status === "on-block" ? C.green : b.status === "past" ? "rgba(148,163,184,.35)" : C.blue;
                return (
                  <div
                    key={`${b.flight}${b.from}`}
                    title={`${b.flight} · ${b.type} · ${myt(b.from)}–${myt(b.to)}${b.conflict ? " · STAND CONFLICT" : ""}`}
                    className={b.conflict ? "klia-blink" : undefined}
                    style={{
                      position: "absolute",
                      left: pct(b.from),
                      width: `calc(${pct(b.to)} - ${pct(b.from)})`,
                      top: b.conflict ? 12 : 2,
                      height: b.conflict ? 10 : 20,
                      borderRadius: 5,
                      background: `linear-gradient(90deg, ${col}cc, ${col}88)`,
                      border: `1px solid ${col}`,
                      boxShadow: b.conflict ? `0 0 10px ${C.red}` : undefined,
                      fontSize: 10,
                      fontWeight: 700,
                      color: "#fff",
                      padding: "0 5px",
                      overflow: "hidden",
                      whiteSpace: "nowrap",
                      lineHeight: b.conflict ? "10px" : "20px",
                    }}
                  >
                    {b.flight}
                  </div>
                );
              })}
          </div>
        </div>
      ))}
      <div style={{ marginTop: 8 }}>
        <Legend
          items={[
            { name: "On block", color: C.green },
            { name: "Planned", color: C.blue },
            { name: "Departed", color: "#94a3b8" },
            { name: "Stand conflict", color: C.red },
          ]}
        />
      </div>
    </div>
  );
};

export const Gates = () => {
  const { now, scenarios } = useApp();
  const g = gates(now, scenarios);
  const gi = intensity(scenarios, "gas-feed", now);
  const lag = [{ name: "AODB → GAS lag (s)", color: C.violet, points: sample((t) => gates(t, scenarios).feedLagS, now, 60, 2) }];
  const ops = [
    { name: "Re-allocations / h", color: C.amber, points: sample((t) => gates(t, scenarios).reallocs, now, 60, 2) },
    { name: "Stand conflicts", color: C.red, points: sample((t) => gates(t, scenarios).conflicts, now, 60, 2) },
    { name: "Aircraft holding", color: C.magenta, points: sample((t) => gates(t, scenarios).holding, now, 60, 2) },
  ];
  const overall: Health = g.services.some((s) => s.health === "crit") ? "crit" : g.services.some((s) => s.health === "warn") ? "warn" : "ok";

  return (
    <Page
      kicker="Airside · aircraft journey"
      title="Gate Allocation System & Aircraft Journey"
      subtitle="From approach to take-off: the Gate Allocation System (GAS) assigns stands and gates from AODB and A-CDM data, VDGS docks the aircraft and GIDS tells passengers where to go. Dynatrace watches the whole chain, so a stale stand plan is caught before aircraft hold on the taxiway."
      actions={
        <>
          <SimTag />
          <HealthBadge health={overall} />
          <AskAi label="Explain stand plan risk" />
        </>
      }
    >
      <Grid min={165} gap={12}>
        <Kpi label="GAS engine response" value={fmt(g.engineMs)} unit="ms" color={C.cyan} health={g.services[0].health} />
        <Kpi label="AODB → GAS feed lag" value={fmt(g.feedLagS, 1)} unit="s" color={C.violet} health={g.services[1].health} spark={lag[0].points.map((p) => p.v)} />
        <Kpi label="Stand conflicts" value={g.conflicts} color={C.red} health={g.conflicts > 2 ? "crit" : g.conflicts ? "warn" : "ok"} sub="next 3 h" />
        <Kpi label="Aircraft holding for stand" value={g.holding} color={C.magenta} health={g.holding > 2 ? "crit" : g.holding ? "warn" : "ok"} />
        <Kpi label="Re-allocations" value={g.reallocs} unit="/ h" color={C.amber} health={g.reallocs > 12 ? "warn" : "ok"} />
        <Kpi label="Stand occupancy" value={fmt(g.occupancy)} unit="%" color={C.green} sub="46 contact + remote stands" />
      </Grid>

      <Panel title="Aircraft journey · live" subtitle="Number = aircraft in each phase · pulse = phase degraded by an IT/OT issue" glow>
        <AircraftJourney phases={g.phases} />
      </Panel>

      <Grid cols="minmax(0,2fr) minmax(0,1fr)" gap={16}>
        <Panel
          title="Stand & gate plan · −1 h to +3 h"
          subtitle="Gate Allocation System output per stand (Contact Pier A/B/G/H, Satellite C)"
          right={gi > 0 ? <Badge color={C.red}>Plan stale · {fmt(g.feedLagS)} s behind AODB</Badge> : <Badge color={C.green}>Plan current</Badge>}
        >
          <StandGantt data={g} now={now} />
        </Panel>
        <Panel title="Plan stability" subtitle="how often the stand plan changes under passengers' feet">
          <div style={{ display: "flex", justifyContent: "space-around", flexWrap: "wrap", gap: 8 }}>
            <Gauge value={g.stability} label="Stability score" color={g.stability > 80 ? C.green : g.stability > 55 ? C.amber : C.red} size={140} suffix="" digits={0} />
            <Gauge value={g.vdgsOnline} label="VDGS online" color={C.cyan} size={120} digits={1} />
          </div>
          <div style={{ marginTop: 8, fontSize: 12, color: C.sub, lineHeight: 1.6 }}>
            {gi > 0 ? (
              <span>
                <strong style={{ color: C.red }}>GAS is working from stale data.</strong> {g.conflicts} stands are double-booked, {g.holding} arrivals are holding, and GIDS is{" "}
                {fmt(g.gidsSyncS)} s behind, so passengers see late gate changes.
              </span>
            ) : (
              <span>Stand plan in sync with AODB. Gate changes are published to GIDS in {fmt(g.gidsSyncS, 1)} s.</span>
            )}
          </div>
        </Panel>
      </Grid>

      <Grid cols="minmax(0,1fr) minmax(0,1fr)" gap={16}>
        <Panel title="Gate Allocation services" subtitle="IT and OT components behind stand assignment">
          <table className="klia-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Role</th>
                <th>Latency</th>
                <th>Health</th>
              </tr>
            </thead>
            <tbody>
              {g.services.map((s) => (
                <tr key={s.name} className={s.health === "crit" ? "hot" : undefined}>
                  <td style={{ fontWeight: 700 }}>
                    <Dot health={s.health} size={7} /> {s.name}
                  </td>
                  <td style={{ fontSize: 11, color: C.sub }}>{s.role}</td>
                  <td className="klia-num">{s.rtMs >= 10000 ? `${fmt(s.rtMs / 1000)} s` : `${fmt(s.rtMs)} ms`}</td>
                  <td>
                    <HealthBadge health={s.health} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Allocation operations" subtitle="last 2 h" right={<Legend items={ops} />}>
          <AreaChart series={ops} height={130} />
          <AreaChart series={lag} height={110} threshold={{ v: 60, label: "Lag SLO 60 s" }} unit="s" />
        </Panel>
      </Grid>
    </Page>
  );
};
