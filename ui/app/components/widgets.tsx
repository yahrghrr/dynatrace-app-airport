import React, { useCallback, useMemo, useState } from "react";
import { Button } from "@dynatrace/strato-components/buttons";
import { AiLoadingIndicator, AiResponse } from "@dynatrace/strato-components/content";
import { Sheet } from "@dynatrace/strato-components/overlays";
import { AiIcon, ExternalLinkIcon, RefreshIcon } from "@dynatrace/strato-icons";
import { copilotClient } from "@dynatrace-sdk/client-davis-copilot";
import { SCENARIOS, headline, systems, journey, bhs, forecasts, impact, gates, ppsServices } from "../sim";
import { useApp } from "../state";
import { useTenantProblems, type TenantProblem } from "../data";
import { dt, DtLink } from "../links";
import { C, Badge, Dot, Empty, LiveTag, ago, dur, fmt } from "./ui";

const DOMAIN_COLOR: Record<string, string> = { OT: C.orange, IT: C.cyan, Network: C.blue, Security: C.magenta };

/** Toggle incident scenarios that ripple through every view */
export const ScenarioPanel = ({ compact, wide }: { compact?: boolean; wide?: boolean }) => {
  const { scenarios, toggle, clear } = useApp();
  return (
    <div style={wide ? { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 8 } : { display: "flex", flexDirection: "column", gap: 8 }}>
      {SCENARIOS.map((s) => {
        const on = scenarios[s.id] !== undefined;
        const col = DOMAIN_COLOR[s.domain] ?? C.cyan;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => toggle(s.id)}
            className="klia-row"
            style={{
              cursor: "pointer",
              textAlign: "left",
              color: C.text,
              background: on ? `linear-gradient(90deg, ${C.red}33, transparent)` : "rgba(15,23,42,.5)",
              borderColor: on ? `${C.red}99` : "rgba(99,102,241,.2)",
              width: "100%",
            }}
          >
            <span
              style={{
                width: 34,
                height: 18,
                borderRadius: 18,
                flex: "none",
                position: "relative",
                background: on ? C.red : "rgba(148,163,184,.3)",
                boxShadow: on ? `0 0 12px ${C.red}` : undefined,
                transition: "all .2s",
              }}
            >
              <span style={{ position: "absolute", top: 2, left: on ? 18 : 2, width: 14, height: 14, borderRadius: 14, background: "#fff", transition: "left .2s" }} />
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "flex", gap: 6, alignItems: "center", fontWeight: 700, fontSize: 13 }}>
                {s.label} <Badge color={col}>{s.domain}</Badge>
              </span>
              {!compact && <span style={{ display: "block", fontSize: 11.5, color: C.sub, marginTop: 2 }}>{s.desc}</span>}
            </span>
          </button>
        );
      })}
      {Object.keys(scenarios).length > 0 && (
        <button type="button" className="klia-btn" onClick={clear} style={wide ? { justifySelf: "start", alignSelf: "center" } : undefined}>
          Resolve all incidents
        </button>
      )}
    </div>
  );
};

const CAT_COLOR: Record<string, string> = {
  AVAILABILITY: C.red,
  ERROR: C.orange,
  SLOWDOWN: C.amber,
  RESOURCE_CONTENTION: C.violet,
  CUSTOM_ALERT: C.blue,
  MONITORING_UNAVAILABLE: C.dim,
  INFO: C.cyan,
};

