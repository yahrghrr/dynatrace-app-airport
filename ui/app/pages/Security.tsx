import React, { useMemo } from "react";
import { useApp } from "../state";
import { intensity, noise, minutes, sample } from "../sim";
import { Q_VULNS, num, str, useQuery } from "../data";
import { C, AreaChart, Badge, Gauge, Grid, Kpi, Legend, LiveTag, Page, Panel, SimTag, fmt, myt } from "../components/ui";
import { AskAi } from "../components/widgets";
import { DtLink, dt } from "../links";

type Vuln = {
  id: string;
  displayId: string;
  title: string;
  level: string;
  score: number;
  cve: string;
  exposure: string;
  fn: string;
  entity: string;
  system?: string;
  live: boolean;
};

/** Representative findings for an airport estate, shown when the tenant has no runtime vulnerability data */
const SAMPLE_VULNS: Vuln[] = [
  { id: "", displayId: "S-101", title: "Remote code execution (Log4Shell)", level: "CRITICAL", score: 10, cve: "CVE-2021-44228", exposure: "PUBLIC_NETWORK", fn: "IN_USE", entity: "egate-registration", system: "e-Gate pre-registration portal", live: false },
  { id: "", displayId: "S-102", title: "Remote code execution (regreSSHion)", level: "CRITICAL", score: 9.1, cve: "CVE-2024-6387", exposure: "ADJACENT_NETWORK", fn: "NOT_AVAILABLE", entity: "bhs-scada-jump-01", system: "BHS SCADA jump host", live: false },
  { id: "", displayId: "S-103", title: "Deserialization RCE in ActiveMQ", level: "CRITICAL", score: 9.8, cve: "CVE-2023-46604", exposure: "NOT_DETECTED", fn: "IN_USE", entity: "aodb-messaging", system: "AODB message bus", live: false },
  { id: "", displayId: "S-104", title: "Spring Framework RCE (Spring4Shell)", level: "HIGH", score: 8.1, cve: "CVE-2022-22965", exposure: "NOT_DETECTED", fn: "NOT_IN_USE", entity: "bag-tracking-api", system: "Baggage tracking API", live: false },
  { id: "", displayId: "S-105", title: "HTTP/2 Rapid Reset DoS", level: "HIGH", score: 7.5, cve: "CVE-2023-44487", exposure: "PUBLIC_NETWORK", fn: "NOT_AVAILABLE", entity: "fids-gateway (nginx)", system: "FIDS public feed", live: false },
  { id: "", displayId: "S-106", title: "SQL injection in report module", level: "MEDIUM", score: 6.4, cve: "CVE-2024-1597", exposure: "NOT_DETECTED", fn: "IN_USE", entity: "rms-reporting", system: "Resource mgmt reporting", live: false },
  { id: "", displayId: "S-107", title: "Path traversal in static resources", level: "MEDIUM", score: 5.9, cve: "CVE-2024-38819", exposure: "PUBLIC_NETWORK", fn: "NOT_IN_USE", entity: "my-airports-app-api", system: "MY Airports app API", live: false },
];

const LEVEL_COLOR: Record<string, string> = { CRITICAL: C.red, HIGH: C.orange, MEDIUM: C.amber, LOW: C.blue, NONE: C.dim };

const NCII = [
  { k: "Continuous risk assessment", act: "Act 854 · annual risk assessment", dt: "Runtime vulnerability analytics with Davis Security Score and exposure context", ok: true },
  { k: "Incident notification", act: "Notify NACSA within 6 h, full report in 14 d", dt: "Davis problem → Workflow creates SOC ticket with evidence trail", ok: true },
  { k: "Detection of attacks", act: "Code of Practice · monitoring", dt: "Runtime Application Protection (code-level attack detection & blocking)", ok: true },
  { k: "Audit evidence", act: "Biennial audit", dt: "Grail retains logs, events and security findings with immutable audit log", ok: true },
  { k: "OT segmentation", act: "Code of Practice · OT security", dt: "Network flows between IT and OT DMZ (IEC 62443 zones) observed", ok: true },
  { k: "Third-party / supply chain", act: "Code of Practice · supplier risk", dt: "SBOM-level library inventory per process (SITA, vendor stacks)", ok: false },
];

