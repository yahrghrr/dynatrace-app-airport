import React, { useEffect, useMemo, useState } from "react";
import { analyzersClient } from "@dynatrace-sdk/client-davis-analyzers";
import { useApp } from "../state";
import { breachText, forecasts, type Forecast, type Health } from "../sim";
import { Q_HOSTS, num, str, useQuery } from "../data";
import { C, HEALTH, AreaChart, Badge, Dot, Empty, Grid, Kpi, LiveTag, Page, Panel, SimTag, fmt, myt } from "../components/ui";
import { AskAi } from "../components/widgets";
import { DtLink, dt } from "../links";

type DavisFc = {
  hostId: string;
  history: { t: number; v: number }[];
  forecast: { t: number; v: number; lo: number; hi: number }[];
  quality: string;
};

const ANALYZER = "dt.statistics.GenericForecastAnalyzer";
const FC_QUERY = (metric: string) =>
  `timeseries v=avg(${metric}), by:{dt.entity.host}, from:now()-6h, interval:5m | sort arrayAvg(v) desc | limit 4`;

type Rec = Record<string, unknown>;
const toNum = (a: unknown) => (Array.isArray(a) ? a.map((x) => (x === null ? NaN : num(x))) : []);
const startOf = (r: Rec) => Date.parse(str((r.timeframe as Rec | undefined)?.start));
const stepOf = (r: Rec) => num(r.interval) / 1e6 || 300000;

/** Real Davis AI forecast (2 h horizon = 24 × 5 min) for the busiest hosts in this tenant */
function useDavisForecast(metric: string) {
  const [state, setState] = useState<{ loading: boolean; error?: string; data: DavisFc[] }>({ loading: true, data: [] });
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      try {
        let res = await analyzersClient.executeAnalyzer({
          analyzerName: ANALYZER,
          timeoutSeconds: 30,
          body: { timeSeriesData: { expression: FC_QUERY(metric) }, forecastHorizon: 24 },
        });
        let result = res.result;
        let tries = 0;
        while (result?.executionStatus === "RUNNING" && res.requestToken && tries < 10) {
          tries++;
          const p = await analyzersClient.pollAnalyzerExecution({ analyzerName: ANALYZER, requestToken: res.requestToken, timeoutSeconds: 10 });
          result = p.result;
          res = { ...res, result };
        }
        const out = (result?.output ?? []) as unknown as Rec[];
        const data: DavisFc[] = out
          .map((o): DavisFc | null => {
            const hist = (((o.analyzedTimeSeriesQuery as Rec | undefined)?.expression as Rec | undefined)?.records as Rec[] | undefined)?.[0];
            const pred = ((o.timeSeriesDataWithPredictions as Rec | undefined)?.records as Rec[] | undefined)?.[0];
            if (!pred) return null;
            const fs = startOf(pred);
            const fstep = stepOf(pred);
            const pt = toNum(pred["dt.davis.forecast:point"]);
            const lo = toNum(pred["dt.davis.forecast:lower"]);
            const hi = toNum(pred["dt.davis.forecast:upper"]);
            const hs = hist ? startOf(hist) : fs;
            const hstep = hist ? stepOf(hist) : fstep;
            const hv = hist ? toNum(hist.v) : [];
            return {
              hostId: str(pred["dt.entity.host"] ?? hist?.["dt.entity.host"]),
              history: hv.map((v, i) => ({ t: hs + i * hstep, v })).filter((p) => Number.isFinite(p.v)),
              forecast: pt.map((v, i) => ({ t: fs + (i + 1) * fstep, v, lo: lo[i], hi: hi[i] })),
              quality: str((o.forecastQualityAssessment) ?? ""),
            };
          })
          .filter((x): x is DavisFc => x !== null);
        if (!cancelled) setState({ loading: false, data });
      } catch (e) {
        if (!cancelled) setState({ loading: false, data: [], error: e instanceof Error ? e.message : String(e) });
      }
    };
    void run();
    const id = window.setInterval(() => void run(), 5 * 60000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [metric]);
  return state;
}

const fcHealth = (f: Forecast): Health => (f.breachAtMin === null ? "ok" : f.breachAtMin <= 45 ? "crit" : "warn");

