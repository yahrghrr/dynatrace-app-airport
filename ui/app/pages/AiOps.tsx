import React, { useMemo } from "react";
import { useApp } from "../state";
import { intensity, systems, type AirportSystem, type ScenarioId } from "../sim";
import { Q_HOSTS, Q_PROBLEM_TIMELINE, Q_SERVICES, num, str, useQuery, useTenantProblems } from "../data";
import { C, HEALTH, AreaChart, Badge, Empty, Grid, Kpi, Legend, LiveTag, Page, Panel, SimTag, Spark, fmt } from "../components/ui";
import { AskAi, ProblemsHeader, TenantProblems } from "../components/widgets";
import { DtLink, dt } from "../links";

const DOMAIN_COLOR: Record<AirportSystem["domain"], string> = {
  Passenger: C.cyan,
  Airside: C.blue,
  Baggage: C.orange,
  Security: C.magenta,
  Infrastructure: C.violet,
  Commercial: C.green,
};

const Hex = ({ s }: { s: AirportSystem }) => {
  const col = HEALTH[s.health];
  return (
    <div title={`${s.name}\nAvailability ${fmt(s.availability, 3)} %\nResponse ${fmt(s.rtMs)} ms\nErrors ${fmt(s.errPct, 2)} %`} style={{ position: "relative", width: 128, height: 112, margin: "0 -4px", filter: `drop-shadow(0 0 ${s.health === "ok" ? 4 : 12}px ${col})` }}>
      <div
        className={s.health === "crit" ? "klia-blink" : undefined}
        style={{
          position: "absolute",
          inset: 0,
          clipPath: "polygon(25% 3%, 75% 3%, 100% 50%, 75% 97%, 25% 97%, 0 50%)",
          background: `linear-gradient(160deg, ${col}55, rgba(11,18,48,.95) 70%)`,
        }}
      />
      <div style={{ position: "absolute", inset: 3, clipPath: "polygon(25% 3%, 75% 3%, 100% 50%, 75% 97%, 25% 97%, 0 50%)", background: "rgba(8,12,32,.92)" }} />
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", textAlign: "center", padding: "0 22px" }}>
        <div style={{ fontSize: 9, fontWeight: 800, letterSpacing: ".1em", color: DOMAIN_COLOR[s.domain] }}>TIER {s.tier}</div>
        <div style={{ fontSize: 10.5, fontWeight: 700, lineHeight: 1.15, marginTop: 2 }}>{s.name}</div>
        <div className="klia-num" style={{ fontSize: 13, fontWeight: 800, color: col, marginTop: 3 }}>
          {fmt(s.availability, 2)}%
        </div>
        <div className="klia-num" style={{ fontSize: 9.5, color: C.sub }}>
          {fmt(s.rtMs)} ms
        </div>
      </div>
    </div>
  );
};

const CHAINS: Record<ScenarioId, { root: string; chain: string[]; events: number }> = {
  "bhs-sorter-jam": { root: "Motor M14 bearing wear (PLC-SRT-02)", chain: ["VFD-14 thermal trip", "Sorter S2 loop stop", "SBD induction blocked", "BRS late-bag messages", "EK/QR transfer bags at risk"], events: 214 },
  "dcs-latency": { root: "cupps-gateway connection pool exhaustion", chain: ["DCS PNR lookup slow", "Kiosk check-in timeouts", "Counter queues rows C–H", "Bag drop arrivals bunch", "Flights close late"], events: 386 },
  "sita-bagdrop": { root: "TLS session resets on SITA BSM gateway sita-bsm-gw-2", chain: ["SITA Bag Drop /bagtag 503s", "Bags rejected at drop", "Counter queues grow", "Late BSMs to SITA BagManager", "Bags miss loading list"], events: 268 },
  "gas-feed": { root: "AODB → GAS consumer lag (gas-ingest-3 rebalance loop)", chain: ["Stale stand plan", "Stand conflicts", "Aircraft hold on taxiway", "Gate changes on GIDS", "Late boarding at C/H gates"], events: 233 },
  "autogate-outage": { root: "TLS certificate chain error on verify-api-2", chain: ["Biometric verify 503s", "Autogates fall back to manual", "Immigration queue > SLA", "Boarding at C-gates delayed"], events: 157 },
  "network-core": { root: "Degrading SFP on core-sw-02 Te1/0/49", chain: ["CRC errors, 6 % packet loss", "FIDS / GIDS refresh lag", "Gate readers time out", "Wi-Fi at C-gates degraded", "Aerotrain SCADA polling delays"], events: 402 },
  "cyber-attack": { root: "JNDI injection against log4j-core 2.14.1", chain: ["egate-registration under attack", "RAP blocks payloads", "WAF + NGFW load up", "SOC incident: NCII reportable"], events: 1930 },
};