export const ProblemRow = ({ p }: { p: TenantProblem }) => (
  <div className="klia-row klia-click" onClick={() => dt.problem(p.eventId)} title="Open in Dynatrace Problems">
    <Dot health={p.status === "ACTIVE" ? "crit" : "ok"} pulse={p.status === "ACTIVE"} />
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 13, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
      <div style={{ fontSize: 11, color: C.sub, display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
        <span style={{ color: C.cyan, fontWeight: 700 }}>{p.displayId}</span>
        <span style={{ color: CAT_COLOR[p.category] ?? C.sub }}>{p.category.replace(/_/g, " ").toLowerCase()}</span>
        <span>{ago(p.start)}</span>
        <span>lasted {dur(p.durationMin)}</span>
        {p.affected > 0 && <span>{p.affected} entities</span>}
      </div>
    </div>
    <DtLink onClick={() => dt.problem(p.eventId)} color={p.status === "ACTIVE" ? C.red : C.cyan}>
      {p.status === "ACTIVE" ? "Investigate" : "View"}
    </DtLink>
  </div>
);

/** Real Davis problems from this tenant */
export const TenantProblems = ({ limit = 8, activeFirst = true }: { limit?: number; activeFirst?: boolean }) => {
  const { problems, active, isLoading, error } = useTenantProblems();
  const list = activeFirst ? [...active, ...problems.filter((p) => p.status !== "ACTIVE")] : problems;
  if (isLoading) return <Empty>Querying Davis problems from Grail…</Empty>;
  if (error) return <Empty>Could not load problems: {error.message}</Empty>;
  if (!list.length) return <Empty>No Davis problems in the last 7 days 🎉</Empty>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      {list.slice(0, limit).map((p) => (
        <ProblemRow key={p.eventId} p={p} />
      ))}
    </div>
  );
};

export const ProblemsHeader = () => {
  const { active, problems } = useTenantProblems();
  return (
    <>
      <LiveTag />
      <Badge color={C.red}>{active.length} open</Badge>
      <Badge color={C.sub}>{problems.length} in 7 d</Badge>
      <DtLink onClick={dt.openProblems}>Problems app</DtLink>
    </>
  );
};

// ---------------------------------------------------------------------------
// Ask Dynatrace Intelligence
// ---------------------------------------------------------------------------
const QUESTION =
  "You are the AIOps assistant of the KLIA (Kuala Lumpur International Airport) Airport Digital Control Tower. Analyse this snapshot. Summarise overall airport health, the top risks for the next 2 hours, the likely root causes, impact on passengers and flights, and concrete next steps in Dynatrace. KLIA is National Critical Information Infrastructure (NCII) in Malaysia, so call out anything with regulatory relevance.";

export const AskAi = ({ label = "Ask Dynatrace Intelligence" }: { label?: string }) => {
  const { now, scenarios } = useApp();
  const { problems, active } = useTenantProblems();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<"idle" | "asking" | "done" | "error">("idle");
  const [answer, setAnswer] = useState("");
  const [err, setErr] = useState("");

  const context = useMemo(() => {
    const h = headline(now, scenarios);
    const st = journey(now, scenarios);
    const b = bhs(now, scenarios);
    const sys = systems(now, scenarios).filter((s) => s.health !== "ok");
    const fc = forecasts(now, scenarios).filter((f) => f.breachAtMin !== null);
    const imp = impact(now, scenarios);
    const gt = gates(now, scenarios);
    const pps = ppsServices(now, scenarios).filter((s) => s.health !== "ok");
    return [
      `Active incident scenarios: ${Object.keys(scenarios).join(", ") || "none"}`,
      `Headline: ${fmt(h.dayPax)} passengers today, end-to-end processing ${fmt(h.e2eMin, 1)} min, BHS ${fmt(h.bagsPerHour)} bags/h, sorter availability ${fmt(h.sorterAvail, 2)} %, OTP ${fmt(h.otp)} %, cost at risk MYR ${fmt(h.costMyr)}`,
      "Passenger journey stages:\n" + st.map((s) => `- ${s.name}: wait ${fmt(s.waitMin, 1)} min (SLA ${s.slaMin}), queue ${s.queue}, success ${fmt(s.successPct, 1)} %, latency ${fmt(s.latencyMs)} ms, ${s.health}`).join("\n"),
      `Baggage: resilience score ${b.resilience}, EBS fill ${fmt(b.ebsFill)} %, jams/1k ${fmt(b.jamsPer1k, 1)}, missort ${fmt(b.missortPct, 2)} %, mis-connect risk ${b.misconnectRisk} bags. Unhealthy nodes: ${b.nodes.filter((n) => n.health !== "ok").map((n) => `${n.name} (${fmt(n.tempC)} °C, ${fmt(n.vibration, 1)} mm/s)`).join("; ") || "none"}`,
      "Degraded airport systems:\n" + (sys.map((s) => `- ${s.name}: avail ${fmt(s.availability, 2)} %, rt ${fmt(s.rtMs)} ms, err ${fmt(s.errPct, 2)} %`).join("\n") || "- none"),
      "2-hour forecast breaches:\n" + (fc.map((f) => `- ${f.name} ${f.metric} breaches ${f.threshold}${f.unit} in ${f.breachAtMin} min (p=${fmt(100 * f.probability)} %)`).join("\n") || "- none"),
      "Passenger processing services (Amadeus check-in, SITA bag drop/BagManager) degraded:\n" + (pps.map((s) => `- ${s.name} (${s.vendor}): ${fmt(s.rtMs)} ms, ${fmt(s.errPct, 2)} % errors, ${fmt(s.txPerMin)} tx/min`).join("\n") || "- none"),
      `Gate Allocation System: AODB feed lag ${fmt(gt.feedLagS, 1)} s, ${gt.conflicts} stand conflicts, ${gt.holding} aircraft holding for a stand, ${gt.reallocs} re-allocations/h, stand occupancy ${fmt(gt.occupancy)} %`,
      `Flights: ${imp.atRisk} of ${imp.flights} upcoming departures at risk, ${fmt(imp.paxAffected)} passengers affected.`,
      `Real Davis problems in this Dynatrace tenant: ${active.length} open, ${problems.length} in 7 days. Open: ${active.map((p) => `${p.displayId} ${p.name}`).join("; ") || "none"}`,
    ].join("\n\n");
  }, [now, scenarios, problems, active]);

  const ask = useCallback(async () => {
    setOpen(true);
    setPhase("asking");
    setAnswer("");
    setErr("");
    try {
      const res = await copilotClient.recommenderConversation({
        body: {
          text: QUESTION,
          context: [
            { type: "supplementary", value: context },
            { type: "instruction", value: "Use markdown with short headings and bullets, under 300 words. Reference problem IDs exactly as given." },
            { type: "document-retrieval", value: "disabled" },
          ],
        },
      });
      if (Array.isArray(res)) throw new Error("Unexpected streaming response");
      if (res.status === "FAILED") throw new Error(res.text || "Dynatrace Intelligence could not answer.");
      setAnswer(res.text);
      setPhase("done");
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setPhase("error");
    }
  }, [context]);

  return (
    <>
      <Button variant="accent" onClick={() => void ask()}>
        <Button.Prefix>
          <AiIcon />
        </Button.Prefix>
        {label}
      </Button>
      <Sheet
        title="Dynatrace Intelligence · KLIA operations briefing"
        show={open}
        onDismiss={() => setOpen(false)}
        actions={
          <div style={{ display: "flex", gap: 8 }}>
            <Button onClick={() => void ask()} disabled={phase === "asking"}>
              <Button.Prefix>
                <RefreshIcon />
              </Button.Prefix>
              Regenerate
            </Button>
            <Button variant="emphasized" onClick={() => dt.askIntelligence(`${QUESTION}\n\n${context}`.slice(0, 3500))}>
              <Button.Prefix>
                <ExternalLinkIcon />
              </Button.Prefix>
              Continue in Dynatrace Intelligence
            </Button>
            <Button onClick={() => setOpen(false)}>Close</Button>
          </div>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 880 }}>
          {phase === "asking" && (
            <AiLoadingIndicator>
              <AiLoadingIndicator.Icon />
              Dynatrace Intelligence is analysing the airport…
            </AiLoadingIndicator>
          )}
          {phase === "error" && (
            <div style={{ padding: 12, borderRadius: 10, border: `1px solid ${C.red}`, fontSize: 13 }}>
              <strong style={{ color: C.red }}>Request failed:</strong> {err}
              <div style={{ marginTop: 6, opacity: 0.8 }}>Requires Dynatrace Intelligence and the davis-copilot:conversations:execute permission.</div>
            </div>
          )}
          {phase === "done" && <AiResponse responseState="complete">{answer}</AiResponse>}
          <details>
            <summary style={{ cursor: "pointer", fontSize: 12, fontWeight: 600 }}>Context sent ({context.length} chars)</summary>
            <pre style={{ whiteSpace: "pre-wrap", fontSize: 11, background: "#0b1220", color: "#e2e8f0", padding: 12, borderRadius: 10 }}>{context}</pre>
          </details>
        </div>
      </Sheet>
    </>
  );
};