const ForecastCard = ({ f, now }: { f: Forecast; now: number }) => {
  const h = fcHealth(f);
  return (
    <Panel
      title={f.name}
      subtitle={`${f.metric} · threshold ${f.threshold}${f.unit}`}
      right={
        <Badge color={HEALTH[h]} solid={h !== "ok"}>
          {breachText(f.breachAtMin).toUpperCase()}
        </Badge>
      }
      style={{ borderColor: h !== "ok" ? `${HEALTH[h]}88` : undefined }}
    >
      <AreaChart
        series={[
          { name: "Observed", color: C.cyan, points: f.history },
          { name: "Forecast", color: C.violet, points: f.forecast, dashed: true },
        ]}
        band={{ color: C.violet, points: f.forecast }}
        threshold={{ v: f.threshold, label: `${f.threshold}${f.unit}` }}
        nowAt={now}
        unit={f.unit === "%" ? "%" : ""}
        height={150}
      />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, gap: 8 }}>
        <div style={{ fontSize: 12 }}>
          Failure probability{" "}
          <strong className="klia-num" style={{ color: HEALTH[h], fontSize: 16 }}>
            {fmt(f.probability * 100)}%
          </strong>
        </div>
        <div style={{ flex: 1, height: 6, borderRadius: 6, background: "rgba(148,163,184,.15)", overflow: "hidden", maxWidth: 160 }}>
          <div style={{ width: `${f.probability * 100}%`, height: "100%", background: `linear-gradient(90deg, ${C.green}, ${C.amber}, ${C.red})`, backgroundSize: "160px 100%" }} />
        </div>
      </div>
      <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 4 }}>
        {f.drivers.map((d) => (
          <Badge key={d} color={C.blue}>
            {d}
          </Badge>
        ))}
      </div>
      <div style={{ marginTop: 10, padding: "8px 10px", borderRadius: 10, background: `${C.violet}14`, border: `1px solid ${C.violet}44`, fontSize: 12, display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
        <span>
          <strong style={{ color: C.violet }}>Prescriptive action:</strong> {f.action}
        </span>
        {f.breachAtMin !== null && (
          <DtLink onClick={dt.openWorkflows} color={C.violet}>
            Workflow
          </DtLink>
        )}
      </div>
    </Panel>
  );
};

