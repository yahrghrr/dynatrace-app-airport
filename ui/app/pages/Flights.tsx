import React from "react";
import { useApp } from "../state";
import { flights, impact, sample } from "../sim";
import { C, AreaChart, Badge, Grid, Kpi, Legend, Page, Panel, SimTag, fmt, myt } from "../components/ui";
import { AskAi } from "../components/widgets";

const MILESTONES = ["EOBT", "TOBT", "TSAT", "Boarding", "AOBT", "Take-off"];

export const Flights = () => {
  const { now, scenarios } = useApp();
  const fl = flights(now, scenarios);
  const imp = impact(now, scenarios);
  const costSeries = [{ name: "Cost at risk (RM k)", color: C.magenta, points: sample((t) => impact(t, scenarios).costMyr / 1000, now, 40, 3) }];
  const otpSeries = [{ name: "On-time performance %", color: C.green, points: sample((t) => impact(t, scenarios).otp, now, 40, 3) }];
  const causes = Object.entries(
    fl.filter((f) => f.cause).reduce<Record<string, number>>((a, f) => ({ ...a, [f.cause]: (a[f.cause] ?? 0) + f.pax }), {}),
  ).sort((a, b) => b[1] - a[1]);
  const next = fl[2];

  return (
    <Page
      kicker="Business observability · A-CDM"
      title="Flights & Business Impact"
      subtitle="Connects IT and OT health to what the airport and airlines care about: departures, on-time performance, passengers and ringgit. Each delayed flight is attributed to the system that caused it."
      actions={
        <>
          <SimTag />
          <AskAi label="Quantify impact" />
        </>
      }
    >
      <Grid min={180} gap={12}>
        <Kpi label="On-time performance" value={fmt(imp.otp)} unit="%" color={C.green} health={imp.otp < 70 ? "crit" : imp.otp < 85 ? "warn" : "ok"} spark={otpSeries[0].points.map((p) => p.v)} />
        <Kpi label="Flights at IT/OT risk" value={`${imp.atRisk}/${imp.flights}`} color={C.amber} health={imp.atRisk > 3 ? "crit" : imp.atRisk ? "warn" : "ok"} />
        <Kpi label="Passengers affected" value={fmt(imp.paxAffected)} color={C.violet} />
        <Kpi label="Delay minutes" value={fmt(imp.delayMin)} color={C.orange} sub="next 14 departures" />
        <Kpi label="Cost at risk" value={`RM ${fmt(imp.costMyr / 1000, 1)}k`} color={C.magenta} health={imp.costMyr > 50000 ? "crit" : imp.costMyr > 15000 ? "warn" : "ok"} sub="delay cost + mis-connected bags" spark={costSeries[0].points.map((p) => p.v)} />
      </Grid>

      <Panel title="Departures · KLIA Terminal 1" subtitle="flight information board with IT/OT risk attribution" glow>
        <div style={{ background: "linear-gradient(180deg, #05070f, #0a0f1f)", borderRadius: 12, padding: "14px 16px", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}>
          <div style={{ display: "grid", gridTemplateColumns: "70px 110px 1fr 70px 80px 120px 1.1fr", gap: 10, fontSize: 10.5, color: C.amber, letterSpacing: ".15em", fontWeight: 800, padding: "0 6px 8px", borderBottom: `1px solid ${C.amber}44` }}>
            <span>TIME</span>
            <span>FLIGHT</span>
            <span>DESTINATION</span>
            <span>GATE</span>
            <span>PAX</span>
            <span>STATUS</span>
            <span>IT / OT RISK</span>
          </div>
          {fl.map((f, i) => {
            const delayed = f.status === "Delayed";
            const col = delayed ? C.red : f.status === "Boarding" ? C.green : f.status === "Gate open" ? C.cyan : "#fde68a";
            return (
              <div
                key={f.flight + i}
                style={{
                  display: "grid",
                  gridTemplateColumns: "70px 110px 1fr 70px 80px 120px 1.1fr",
                  gap: 10,
                  alignItems: "center",
                  padding: "8px 6px",
                  borderBottom: "1px solid rgba(251,191,36,.08)",
                  fontSize: 14,
                  color: "#fde68a",
                  background: delayed ? "rgba(251,113,133,.06)" : undefined,
                }}
              >
                <span className="klia-num">{myt(f.std)}</span>
                <span style={{ fontWeight: 800 }}>{f.flight}</span>
                <span style={{ color: "#fef3c7" }}>{f.dest.toUpperCase()}</span>
                <span style={{ fontWeight: 800 }}>{f.gate}</span>
                <span className="klia-num" style={{ color: C.sub }}>
                  {f.pax}
                </span>
                <span style={{ color: col, fontWeight: 800 }} className={delayed ? "klia-blink" : undefined}>
                  {delayed ? `DELAYED +${f.delay}m` : f.status.toUpperCase()}
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 8, fontFamily: "inherit" }}>
                  <span style={{ width: 70, height: 6, borderRadius: 6, background: "rgba(148,163,184,.15)", overflow: "hidden" }}>
                    <span style={{ display: "block", width: `${f.itRisk * 100}%`, height: "100%", background: f.itRisk > 0.3 ? C.red : C.green, boxShadow: `0 0 8px ${f.itRisk > 0.3 ? C.red : C.green}` }} />
                  </span>
                  <span style={{ fontSize: 11, color: f.cause ? C.red : C.dim }}>{f.cause || "—"}</span>
                </span>
              </div>
            );
          })}
        </div>
      </Panel>

      <Grid cols="minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)" gap={16}>
        <Panel title="Cost at risk" subtitle="RM thousands, last 2 h" right={<Legend items={costSeries} />}>
          <AreaChart series={costSeries} height={180} />
        </Panel>
        <Panel title="Passengers affected by cause" subtitle="which system is hurting the operation">
          {causes.length === 0 ? (
            <div style={{ padding: 30, textAlign: "center", color: C.green, fontWeight: 700 }}>✔ No departures at risk from IT/OT</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {causes.map(([c, pax]) => (
                <div key={c}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                    <span>{c}</span>
                    <strong className="klia-num">{fmt(pax)} pax</strong>
                  </div>
                  <div style={{ height: 8, borderRadius: 8, background: "rgba(148,163,184,.12)", marginTop: 4 }}>
                    <div style={{ width: `${(100 * pax) / causes[0][1]}%`, height: "100%", borderRadius: 8, background: `linear-gradient(90deg, ${C.amber}, ${C.red})`, boxShadow: `0 0 10px ${C.red}` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
        <Panel title={`A-CDM milestones · ${next.flight}`} subtitle={`${next.dest} · gate ${next.gate} · ${next.pax} pax`} right={<Badge color={next.delay > 15 ? C.red : C.green}>{next.delay > 15 ? `+${next.delay} min` : "ON TIME"}</Badge>}>
          <div style={{ position: "relative", paddingLeft: 18 }}>
            <div style={{ position: "absolute", left: 6, top: 4, bottom: 4, width: 2, background: `linear-gradient(${C.cyan}, ${C.violet})` }} />
            {MILESTONES.map((m, i) => {
              const t = next.std - (5 - i) * 9 * 60000 + (i >= 2 ? next.delay * 60000 : 0);
              const done = t < now;
              return (
                <div key={m} style={{ position: "relative", padding: "6px 0", display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                  <span
                    style={{
                      position: "absolute",
                      left: -17,
                      top: 10,
                      width: 10,
                      height: 10,
                      borderRadius: 10,
                      background: done ? C.cyan : "#0b1230",
                      border: `2px solid ${C.cyan}`,
                      boxShadow: done ? `0 0 8px ${C.cyan}` : undefined,
                    }}
                  />
                  <span style={{ fontWeight: 700 }}>{m}</span>
                  <span className="klia-num" style={{ color: i >= 2 && next.delay > 15 ? C.red : C.sub }}>
                    {myt(t)}
                  </span>
                </div>
              );
            })}
          </div>
        </Panel>
      </Grid>
    </Page>
  );
};
