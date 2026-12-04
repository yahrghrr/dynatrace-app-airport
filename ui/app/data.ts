import { useMemo } from "react";
import { useDql } from "@dynatrace-sdk/react-hooks";

/**
 * Real data from this Dynatrace environment (Grail / DQL).
 * Everything here is tenant-native: Davis problems, services, hosts,
 * network interfaces and AppSec vulnerabilities.
 */
export type Row = Record<string, unknown>;

export const num = (v: unknown): number => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN);
export const str = (v: unknown): string => {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return v === null || v === undefined ? "" : JSON.stringify(v);
};

export function useQuery(query: string, opts: { refreshMs?: number; enabled?: boolean } = {}) {
  const res = useDql({ query }, { refetchInterval: opts.refreshMs ?? 60_000, staleTime: 20_000, enabled: opts.enabled !== false });
  const records = useMemo(() => ((res.data?.records ?? []) as Row[]).filter(Boolean), [res.data]);
  return { ...res, records };
}

/** latest state of every Davis problem in the last 7 days */
export const Q_PROBLEMS = `fetch dt.davis.problems, from:now()-7d
  | filter not(dt.davis.is_duplicate)
  | dedup event.id, sort:{timestamp desc}
  | fieldsAdd duration_min = (coalesce(event.end, now()) - event.start) / 1m
  | fields display_id, event.id, event.name, event.status, event.category, event.start, duration_min, affected_entity_ids, root_cause_entity_name, affected_entity_count = arraySize(affected_entity_ids)
  | sort event.status asc, event.start desc
  | limit 50`;

/** problems per hour for the AIOps timeline */
export const Q_PROBLEM_TIMELINE = `fetch dt.davis.problems, from:now()-24h
  | filter not(dt.davis.is_duplicate)
  | dedup event.id
  | makeTimeseries problems=count(), by:{event.category}, interval:1h`;

export const Q_SERVICES = `timeseries {rt=avg(dt.service.request.response_time), req=sum(dt.service.request.count), fail=sum(dt.service.request.failure_count)}, by:{dt.entity.service}, from:now()-2h
  | fieldsAdd name=entityName(dt.entity.service), rtMs=arrayAvg(rt)/1000, requests=arraySum(req), failures=arraySum(fail)
  | fieldsAdd failPct=if(requests > 0, 100.0 * failures / requests, else:0.0)
  | fields dt.entity.service, name, rtMs, requests, failPct, rt
  | sort requests desc | limit 10`;

export const Q_HOSTS = `timeseries {cpu=avg(dt.host.cpu.usage), mem=avg(dt.host.memory.usage)}, by:{dt.entity.host}, from:now()-2h
  | fieldsAdd name=entityName(dt.entity.host), cpuNow=arrayLast(arrayRemoveNulls(cpu)), memNow=arrayLast(arrayRemoveNulls(mem)), cpuAvg=arrayAvg(cpu)
  | fields dt.entity.host, name, cpuNow, memNow, cpuAvg, cpu
  | sort cpuAvg desc | limit 10`;

export const Q_HOST_NET = `timeseries {rx=avg(dt.host.net.nic.bytes_rx), tx=avg(dt.host.net.nic.bytes_tx)}, by:{dt.entity.host}, from:now()-2h
  | fieldsAdd name=entityName(dt.entity.host), rxKBs=arrayAvg(rx)/1024, txKBs=arrayAvg(tx)/1024
  | fields dt.entity.host, name, rxKBs, txKBs, rx, tx
  | sort rxKBs desc | limit 8`;

export const Q_VULNS = `fetch security.events, from:now()-30d
  | filter event.type == "VULNERABILITY_STATE_REPORT_EVENT"
  | dedup vulnerability.id, sort:{timestamp desc}
  | filter vulnerability.resolution.status == "OPEN"
  | fields vulnerability.id, vulnerability.display_id, vulnerability.title, vulnerability.risk.level, vulnerability.risk.score, vulnerability.references.cve, vulnerability.davis_assessment.exposure_status, vulnerability.davis_assessment.vulnerable_function_status, affected_entity.name
  | sort vulnerability.risk.score desc
  | limit 25`;

export type TenantProblem = {
  displayId: string;
  eventId: string;
  name: string;
  status: string;
  category: string;
  start: string;
  durationMin: number;
  rootCause: string;
  affected: number;
};

/** real problems, normalised */
export function useTenantProblems() {
  const q = useQuery(Q_PROBLEMS);
  const problems = useMemo<TenantProblem[]>(
    () =>
      q.records.map((r) => ({
        displayId: str(r.display_id),
        eventId: str(r["event.id"]),
        name: str(r["event.name"]),
        status: str(r["event.status"]),
        category: str(r["event.category"]),
        start: str(r["event.start"]),
        durationMin: num(r.duration_min),
        rootCause: str(r.root_cause_entity_name),
        affected: num(r.affected_entity_count),
      })),
    [q.records],
  );
  const active = problems.filter((p) => p.status === "ACTIVE");
  /** deterministic pick so a hotspot always maps to the same real problem */
  const pick = (seed: string): TenantProblem | undefined => {
    if (!problems.length) return undefined;
    const pool = active.length ? [...active, ...problems.slice(0, 6)] : problems;
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    return pool[h % pool.length];
  };
  return { ...q, problems, active, pick };
}
