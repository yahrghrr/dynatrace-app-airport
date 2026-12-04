import React from "react";
import { useApp } from "../state";
import { AIRLINES, CHECKIN_ROWS, journey, passengerTrace, rowHeat, sample, traffic, type Stage } from "../sim";
import { C, HEALTH, AreaChart, Badge, Dot, Grid, HealthBadge, Kpi, Legend, Meter, Page, Panel, SimTag, fmt, heatColor, myt, useWidth } from "../components/ui";
import { AskAi } from "../components/widgets";
import { PpsChain, PpsTable } from "../components/PassengerProcessing";
import { DtLink, dt } from "../links";

const STAGE_COLORS = [C.cyan, C.blue, C.violet, C.magenta, C.orange, C.green];

/** animated kerb-to-gate pipeline */
const FlowStrip = ({ stages }: { stages: Stage[] }) => {
  const [ref, w] = useWidth<HTMLDivElement>();
  const h = 210;
  const n = stages.length;
  const gap = w / n;
  const cx = (i: number) => gap * i + gap / 2;
  const cy = 78;
  return (
    <div ref={ref} style={{ width: "100%" }}>
      <svg width={w} height={h} style={{ display: "block" }}>
        <defs>
          <filter id="glow">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <linearGradient id="pipe" x1="0" x2="1">
            {stages.map((s, i) => (
              <stop key={s.id} offset={i / (n - 1)} stopColor={HEALTH[s.health]} />
            ))}
          </linearGradient>
        </defs>
        <line x1={cx(0)} x2={cx(n - 1)} y1={cy} y2={cy} stroke="url(#pipe)" strokeWidth={10} strokeLinecap="round" opacity={0.18} />
        <line x1={cx(0)} x2={cx(n - 1)} y1={cy} y2={cy} stroke="url(#pipe)" strokeWidth={2} strokeLinecap="round" />
        {/* passenger particles: speed slows where the next stage is congested */}
        {stages.slice(0, -1).map((s, i) => {
          const next = stages[i + 1];
          const dur = Math.max(1.2, Math.min(8, next.waitMin / 2));
          const count = Math.max(2, Math.min(9, Math.round(s.perHour / 500)));
          return Array.from({ length: count }, (_, k) => (
            <circle key={`${s.id}${k}`} r={3} cx={cx(i) + 26} cy={cy} fill="#fff" filter="url(#glow)" opacity={0.9}>
              <animate attributeName="cx" from={cx(i) + 26} to={cx(i + 1) - 26} dur={`${dur}s`} begin={`-${(k * dur) / count}s`} repeatCount="indefinite" />
              <animate attributeName="cy" values={`${cy};${cy - 4 + (k % 3) * 4};${cy}`} dur={`${dur}s`} begin={`-${(k * dur) / count}s`} repeatCount="indefinite" />
            </circle>
          ));
        })}
        {stages.map((s, i) => {
          const col = HEALTH[s.health];
          const ring = Math.min(1, s.waitMin / s.slaMin);
          const r = 24;
          const circ = 2 * Math.PI * (r + 6);
          return (
            <g key={s.id}>
              {s.health !== "ok" && (
                <circle cx={cx(i)} cy={cy} r={r + 10} fill="none" stroke={col} opacity={0.5}>
                  <animate attributeName="r" from={r + 6} to={r + 22} dur="1.6s" repeatCount="indefinite" />
                  <animate attributeName="opacity" from="0.6" to="0" dur="1.6s" repeatCount="indefinite" />
                </circle>
              )}
              <circle cx={cx(i)} cy={cy} r={r + 6} fill="none" stroke="rgba(148,163,184,.18)" strokeWidth={4} />
              <circle
                cx={cx(i)}
                cy={cy}
                r={r + 6}
                fill="none"
                stroke={col}
                strokeWidth={4}
                strokeDasharray={`${circ * ring} ${circ}`}
                transform={`rotate(-90 ${cx(i)} ${cy})`}
                strokeLinecap="round"
                style={{ filter: `drop-shadow(0 0 6px ${col})`, transition: "stroke-dasharray .8s" }}
              />
              <circle cx={cx(i)} cy={cy} r={r} fill="#0b1230" stroke={STAGE_COLORS[i]} strokeWidth={1.5} />
              <text x={cx(i)} y={cy + 5} textAnchor="middle" fill="#fff" fontWeight={800} fontSize={15}>
                {fmt(s.waitMin, 0)}
                <tspan fontSize={9} fill={C.sub}>
                  m
                </tspan>
              </text>
              <text x={cx(i)} y={22} textAnchor="middle" fill={STAGE_COLORS[i]} fontWeight={800} fontSize={12.5} letterSpacing=".04em">
                {s.name.toUpperCase()}
              </text>
              <text x={cx(i)} y={cy + 48} textAnchor="middle" fill={C.sub} fontSize={10.5}>
                {s.where}
              </text>
              <text x={cx(i)} y={cy + 68} textAnchor="middle" fill="#fff" fontSize={12} fontWeight={700}>
                {s.queue} queued · {fmt(s.perHour)}/h
              </text>
              <text x={cx(i)} y={cy + 86} textAnchor="middle" fill={s.successPct < 98.5 ? C.red : C.green} fontSize={11} fontWeight={700}>
                {fmt(s.successPct, 1)} % success · {fmt(s.latencyMs)} ms
              </text>
              <text x={cx(i)} y={cy + 104} textAnchor="middle" fill={C.dim} fontSize={10}>
                SLA {s.slaMin} min
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const Journey = () => {
  const { now, scenarios } = useApp();
  const st = journey(now, scenarios);
  const byId = Object.fromEntries(st.map((s) => [s.id, s]));
  const heat = rowHeat(now, scenarios);
  const trace = passengerTrace(now, scenarios);
  const traceEnd = Math.max(...trace.map((s) => s.start + s.dur));
  const e2e = st.reduce((a, s) => a + s.waitMin, 0);
  const waitSeries = st.slice(0, 4).map((s, i) => ({
    name: s.name,
    color: STAGE_COLORS[i],
    points: sample((t) => journey(t, scenarios)[i].waitMin, now, 60, 2),
  }));
  const thrSeries = [
    { name: "Check-in /h", color: C.cyan, points: sample((t) => journey(t, scenarios)[0].perHour, now, 60, 2) },
    { name: "Bag drop /h", color: C.blue, points: sample((t) => journey(t, scenarios)[1].perHour, now, 60, 2) },
    { name: "Immigration /h", color: C.magenta, points: sample((t) => journey(t, scenarios)[3].perHour, now, 60, 2) },
  ];
  const kioskShare = 62 + 6 * traffic(now);
  const hours = Array.from({ length: 12 }, (_, i) => myt(now - (11 - i) * 3600000).slice(0, 2));

  return (
    <Page
      kicker="IT use case · passenger processing"
      title="Passenger Journey: Check-in → Bag Drop → Immigration"
      subtitle="Every passenger touchpoint on MTB Level 5 is backed by IT services (DCS, CUPPS, kiosks, BRS, MyIMMs autogates). Dynatrace traces each transaction end to end and ties queue times to the service that caused them."
      actions={
        <>
          <SimTag />
          <DtLink onClick={dt.openServices}>Services app</DtLink>
          <AskAi label="Explain queues" />
        </>
      }
    >
      <Panel title="Kerb-to-gate flow · live" subtitle="Ring = wait time vs SLA · particles = passengers in motion (slow particles = congestion ahead)" glow right={<Badge color={e2e > 45 ? C.red : C.green}>Kerb → gate {fmt(e2e, 0)} min</Badge>}>
        <FlowStrip stages={st} />
      </Panel>

      <Grid min={180} gap={12}>
        <Kpi label="Check-in wait" value={fmt(byId.checkin.waitMin, 1)} unit="min" health={byId.checkin.health} sub={`SLA ${byId.checkin.slaMin} min · ${byId.checkin.queue} queued`} color={C.cyan} />
        <Kpi label="DCS / CUPPS latency" value={fmt(byId.checkin.latencyMs)} unit="ms" health={byId.checkin.health} sub="p95 PNR retrieve" color={C.blue} />
        <Kpi label="Bag drop success" value={fmt(byId.bagdrop.successPct, 1)} unit="%" health={byId.bagdrop.health} sub={`${fmt(byId.bagdrop.perHour)} bags/h inducted`} color={C.violet} />
        <Kpi label="Autogate success" value={fmt(byId.immigration.successPct, 1)} unit="%" health={byId.immigration.health} sub={`${fmt(byId.immigration.waitMin, 1)} min immigration wait`} color={C.magenta} />
        <Kpi label="Self-service share" value={fmt(kioskShare, 0)} unit="%" sub="kiosk + SBD vs counter" color={C.green} />
      </Grid>

      <Grid cols="minmax(0,1fr) minmax(0,1fr)" gap={16}>
        <Panel title="Wait time by stage" subtitle="last 2 h · minutes" right={<Legend items={waitSeries} />}>
          <AreaChart series={waitSeries} threshold={{ v: 15, label: "Check-in SLA 15 min" }} unit="m" height={220} />
        </Panel>
        <Panel title="Throughput" subtitle="passengers / bags per hour" right={<Legend items={thrSeries} />}>
          <AreaChart series={thrSeries} height={220} />
        </Panel>
      </Grid>

      <Grid cols="minmax(0,1.15fr) minmax(0,1fr)" gap={16}>
        <Panel title="Check-in hall heatmap · rows A–M" subtitle="average wait (min) per counter row, last 12 h (MYT)">
          <div style={{ display: "grid", gridTemplateColumns: `28px repeat(12, 1fr)`, gap: 3, fontSize: 10 }}>
            <div />
            {hours.map((hh, i) => (
              <div key={i} style={{ textAlign: "center", color: C.dim }}>
                {hh}
              </div>
            ))}
            {CHECKIN_ROWS.map((row, ri) => (
              <React.Fragment key={row}>
                <div style={{ color: C.sub, fontWeight: 800, display: "grid", placeItems: "center" }}>{row}</div>
                {heat[ri].map((v, hi) => (
                  <div
                    key={hi}
                    title={`Row ${row} · ${hours[hi]}:00 · ${fmt(v, 1)} min`}
                    style={{
                      height: 20,
                      borderRadius: 4,
                      background: heatColor(v / 30),
                      opacity: 0.35 + Math.min(0.65, v / 30),
                      boxShadow: v > 22 ? `0 0 10px ${heatColor(1)}` : undefined,
                    }}
                  />
                ))}
              </React.Fragment>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: C.dim, marginTop: 8 }}>
            <span>0 min</span>
            <div style={{ flex: 1, margin: "4px 10px", height: 6, borderRadius: 6, background: `linear-gradient(90deg, ${heatColor(0)}, ${heatColor(0.35)}, ${heatColor(0.7)}, ${heatColor(1)})` }} />
            <span>30+ min</span>
          </div>
        </Panel>
        <Panel title="Trace a passenger · PurePath" subtitle="One kiosk check-in, distributed trace across CUPPS, DCS, APIS, BRS and MyIMMs" right={<DtLink onClick={dt.openServices}>Distributed traces</DtLink>}>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {trace.map((s) => (
              <div key={s.name} style={{ display: "grid", gridTemplateColumns: "190px 1fr 62px", gap: 8, alignItems: "center", fontSize: 11.5 }}>
                <div style={{ paddingLeft: s.depth * 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: s.hot ? C.red : C.text }} title={s.name}>
                  {s.depth ? "└ " : ""}
                  {s.name}
                </div>
                <div style={{ position: "relative", height: 14, background: "rgba(148,163,184,.08)", borderRadius: 4 }}>
                  <div
                    style={{
                      position: "absolute",
                      left: `${(100 * s.start) / traceEnd}%`,
                      width: `${Math.max(1, (100 * s.dur) / traceEnd)}%`,
                      top: 0,
                      bottom: 0,
                      borderRadius: 4,
                      background: s.hot ? `linear-gradient(90deg, ${C.red}, ${C.orange})` : `linear-gradient(90deg, ${C.cyan}, ${C.violet})`,
                      boxShadow: s.hot ? `0 0 10px ${C.red}` : undefined,
                    }}
                  />
                </div>
                <div className="klia-num" style={{ textAlign: "right", color: s.hot ? C.red : C.sub, fontWeight: 700 }}>
                  {fmt(s.dur)} ms
                </div>
              </div>
            ))}
            <div style={{ fontSize: 11.5, color: C.sub, marginTop: 6 }}>
              Total <strong style={{ color: "#fff" }}>{fmt(traceEnd)} ms</strong>
              {trace.some((s) => s.hot) ? (
                <span style={{ color: C.red }}> · Davis hotspot: {trace.filter((s) => s.hot).map((s) => s.svc).join(", ")}</span>
              ) : (
                <span style={{ color: C.green }}> · no hotspots</span>
              )}
            </div>
          </div>
        </Panel>
      </Grid>

      <Panel
        title="Passenger processing services"
        subtitle="Amadeus (check-in: Altéa DCS, kiosk, web/mobile) and SITA (bag drop, BagMessage, BagManager, WorldTracer), plus common-use and boarding"
        glow
      >
        <PpsChain />
        <PpsTable />
      </Panel>

      <Grid cols="minmax(0,1.4fr) minmax(0,1fr)" gap={16}>
        <Panel title="Touchpoint health" subtitle="journey stage and the systems behind it">
          <table className="klia-table">
            <thead>
              <tr>
                <th>Stage</th>
                <th>Systems</th>
                <th>Latency</th>
                <th>Success</th>
                <th>Health</th>
              </tr>
            </thead>
            <tbody>
              {st.map((s) => (
                <tr key={s.id} className={s.health === "crit" ? "hot" : undefined}>
                  <td style={{ fontWeight: 700 }}>{s.name}</td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {s.systems.map((x) => (
                        <Badge key={x} color={C.blue}>
                          {x}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="klia-num">{fmt(s.latencyMs)} ms</td>
                  <td className="klia-num">{fmt(s.successPct, 1)} %</td>
                  <td>
                    <HealthBadge health={s.health} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
        <Panel title="Departing passengers by airline" subtitle="share of passengers processed in the last hour">
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {AIRLINES.map((a, i) => (
              <div key={a.code}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 3 }}>
                  <span>
                    <strong style={{ color: STAGE_COLORS[i % STAGE_COLORS.length] }}>{a.code}</strong> <span style={{ color: C.sub }}>{a.name}</span>
                  </span>
                  <span className="klia-num">{fmt(a.share * byId.checkin.perHour)}</span>
                </div>
                <Meter value={a.share * 100} max={50} color={STAGE_COLORS[i % STAGE_COLORS.length]} />
              </div>
            ))}
          </div>
          <div style={{ marginTop: 12, display: "flex", gap: 6, alignItems: "center", fontSize: 11, color: C.sub }}>
            <Dot health="ok" size={7} pulse={false} /> Malaysia Airlines hub operations on rows A–M and Golden Lounge
          </div>
        </Panel>
      </Grid>
    </Page>
  );
};