export const AiOps = () => {
  const { now, scenarios } = useApp();
  const sys = systems(now, scenarios);
  const { problems, active } = useTenantProblems();
  const svc = useQuery(Q_SERVICES);
  const hosts = useQuery(Q_HOSTS);
  const tl = useQuery(Q_PROBLEM_TIMELINE);

  const timeline = useMemo(() => {
    const palette = [C.red, C.amber, C.violet, C.blue, C.cyan, C.green];
    return tl.records.map((r, i) => {
      const tf = r.timeframe as { start?: string } | undefined;
      const start = tf?.start ? Date.parse(tf.start) : Date.now() - 24 * 3600000;
      const arr = Array.isArray(r.problems) ? (r.problems as unknown[]) : [];
      return {
        name: str(r["event.category"]).replace(/_/g, " ").toLowerCase(),
        color: palette[i % palette.length],
        points: arr.map((v, k) => ({ t: start + k * 3600000, v: v === null ? 0 : num(v) })),
      };
    });
  }, [tl.records]);

  const activeScen = (Object.keys(scenarios) as ScenarioId[]).sort((a, b) => intensity(scenarios, b, now) - intensity(scenarios, a, now));
  const avail = sys.reduce((a, s) => a + s.availability, 0) / sys.length;
  const tier1 = sys.filter((s) => s.tier === 1);
  const rawEvents = 1200 + activeScen.reduce((a, s) => a + CHAINS[s].events, 0);

  return (
    <Page
      kicker="AIOps · systems availability & service performance"
      title="Airport Systems Observability"
      subtitle="Sixteen airport systems monitored as one estate. Davis AI turns thousands of events into a handful of problems with a root cause, and every real problem, service and host below links straight into Dynatrace."
      actions={
        <>
          <LiveTag />
          <SimTag />
          <AskAi />
        </>
      }
    >
      <Grid min={170} gap={12}>
        <Kpi label="Estate availability" value={fmt(avail, 3)} unit="%" color={C.green} health={avail < 99.5 ? "crit" : avail < 99.9 ? "warn" : "ok"} />
        <Kpi label="Tier-1 systems healthy" value={`${tier1.filter((s) => s.health === "ok").length}/${tier1.length}`} color={C.cyan} health={tier1.some((s) => s.health === "crit") ? "crit" : tier1.some((s) => s.health === "warn") ? "warn" : "ok"} />
        <Kpi label="Open problems (tenant)" value={active.length} color={C.red} sub={`${problems.length} in last 7 days`} onClick={dt.openProblems} health={active.length ? "warn" : "ok"} />
        <Kpi label="Events → problems" value={`${fmt(rawEvents)} → ${activeScen.length + active.length}`} color={C.violet} sub={`Davis noise reduction ${fmt(100 - (100 * (activeScen.length + active.length + 1)) / rawEvents, 1)} %`} />
        <Kpi label="MTTR (Davis-assisted)" value="11" unit="min" color={C.blue} sub="vs 74 min before (manual triage)" />
      </Grid>

      <Panel title="Airport systems honeycomb" subtitle="Hover for detail · colour = health · tier 1 = safety / operations critical" right={<SimTag />} glow>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 0", padding: "6px 0" }}>
          {sys.map((s) => (
            <Hex key={s.id} s={s} />
          ))}
        </div>
        <div style={{ marginTop: 10, display: "flex", justifyContent: "center" }}>
          <Legend items={Object.entries(DOMAIN_COLOR).map(([name, color]) => ({ name, color }))} />
        </div>
      </Panel>

      <Grid cols="minmax(0,1fr) minmax(0,1fr)" gap={16}>
        <Panel title="Davis root-cause analysis" subtitle="causal chain for active incidents (inject one on the Control Tower page)" right={<Badge color={C.violet}>Davis AI</Badge>}>
          {activeScen.length === 0 ? (
            <Empty>No injected incident. Davis is watching {fmt(rawEvents)} events per hour and found nothing to correlate.</Empty>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {activeScen.map((id) => {
                const ch = CHAINS[id];
                return (
                  <div key={id}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <Badge color={C.red} solid>
                        ROOT CAUSE
                      </Badge>
                      <strong style={{ fontSize: 13 }}>{ch.root}</strong>
                      <span style={{ fontSize: 11, color: C.sub }}>({fmt(ch.events)} events correlated)</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 4, marginTop: 8 }}>
                      {ch.chain.map((c, i) => (
                        <React.Fragment key={c}>
                          <span style={{ fontSize: 11.5, padding: "4px 9px", borderRadius: 8, background: `${i === 0 ? C.red : C.amber}1c`, border: `1px solid ${i === 0 ? C.red : C.amber}66` }}>{c}</span>
                          {i < ch.chain.length - 1 && <span style={{ color: C.amber }}>➜</span>}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
        <Panel title="Problems over 24 h · this tenant" subtitle="Davis problems per hour by category" right={<Legend items={timeline} />}>
          {tl.isLoading ? <Empty>Loading…</Empty> : timeline.length ? <AreaChart series={timeline} height={200} stacked /> : <Empty>No problems in 24 h</Empty>}
        </Panel>
      </Grid>

      <Grid cols="minmax(0,1fr) minmax(0,1fr)" gap={16}>
        <Panel title="Davis problems" right={<ProblemsHeader />}>
          <TenantProblems limit={10} />
        </Panel>
        <Panel title="Service performance · this tenant" subtitle="top services by traffic, last 2 h" right={<><LiveTag /><DtLink onClick={dt.openServices}>Services</DtLink></>}>
          {svc.isLoading ? (
            <Empty>Loading services…</Empty>
          ) : !svc.records.length ? (
            <Empty>No service data</Empty>
          ) : (
            <table className="klia-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Response time</th>
                  <th>Requests</th>
                  <th>Fail %</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {svc.records.map((r) => {
                  const id = str(r["dt.entity.service"]);
                  const fail = num(r.failPct);
                  const rt = Array.isArray(r.rt) ? (r.rt as unknown[]).map((v) => (v === null ? NaN : num(v) / 1000)) : [];
                  return (
                    <tr key={id} className={fail > 5 ? "hot" : undefined}>
                      <td style={{ maxWidth: 220, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: 600 }} title={str(r.name)}>
                        {str(r.name)}
                      </td>
                      <td style={{ width: 130 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <div style={{ width: 60 }}>
                            <Spark values={rt} color={C.cyan} height={20} fill={false} />
                          </div>
                          <span className="klia-num">{fmt(num(r.rtMs), 1)} ms</span>
                        </div>
                      </td>
                      <td className="klia-num">{fmt(num(r.requests))}</td>
                      <td className="klia-num" style={{ color: fail > 5 ? C.red : fail > 1 ? C.amber : C.green }}>
                        {fmt(fail, 2)}
                      </td>
                      <td>
                        <DtLink onClick={() => dt.service(id)}>Open</DtLink>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>
      </Grid>

      <Panel title="Infrastructure · this tenant" subtitle="hosts by CPU, last 2 h" right={<><LiveTag /><DtLink onClick={dt.openInfra}>Infrastructure & Operations</DtLink></>}>
        {hosts.isLoading ? (
          <Empty>Loading hosts…</Empty>
        ) : (
          <Grid min={250} gap={12}>
            {hosts.records.map((r) => {
              const id = str(r["dt.entity.host"]);
              const cpu = num(r.cpuNow);
              const mem = num(r.memNow);
              const col = cpu > 85 ? C.red : cpu > 65 ? C.amber : C.green;
              const series = Array.isArray(r.cpu) ? (r.cpu as unknown[]).map((v) => (v === null ? NaN : num(v))) : [];
              return (
                <div key={id} className="klia-row klia-click" onClick={() => dt.host(id)} style={{ flexDirection: "column", alignItems: "stretch", border: "1px solid rgba(99,102,241,.2)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={str(r.name)}>
                      {str(r.name)}
                    </span>
                    <DtLink onClick={() => dt.host(id)}>Host</DtLink>
                  </div>
                  <Spark values={series} color={col} height={34} />
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: C.sub }}>
                    <span>
                      CPU <strong style={{ color: col }}>{fmt(cpu, 1)} %</strong>
                    </span>
                    <span>
                      Mem <strong style={{ color: "#fff" }}>{fmt(mem, 1)} %</strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </Grid>
        )}
      </Panel>
    </Page>
  );
};