export const Security = () => {
  const { now, scenarios } = useApp();
  const v = useQuery(Q_VULNS);
  const cyb = intensity(scenarios, "cyber-attack", now);

  const live: Vuln[] = useMemo(
    () =>
      v.records.map((r) => ({
        id: str(r["vulnerability.id"]),
        displayId: str(r["vulnerability.display_id"]),
        title: str(r["vulnerability.title"]),
        level: str(r["vulnerability.risk.level"]),
        score: num(r["vulnerability.risk.score"]),
        cve: Array.isArray(r["vulnerability.references.cve"]) ? (r["vulnerability.references.cve"] as unknown[]).map(str).join(", ") : str(r["vulnerability.references.cve"]),
        exposure: str(r["vulnerability.davis_assessment.exposure_status"]),
        fn: str(r["vulnerability.davis_assessment.vulnerable_function_status"]),
        entity: str(r["affected_entity.name"]),
        live: true,
      })),
    [v.records],
  );
  const isLive = live.length > 0;
  const vulns = isLive ? live : SAMPLE_VULNS;
  const counts = ["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((l) => ({ l, n: vulns.filter((x) => x.level === l).length }));
  const exposedCrit = vulns.filter((x) => x.level === "CRITICAL" && x.exposure === "PUBLIC_NETWORK").length;

  const attacks = [
    { name: "Blocked attacks / 5 min", color: C.red, points: sample((t) => Math.max(0, 3 + 3 * noise("atk", minutes(t)) + 160 * intensity(scenarios, "cyber-attack", t)), now, 48, 5) },
    { name: "Exploit attempts detected", color: C.amber, points: sample((t) => Math.max(0, 6 + 4 * noise("det", minutes(t)) + 40 * intensity(scenarios, "cyber-attack", t)), now, 48, 5) },
  ];
  const attackTypes = [
    { t: "JNDI / Log4Shell", n: Math.round(4 + 1400 * cyb), c: C.red },
    { t: "SQL injection", n: Math.round(11 + 260 * cyb), c: C.orange },
    { t: "Command injection", n: Math.round(2 + 90 * cyb), c: C.amber },
    { t: "SSRF", n: Math.round(1 + 40 * cyb), c: C.violet },
  ];
  const score = Math.max(18, 72 - 7 * exposedCrit - 25 * cyb);

  return (
    <Page
      kicker="Dynatrace Application Security · National Critical Information Infrastructure"
      title="Security Posture for NCII"
      subtitle="KLIA is NCII in the transportation sector under Malaysia's Cyber Security Act 2024 (Act 854). Dynatrace AppSec finds vulnerable code that is actually running and reachable, and blocks code-level attacks in real time."
      actions={
        <>
          {isLive ? <LiveTag /> : <SimTag />}
          <DtLink onClick={dt.openVulns} color={C.magenta}>
            Vulnerabilities app
          </DtLink>
          <AskAi label="NCII risk briefing" />
        </>
      }
    >
      {!isLive && (
        <div className="klia-panel" style={{ padding: "10px 14px", borderColor: `${C.violet}88`, fontSize: 12.5, color: C.sub }}>
          <strong style={{ color: C.violet }}>Sample findings.</strong> This environment has no runtime vulnerability data in Grail yet (security.events is empty), so a representative airport finding set is
          shown. When Runtime Vulnerability Analytics is on, this list fills with live findings that link to the Vulnerabilities app.
          {v.error && <span> Query error: {v.error.message}</span>}
        </div>
      )}

      <Grid min={170} gap={12}>
        {counts.map((c) => (
          <Kpi key={c.l} label={`${c.l.toLowerCase()} vulnerabilities`} value={c.n} color={LEVEL_COLOR[c.l]} health={c.l === "CRITICAL" && c.n ? "crit" : undefined} />
        ))}
        <Kpi label="Critical & internet-exposed" value={exposedCrit} color={C.magenta} health={exposedCrit ? "crit" : "ok"} sub="fix first" />
        <Kpi label="Attacks blocked (1 h)" value={fmt(attacks[0].points.slice(-12).reduce((a, p) => a + p.v, 0))} color={C.red} health={cyb > 0 ? "crit" : "ok"} sub="Runtime Application Protection" />
      </Grid>

      <Grid cols="minmax(0,1fr) minmax(0,2fr)" gap={16}>
        <Panel title="NCII cyber posture" subtitle="composite of exposure, exploitability and active attacks" glow>
          <div style={{ display: "grid", placeItems: "center" }}>
            <Gauge value={score} label="Posture score" color={score > 65 ? C.green : score > 45 ? C.amber : C.red} size={180} suffix="" digits={0} />
          </div>
          <div style={{ fontSize: 12, color: C.sub, textAlign: "center", marginTop: 6 }}>
            {cyb > 0 ? (
              <span style={{ color: C.red, fontWeight: 700 }}>Active exploitation attempts: NCII incident notification clock started at {myt(scenarios["cyber-attack"] ?? now)} MYT.</span>
            ) : (
              "No active exploitation. Prioritise internet-exposed critical findings."
            )}
          </div>
        </Panel>
        <Panel title="Runtime Application Protection" subtitle="code-level attacks detected and blocked, last 4 h" right={<Legend items={attacks} />}>
          <AreaChart series={attacks} height={180} />
          <Grid min={150} gap={8} style={{ marginTop: 10 }}>
            {attackTypes.map((a) => (
              <div key={a.t} className="klia-row" style={{ border: `1px solid ${a.c}44` }}>
                <span style={{ width: 8, height: 8, borderRadius: 8, background: a.c, boxShadow: `0 0 8px ${a.c}` }} />
                <span style={{ flex: 1, fontSize: 12 }}>{a.t}</span>
                <strong className="klia-num" style={{ color: a.c }}>
                  {fmt(a.n)}
                </strong>
              </div>
            ))}
          </Grid>
        </Panel>
      </Grid>

      <Panel
        title="Vulnerabilities by Davis risk"
        subtitle="Davis Security Score adjusts CVSS for public exposure, vulnerable-function use and reachable data assets"
        right={isLive ? <LiveTag /> : <Badge color={C.violet}>SAMPLE</Badge>}
      >
        <table className="klia-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Vulnerability</th>
              <th>CVE</th>
              <th>Affected</th>
              <th>Exposure</th>
              <th>Vulnerable function</th>
              <th>Score</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {vulns.map((x) => {
              const col = LEVEL_COLOR[x.level] ?? C.sub;
              return (
                <tr key={x.displayId + x.entity} className={x.level === "CRITICAL" && x.exposure === "PUBLIC_NETWORK" ? "hot" : undefined}>
                  <td style={{ color: C.cyan, fontWeight: 700 }}>{x.displayId}</td>
                  <td style={{ fontWeight: 600 }}>{x.title}</td>
                  <td>{x.cve ? <Badge color={C.blue}>{x.cve}</Badge> : "–"}</td>
                  <td>
                    <div>{x.entity}</div>
                    {x.system && <div style={{ fontSize: 10.5, color: C.sub }}>{x.system}</div>}
                  </td>
                  <td>{x.exposure === "PUBLIC_NETWORK" ? <Badge color={C.red}>Internet</Badge> : x.exposure === "ADJACENT_NETWORK" ? <Badge color={C.amber}>Adjacent</Badge> : <Badge color={C.dim}>Internal</Badge>}</td>
                  <td>{x.fn === "IN_USE" ? <Badge color={C.red}>In use</Badge> : x.fn === "NOT_IN_USE" ? <Badge color={C.green}>Not in use</Badge> : <Badge color={C.dim}>n/a</Badge>}</td>
                  <td>
                    <span className="klia-num" style={{ fontWeight: 800, color: col }}>
                      {fmt(x.score, 1)}
                    </span>{" "}
                    <Badge color={col}>{x.level}</Badge>
                  </td>
                  <td>{x.live ? <DtLink onClick={() => dt.vulnerability(x.id)} color={C.magenta}>Open</DtLink> : <DtLink onClick={dt.openVulns} color={C.magenta}>App</DtLink>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Panel>

      <Panel title="Cyber Security Act 2024 (Act 854) readiness" subtitle="how the Dynatrace platform supports KLIA's NCII obligations">
        <Grid min={300} gap={10}>
          {NCII.map((n) => (
            <div key={n.k} className="klia-row" style={{ alignItems: "flex-start", border: `1px solid ${n.ok ? C.green : C.amber}44` }}>
              <span style={{ fontSize: 16, color: n.ok ? C.green : C.amber }}>{n.ok ? "✔" : "◐"}</span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{n.k}</div>
                <div style={{ fontSize: 11, color: C.violet, fontWeight: 700 }}>{n.act}</div>
                <div style={{ fontSize: 11.5, color: C.sub, marginTop: 2 }}>{n.dt}</div>
              </div>
            </div>
          ))}
        </Grid>
      </Panel>
    </Page>
  );
};