export const Predictive = () => {
  const { now, scenarios } = useApp();
  const fc = forecasts(now, scenarios).sort((a, b) => (a.breachAtMin ?? 999) - (b.breachAtMin ?? 999) || b.probability - a.probability);
  const cpu = useDavisForecast("dt.host.cpu.usage");
  const mem = useDavisForecast("dt.host.memory.usage");
  const hosts = useQuery(Q_HOSTS);
  const names = useMemo(() => Object.fromEntries(hosts.records.map((r) => [str(r["dt.entity.host"]), str(r.name)])), [hosts.records]);
  const breaches = fc.filter((f) => f.breachAtMin !== null);
  const davisRisks = [...cpu.data.map((d) => ({ ...d, m: "CPU" })), ...mem.data.map((d) => ({ ...d, m: "Memory" }))]
    .map((d) => ({ ...d, peak: Math.max(...d.forecast.map((p) => p.hi)) }))
    .filter((d) => Number.isFinite(d.peak));
  const davisBreaches = davisRisks.filter((d) => d.peak >= 90);

  return (
    <Page
      kicker="Predictive operations · next 120 minutes"
      title="Predictive Health: what fails in the next 2 hours?"
      subtitle="Davis AI forecasts every critical signal 2 hours ahead with confidence bands. Predicted breaches trigger prescriptive Workflows before passengers feel them. The top panel is a real Davis forecast on this tenant's hosts."
      actions={
        <>
          <LiveTag />
          <SimTag />
          <AskAi label="Brief me on the next 2 h" />
        </>
      }
    >
      <Grid min={180} gap={12}>
        <Kpi label="Predicted breaches" value={breaches.length + davisBreaches.length} color={C.red} health={breaches.length ? (breaches.some((b) => (b.breachAtMin ?? 999) <= 45) ? "crit" : "warn") : "ok"} sub="within 120 min" />
        <Kpi label="Earliest breach" value={breaches.length ? (breaches[0].breachAtMin === 0 ? "NOW" : `${breaches[0].breachAtMin}`) : "–"} unit={breaches.length && breaches[0].breachAtMin ? "min" : ""} color={C.amber} sub={breaches[0]?.name ?? "nothing predicted"} />
        <Kpi label="Signals forecast" value={fc.length + davisRisks.length} color={C.violet} sub="airport twin + tenant hosts" />
        <Kpi label="Horizon" value="120" unit="min" color={C.cyan} sub="24 × 5-min steps, 90 % band" />
        <Kpi label="Auto-remediation ready" value={breaches.length} color={C.green} sub="Workflows armed" onClick={dt.openWorkflows} />
      </Grid>

      <Panel title="Risk timeline · next 120 min" subtitle="when each signal is predicted to cross its threshold" glow>
        <div style={{ position: "relative", height: 34 + Math.max(1, breaches.length) * 30, marginTop: 6 }}>
          {[0, 30, 60, 90, 120].map((m) => (
            <div key={m} style={{ position: "absolute", left: `${(m / 120) * 100}%`, top: 0, bottom: 0, borderLeft: "1px dashed rgba(148,163,184,.25)" }}>
              <span style={{ position: "absolute", top: -2, left: 4, fontSize: 10, color: C.dim }}>
                {m === 0 ? `NOW ${myt(now)}` : `+${m}m · ${myt(now + m * 60000)}`}
              </span>
            </div>
          ))}
          {breaches.length === 0 && <div style={{ position: "absolute", top: 24, left: 0, right: 0, textAlign: "center", color: C.green, fontSize: 13, fontWeight: 700 }}>✔ No threshold breaches predicted in the next 2 hours</div>}
          {breaches.map((f, i) => {
            const h = fcHealth(f);
            const x = ((f.breachAtMin ?? 0) / 120) * 100;
            return (
              <div key={f.id} style={{ position: "absolute", top: 22 + i * 30, left: 0, right: 0, height: 24 }}>
                <div style={{ position: "absolute", left: 0, width: `${x}%`, top: 10, height: 4, borderRadius: 4, background: `linear-gradient(90deg, transparent, ${HEALTH[h]})` }} />
                <div style={{ position: "absolute", left: `calc(${x}% - 7px)`, top: 5, width: 14, height: 14, borderRadius: 14, background: HEALTH[h], boxShadow: `0 0 14px ${HEALTH[h]}` }} className="klia-blink" />
                <div style={{ position: "absolute", left: x > 60 ? undefined : `calc(${x}% + 12px)`, right: x > 60 ? `calc(${100 - x}% + 12px)` : undefined, top: 2, fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
                  {f.name} <span style={{ color: C.sub, fontWeight: 500 }}>· {f.metric} → {f.threshold}{f.unit} · p={fmt(f.probability * 100)}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel
        title="Davis forecast on real hosts · this tenant"
        subtitle={`${ANALYZER} · 6 h history → 2 h forecast with 90 % prediction interval`}
        right={
          <>
            <LiveTag />
            <Badge color={C.violet}>Davis AI</Badge>
          </>
        }
      >
        {cpu.loading ? (
          <Empty>Running Davis forecast analyzer…</Empty>
        ) : cpu.error ? (
          <Empty>Davis forecast unavailable: {cpu.error}</Empty>
        ) : !cpu.data.length ? (
          <Empty>No host CPU data to forecast</Empty>
        ) : (
          <Grid min={330} gap={12}>
            {cpu.data.map((d) => {
              const memFc = mem.data.find((m) => m.hostId === d.hostId);
              const peak = Math.max(...d.forecast.map((p) => p.hi));
              const memPeak = memFc ? Math.max(...memFc.forecast.map((p) => p.hi)) : 0;
              const worstPeak = Math.max(peak, memPeak);
              const h: Health = worstPeak >= 90 ? "crit" : worstPeak >= 75 ? "warn" : "ok";
              return (
                <div key={d.hostId} className="klia-row" style={{ flexDirection: "column", alignItems: "stretch", border: `1px solid ${HEALTH[h]}44` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, minWidth: 0 }}>
                      <Dot health={h} />
                      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{names[d.hostId] ?? d.hostId}</span>
                    </span>
                    <DtLink onClick={() => dt.host(d.hostId)}>Host</DtLink>
                  </div>
                  <AreaChart
                    series={[
                      { name: "CPU observed", color: C.cyan, points: d.history.slice(-36) },
                      { name: "CPU forecast", color: C.violet, points: d.forecast, dashed: true },
                      ...(memFc ? [{ name: "Memory forecast", color: C.magenta, points: memFc.forecast, dashed: true }] : []),
                    ]}
                    band={{ color: C.violet, points: d.forecast }}
                    threshold={{ v: 90, label: "90 %" }}
                    nowAt={d.forecast[0]?.t}
                    unit="%"
                    yMin={0}
                    height={150}
                  />
                  <div style={{ fontSize: 11.5, color: C.sub }}>
                    CPU upper bound in 2 h: <strong style={{ color: HEALTH[h] }}>{fmt(peak, 1)} %</strong>
                    {memFc && (
                      <>
                        {" "}
                        · memory upper bound <strong style={{ color: memPeak >= 90 ? C.red : "#fff" }}>{fmt(memPeak, 1)} %</strong>
                      </>
                    )}
                    {" · "}
                    {h === "ok" ? "no failure expected" : memPeak >= 90 ? "memory exhaustion risk within 2 h" : "capacity risk, consider scaling"}
                  </div>
                </div>
              );
            })}
          </Grid>
        )}
      </Panel>

      <div className="klia-title" style={{ marginTop: 4 }}>
        Airport critical signals · digital twin forecasts
      </div>
      <Grid min={380} gap={16}>
        {fc.map((f) => (
          <ForecastCard key={f.id} f={f} now={now} />
        ))}
      </Grid>
    </Page>
  );
};
