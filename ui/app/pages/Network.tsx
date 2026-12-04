import React from "react";
import { useApp } from "../state";
import { NET_NODES, network, sample, type NetLink } from "../sim";
import { Q_HOST_NET, num, str, useQuery } from "../data";
import { C, HEALTH, AreaChart, Badge, Dot, Empty, Grid, HealthBadge, Kpi, Legend, LiveTag, Meter, Page, Panel, SimTag, Spark, fmt, useWidth } from "../components/ui";
import { AskAi } from "../components/widgets";
import { DtLink, dt } from "../links";

const KIND_COLOR: Record<string, string> = { cloud: C.blue, fw: C.magenta, core: C.cyan, dist: C.violet, ot: C.orange };

const Topology = ({ links }: { links: NetLink[] }) => {
  const [ref, w] = useWidth<HTMLDivElement>();
  const vw = 760;
  const vh = 380;
  const s = w / vw;
  const by = Object.fromEntries(NET_NODES.map((n) => [n.id, n]));
  return (
    <div ref={ref} style={{ width: "100%" }}>
      <svg width={w} height={vh * s} viewBox={`0 0 ${vw} ${vh}`} style={{ display: "block" }}>
        {links.map((l) => {
          const a = by[l.from];
          const b = by[l.to];
          const col = HEALTH[l.health];
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          return (
            <g key={l.from + l.to}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} strokeOpacity={0.15} strokeWidth={4 + l.util / 8} />
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={col}
                strokeWidth={2}
                className={`klia-flow ${l.util > 70 ? "fast" : l.util < 25 ? "slow" : ""}`}
                style={{ filter: `drop-shadow(0 0 4px ${col})` }}
              />
              <g transform={`translate(${mx},${my})`}>
                <rect x={-44} y={-17} width={88} height={30} rx={7} fill="rgba(2,6,23,.88)" stroke={`${col}88`} />
                <text y={-4} textAnchor="middle" fontSize={9.5} fill={C.sub}>
                  {l.label}
                </text>
                <text y={8} textAnchor="middle" fontSize={10} fontWeight={800} fill={col}>
                  {fmt(l.util)}% · {fmt(l.lossPct, 2)}% loss
                </text>
              </g>
            </g>
          );
        })}
        {NET_NODES.map((n) => {
          const col = KIND_COLOR[n.kind];
          const bad = links.some((l) => (l.from === n.id || l.to === n.id) && l.health === "crit");
          return (
            <g key={n.id} transform={`translate(${n.x},${n.y})`}>
              {bad && (
                <circle r={26} fill="none" stroke={C.red}>
                  <animate attributeName="r" from="20" to="38" dur="1.4s" repeatCount="indefinite" />
                  <animate attributeName="opacity" from="0.8" to="0" dur="1.4s" repeatCount="indefinite" />
                </circle>
              )}
              {n.kind === "cloud" ? (
                <ellipse rx={34} ry={20} fill="rgba(11,18,48,.95)" stroke={col} strokeWidth={1.5} style={{ filter: `drop-shadow(0 0 8px ${col})` }} />
              ) : n.kind === "fw" ? (
                <rect x={-24} y={-20} width={48} height={40} rx={6} fill="rgba(11,18,48,.95)" stroke={col} strokeWidth={1.5} style={{ filter: `drop-shadow(0 0 8px ${col})` }} />
              ) : (
                <circle r={20} fill="rgba(11,18,48,.95)" stroke={bad ? C.red : col} strokeWidth={1.8} style={{ filter: `drop-shadow(0 0 8px ${bad ? C.red : col})` }} />
              )}
              <text y={4} textAnchor="middle" fontSize={10} fontWeight={800} fill={col}>
                {n.kind === "fw" ? "FW" : n.kind === "cloud" ? "WAN" : n.kind === "core" ? "CORE" : n.kind === "ot" ? "OT" : "DIST"}
              </text>
              <text y={n.kind === "cloud" ? 34 : 36} textAnchor="middle" fontSize={10.5} fill="#fff" fontWeight={600}>
                {n.name}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const Network = () => {
  const { now, scenarios } = useApp();
  const nw = network(now, scenarios);
  const host = useQuery(Q_HOST_NET);
  const sat = nw.links.find((l) => l.to === "sat");
  const worstLoss = Math.max(...nw.links.map((l) => l.lossPct));
  const clients = nw.wifi.reduce((a, z) => a + z.clients, 0);
  const apUp = nw.wifi.reduce((a, z) => a + z.apUp, 0) / nw.wifi.length;
  const maxFlow = Math.max(...nw.flows.map((f) => f.mbps));
  const linkIdx = nw.links.findIndex((l) => l.to === "sat");
  const satSeries = [
    { name: "Utilisation %", color: C.cyan, points: sample((t) => network(t, scenarios).links[linkIdx].util, now, 60, 2) },
    { name: "Packet loss % ×10", color: C.red, points: sample((t) => network(t, scenarios).links[linkIdx].lossPct * 10, now, 60, 2) },
  ];

  return (
    <Page
      kicker="Network visibility"
      title="Airport Network: Core, WAN, Wi-Fi & OT"
      subtitle="SNMP, NetFlow and streaming telemetry from core switches, firewalls, SITA WAN, Wi-Fi controllers and the OT DMZ, with real NIC telemetry from OneAgent-monitored hosts in this tenant."
      actions={
        <>
          <SimTag />
          <LiveTag />
          <DtLink onClick={dt.networkDevices}>Network devices</DtLink>
          <AskAi label="Diagnose network" />
        </>
      }
    >
      <Grid min={170} gap={12}>
        <Kpi label="Worst packet loss" value={fmt(worstLoss, 2)} unit="%" color={C.red} health={worstLoss > 2 ? "crit" : worstLoss > 0.5 ? "warn" : "ok"} />
        <Kpi label="Core ↔ Satellite" value={fmt(sat?.util ?? 0)} unit="%" color={C.cyan} sub={`${fmt(sat?.latencyMs ?? 0, 1)} ms latency`} health={sat?.health} />
        <Kpi label="Wi-Fi clients" value={fmt(clients)} color={C.violet} sub="6 terminal zones" />
        <Kpi label="Access points up" value={fmt(apUp, 1)} unit="%" color={C.green} health={apUp < 90 ? "crit" : apUp < 97 ? "warn" : "ok"} />
        <Kpi label="Links monitored" value={nw.links.length} color={C.blue} sub={`${nw.links.filter((l) => l.health !== "ok").length} degraded`} />
      </Grid>

      <Grid cols="minmax(0,1.7fr) minmax(0,1fr)" gap={16}>
        <Panel title="Topology · live" subtitle="Link width = utilisation · animated dash = traffic · pulse = critical" glow>
          <Topology links={nw.links} />
          <div style={{ display: "flex", justifyContent: "center", marginTop: 6 }}>
            <Legend items={Object.entries({ "WAN / ISP": C.blue, Firewall: C.magenta, Core: C.cyan, Distribution: C.violet, "OT DMZ": C.orange }).map(([name, color]) => ({ name, color }))} />
          </div>
        </Panel>
        <Panel title="Core ↔ Satellite fibre" subtitle="last 2 h" right={sat && <HealthBadge health={sat.health} />}>
          <AreaChart series={satSeries} height={170} threshold={{ v: 85, label: "Capacity 85 %" }} />
          <Legend items={satSeries} />
          <div style={{ marginTop: 14 }} className="klia-title">
            NetFlow · top applications
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 8 }}>
            {nw.flows
              .slice()
              .sort((a, b) => b.mbps - a.mbps)
              .map((f) => {
                const bad = f.app.startsWith("Attack");
                return (
                  <div key={f.app}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 2 }}>
                      <span style={{ color: bad ? C.red : C.text }}>{f.app}</span>
                      <span className="klia-num">{fmt(f.mbps)} Mbps</span>
                    </div>
                    <Meter value={f.mbps} max={maxFlow} color={bad ? C.red : C.blue} height={5} />
                  </div>
                );
              })}
          </div>
        </Panel>
      </Grid>

      <Grid cols="minmax(0,1fr) minmax(0,1fr)" gap={16}>
        <Panel title="Wi-Fi by terminal zone" subtitle="controller telemetry">
          <Grid min={200} gap={10}>
            {nw.wifi.map((z) => (
              <div key={z.zone} className="klia-row" style={{ flexDirection: "column", alignItems: "stretch", border: `1px solid ${HEALTH[z.health]}44` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{z.zone}</span>
                  <Dot health={z.health} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: C.sub }}>
                  <span>
                    <strong className="klia-num" style={{ color: "#fff" }}>
                      {fmt(z.clients)}
                    </strong>{" "}
                    clients
                  </span>
                  <span>RSSI {fmt(z.rssi)} dBm</span>
                </div>
                <Meter value={z.apUp} color={HEALTH[z.health]} />
                <div style={{ fontSize: 10.5, color: C.sub }}>{z.apUp} % APs up</div>
              </div>
            ))}
          </Grid>
        </Panel>
        <Panel title="Host network throughput · this tenant" subtitle="OneAgent NIC metrics, last 2 h" right={<><LiveTag /><DtLink onClick={dt.networkInterfaces}>Interfaces</DtLink></>}>
          {host.isLoading ? (
            <Empty>Loading…</Empty>
          ) : !host.records.length ? (
            <Empty>No NIC data</Empty>
          ) : (
            <table className="klia-table">
              <thead>
                <tr>
                  <th>Host</th>
                  <th>RX</th>
                  <th>TX</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {host.records.map((r) => {
                  const id = str(r["dt.entity.host"]);
                  const rx = Array.isArray(r.rx) ? (r.rx as unknown[]).map((v) => (v === null ? NaN : num(v))) : [];
                  return (
                    <tr key={id}>
                      <td style={{ maxWidth: 200, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontWeight: 600 }} title={str(r.name)}>
                        {str(r.name)}
                      </td>
                      <td style={{ width: 150 }}>
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <div style={{ width: 60 }}>
                            <Spark values={rx} color={C.cyan} height={20} fill={false} />
                          </div>
                          <span className="klia-num">{fmt(num(r.rxKBs), 1)} KB/s</span>
                        </div>
                      </td>
                      <td className="klia-num">{fmt(num(r.txKBs), 1)} KB/s</td>
                      <td>
                        <DtLink onClick={() => dt.host(id)}>Host</DtLink>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Panel>
      </Grid>

      <Panel title="Link inventory" subtitle="all monitored inter-building and WAN links">
        <table className="klia-table">
          <thead>
            <tr>
              <th>Link</th>
              <th>Capacity</th>
              <th>Utilisation</th>
              <th>Loss</th>
              <th>Latency</th>
              <th>Health</th>
            </tr>
          </thead>
          <tbody>
            {nw.links.map((l) => {
              const a = NET_NODES.find((n) => n.id === l.from);
              const b = NET_NODES.find((n) => n.id === l.to);
              return (
                <tr key={l.from + l.to} className={l.health === "crit" ? "hot" : undefined}>
                  <td style={{ fontWeight: 700 }}>
                    {a?.name} ↔ {b?.name}
                  </td>
                  <td>
                    <Badge color={C.blue}>{l.label}</Badge>
                  </td>
                  <td style={{ width: 180 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <Meter value={l.util} color={HEALTH[l.health]} />
                      <span className="klia-num" style={{ width: 36 }}>
                        {fmt(l.util)}%
                      </span>
                    </div>
                  </td>
                  <td className="klia-num" style={{ color: l.lossPct > 0.5 ? C.red : C.text }}>
                    {fmt(l.lossPct, 2)} %
                  </td>
                  <td className="klia-num">{fmt(l.latencyMs, 1)} ms</td>
                  <td>
                    <HealthBadge health={l.health} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>
    </Page>
  );
};
