/**
 * KLIA digital-twin simulator.
 *
 * Deterministic: every value is a pure function of wall-clock time and the
 * active incident scenarios, so every viewer of the app sees the same airport.
 * Real Dynatrace data (problems, services, hosts, vulnerabilities, forecasts)
 * is layered on top in the pages; this file only models the airport itself.
 */

export type Health = "ok" | "warn" | "crit";

export type ScenarioId = "bhs-sorter-jam" | "dcs-latency" | "sita-bagdrop" | "autogate-outage" | "gas-feed" | "network-core" | "cyber-attack";

export const SCENARIOS: { id: ScenarioId; label: string; domain: string; desc: string }[] = [
  {
    id: "bhs-sorter-jam",
    label: "BHS sorter S2 jam",
    domain: "OT",
    desc: "Tilt-tray sorter S2 motor overheats and trips. Bag-drop belts back up, early-bag store fills, mis-connect risk climbs.",
  },
  {
    id: "dcs-latency",
    label: "Amadeus DCS check-in latency",
    domain: "IT",
    desc: "Amadeus Altéa DCS PNR / check-in calls slow down. Counter, kiosk and web check-in slow and queues at rows C–H grow.",
  },
  {
    id: "sita-bagdrop",
    label: "SITA bag drop gateway errors",
    domain: "IT",
    desc: "SITA self bag drop units lose their bag-tag / BSM gateway. Bags are rejected at drop, passengers diverted to counters, BagManager gets late BSMs.",
  },
  {
    id: "autogate-outage",
    label: "Immigration autogate auth errors",
    domain: "IT",
    desc: "Biometric verification service returns 5xx. Autogates fall back to manual counters and the departure immigration queue grows.",
  },
  {
    id: "gas-feed",
    label: "Gate Allocation feed lag",
    domain: "IT",
    desc: "AODB → Gate Allocation System message feed lags. Stand plan goes stale, conflicts appear, arriving aircraft hold on the taxiway for a stand.",
  },
  {
    id: "network-core",
    label: "Core switch packet loss",
    domain: "Network",
    desc: "Core distribution link MTB↔Satellite drops packets. FIDS screens, gate readers and Wi-Fi at the C-gates degrade.",
  },
  {
    id: "cyber-attack",
    label: "Exploit attempt on passenger portal",
    domain: "Security",
    desc: "JNDI / SQLi payloads against the e-gate pre-registration portal. Runtime Application Protection blocks; SOC investigates.",
  },
];

// ---------------------------------------------------------------------------
// Deterministic noise
// ---------------------------------------------------------------------------
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // murmur3 fmix32 avalanche so near-identical keys spread across [0, 1)
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};

/** smooth noise in [-1, 1] for a seed at time t (minutes) */
export const noise = (seed: string, tMin: number) => {
  const p = hash(seed) * 100;
  return (
    0.5 * Math.sin(tMin / 7.3 + p) +
    0.3 * Math.sin(tMin / 2.9 + p * 1.7) +
    0.2 * Math.sin(tMin / 17.1 + p * 0.3)
  );
};
/** per-minute jitter in [0, 1) */
export const jitter = (seed: string, tMin: number) => hash(`${seed}:${Math.floor(tMin)}`);

export const minutes = (ms: number) => ms / 60000;

/** Malaysia time (UTC+8) hour as fractional number */
export const mytHour = (ms: number) => ((ms / 3600000 + 8) % 24 + 24) % 24;

/** passenger traffic profile 0.25..1 (KLIA morning and evening banks) */
export const traffic = (ms: number) => {
  const h = mytHour(ms);
  const bank = (c: number, w: number) => Math.exp(-((h - c) ** 2) / (2 * w * w));
  return Math.min(1, 0.25 + 0.75 * Math.max(bank(8.5, 2.2), 0.9 * bank(20.5, 2.5), 0.55 * bank(14, 2)));
};

/** scenario intensity: ramps 0→1 over ~6 min after activation */
export type ActiveScenarios = Partial<Record<ScenarioId, number>>; // id → activation epoch ms
export const intensity = (sc: ActiveScenarios, id: ScenarioId, now: number) => {
  const at = sc[id];
  if (at === undefined) return 0;
  return Math.max(0, Math.min(1, (now - at) / 360000 + 0.35));
};

export const healthOf = (v: number, warn: number, crit: number, higherIsWorse = true): Health => {
  if (higherIsWorse) return v >= crit ? "crit" : v >= warn ? "warn" : "ok";
  return v <= crit ? "crit" : v <= warn ? "warn" : "ok";
};
export const worst = (...h: Health[]): Health => (h.includes("crit") ? "crit" : h.includes("warn") ? "warn" : "ok");

/** sample a function into a series of points ending at `now` */
export const sample = (fn: (ms: number) => number, now: number, points = 60, stepMin = 1) =>
  Array.from({ length: points }, (_, i) => {
    const t = now - (points - 1 - i) * stepMin * 60000;
    return { t, v: fn(t) };
  });

// ---------------------------------------------------------------------------
// 1. Passenger journey (IT)
// ---------------------------------------------------------------------------
export type Stage = {
  id: string;
  name: string;
  where: string;
  systems: string[];
  queue: number;
  waitMin: number;
  slaMin: number;
  perHour: number;
  successPct: number;
  latencyMs: number;
  health: Health;
};

export const journey = (now: number, sc: ActiveScenarios): Stage[] => {
  const t = minutes(now);
  const tr = traffic(now);
  const dcs = intensity(sc, "dcs-latency", now);
  const sbd = intensity(sc, "sita-bagdrop", now);
  const jam = intensity(sc, "bhs-sorter-jam", now);
  const gate = intensity(sc, "autogate-outage", now);
  const net = intensity(sc, "network-core", now);
  const gas = intensity(sc, "gas-feed", now);
  const mk = (
    id: string,
    name: string,
    where: string,
    systems: string[],
    base: { q: number; wait: number; sla: number; ph: number; lat: number; ok: number },
    hit: { q?: number; wait?: number; lat?: number; ok?: number; ph?: number },
  ): Stage => {
    const n = noise(id, t);
    const queue = Math.max(0, Math.round(base.q * tr * (1 + 0.25 * n) + (hit.q ?? 0)));
    const waitMin = Math.max(0.5, base.wait * (0.6 + tr * 0.6) * (1 + 0.2 * n) + (hit.wait ?? 0));
    const perHour = Math.max(0, Math.round(base.ph * tr * (1 + 0.1 * n) * (1 - (hit.ph ?? 0))));
    const latencyMs = Math.max(20, base.lat * (1 + 0.15 * n) + (hit.lat ?? 0));
    const successPct = Math.min(100, base.ok - 0.3 * Math.abs(n) - (hit.ok ?? 0));
    const health = worst(healthOf(waitMin / base.sla, 0.8, 1.15), healthOf(successPct, 98.5, 95, false), healthOf(latencyMs / base.lat, 2, 4));
    return { id, name, where, systems, queue, waitMin, slaMin: base.sla, perHour, successPct, latencyMs, health };
  };
  return [
    mk("checkin", "Check-in", "MTB L5 · Rows A–M", ["Amadeus Altéa DCS", "Amadeus kiosk & web check-in", "CUPPS counters"],
      { q: 420, wait: 9, sla: 15, ph: 3600, lat: 320, ok: 99.6 },
      { q: 650 * dcs + 160 * sbd, wait: 16 * dcs + 4 * sbd, lat: 2600 * dcs, ok: 3.5 * dcs }),
    mk("bagdrop", "Bag drop", "MTB L5 · Self bag drop", ["SITA Bag Drop units", "SITA BagManager (BRS)", "BSM messaging", "BHS induction"],
      { q: 210, wait: 6, sla: 10, ph: 2800, lat: 260, ok: 99.5 },
      { q: 380 * jam + 120 * dcs + 420 * sbd, wait: 12 * jam + 4 * dcs + 14 * sbd, lat: 900 * jam + 2400 * sbd, ok: 4 * jam + 9 * sbd, ph: 0.45 * jam + 0.55 * sbd }),
    mk("security", "Security screening", "MTB L5 · Departure screening", ["CT X-ray lanes", "Body scanners", "Lane mgmt"],
      { q: 180, wait: 7, sla: 12, ph: 3200, lat: 180, ok: 99.8 },
      { q: 60 * net, wait: 2 * net, lat: 300 * net }),
    mk("immigration", "Immigration", "MTB L5 · Departure immigration", ["MyIMMs autogates", "Biometric verify API", "Manual counters"],
      { q: 260, wait: 8, sla: 12, ph: 3000, lat: 410, ok: 99.4 },
      { q: 720 * gate, wait: 22 * gate, lat: 3800 * gate, ok: 11 * gate, ph: 0.35 * gate }),
    mk("aerotrain", "Aerotrain", "MTB ↔ Satellite", ["Aerotrain SCADA", "Platform screen doors", "PIDS"],
      { q: 140, wait: 3, sla: 6, ph: 4200, lat: 90, ok: 99.9 },
      { wait: 1.5 * net, lat: 160 * net }),
    mk("boarding", "Boarding", "Contact Pier A/B/G/H · Satellite C", ["Boarding gate readers", "Gate Allocation System", "FIDS / GIDS", "Gate Wi-Fi"],
      { q: 95, wait: 4, sla: 8, ph: 2600, lat: 220, ok: 99.7 },
      { q: 70 * net + 60 * gas, wait: 5 * net + 4 * gas, lat: 1200 * net + 300 * gas, ok: 5 * net + 1.5 * gas }),
  ];
};

/** counter row × hour heatmap (wait minutes) for check-in rows A..M */
export const CHECKIN_ROWS = "ABCDEFGHJKLM".split("");
export const rowHeat = (now: number, sc: ActiveScenarios) => {
  const dcs = intensity(sc, "dcs-latency", now);
  return CHECKIN_ROWS.map((row, ri) =>
    Array.from({ length: 12 }, (_, hi) => {
      const t = now - (11 - hi) * 3600000;
      const base = 4 + 14 * traffic(t) * (0.7 + 0.4 * hash(row));
      const hitRow = ri >= 2 && ri <= 7 ? 1 : 0.2;
      return Math.max(1, base + 5 * noise(row, minutes(t)) + (hi >= 10 ? 22 * dcs * hitRow : 0));
    }),
  );
};

export const AIRLINES = [
  { code: "MH", name: "Malaysia Airlines", share: 0.46 },
  { code: "SV", name: "Saudia", share: 0.06 },
  { code: "EK", name: "Emirates", share: 0.07 },
  { code: "QR", name: "Qatar Airways", share: 0.06 },
  { code: "SQ", name: "Singapore Airlines", share: 0.05 },
  { code: "CX", name: "Cathay Pacific", share: 0.05 },
  { code: "JL", name: "Japan Airlines", share: 0.05 },
  { code: "Others", name: "Other carriers", share: 0.2 },
];

/** sample distributed trace of one passenger checking in (waterfall) */
export const passengerTrace = (now: number, sc: ActiveScenarios) => {
  const dcs = intensity(sc, "dcs-latency", now);
  const sbd = intensity(sc, "sita-bagdrop", now);
  const gate = intensity(sc, "autogate-outage", now);
  const d = 1300 * dcs;
  const b = 2400 * sbd;
  return [
    { name: "kiosk-ui · POST /checkin", svc: "Amadeus kiosk", start: 0, dur: 140 + d, depth: 0 },
    { name: "cupps-gateway · /pnr/retrieve", svc: "CUPPS gateway", start: 20, dur: 90 + d, depth: 1 },
    { name: "Amadeus Altéa DCS · PNR lookup (EDIFACT)", svc: "Amadeus Altéa DCS", start: 35, dur: 60 + 1200 * dcs, depth: 2, hot: dcs > 0.3 },
    { name: "Amadeus Altéa DCS · check-in / seat", svc: "Amadeus Altéa DCS", start: 110 + d, dur: 55, depth: 1 },
    { name: "apis-service · APIS submit", svc: "APIS", start: 170 + d, dur: 45, depth: 1 },
    { name: "boarding-pass · issue", svc: "BP service", start: 220 + d, dur: 30, depth: 1 },
    { name: "SITA Bag Drop · tag & weigh", svc: "SITA Bag Drop", start: 260 + d, dur: 80 + b, depth: 0, hot: sbd > 0.3 },
    { name: "SITA BagMessage · BSM to BHS / BagManager", svc: "SITA BagManager", start: 300 + d, dur: 40 + 0.6 * b, depth: 1, hot: sbd > 0.3 },
    { name: "myimms · pre-clear biometric", svc: "MyIMMs verify", start: 360 + d + b, dur: 70 + 3500 * gate, depth: 0, hot: gate > 0.3 },
  ];
};

// ---------------------------------------------------------------------------
// 2. Baggage handling system (OT)
// ---------------------------------------------------------------------------
export type BhsNode = {
  id: string;
  name: string;
  kind: "induction" | "eds" | "sorter" | "store" | "makeup" | "reclaim" | "transfer";
  x: number;
  y: number;
  plc: string;
  protocol: string;
  load: number;
  tempC: number;
  vibration: number;
  health: Health;
  redundancy: string;
};

export const bhs = (now: number, sc: ActiveScenarios) => {
  const t = minutes(now);
  const tr = traffic(now);
  const jam = intensity(sc, "bhs-sorter-jam", now);
  const net = intensity(sc, "network-core", now);
  const node = (
    id: string,
    name: string,
    kind: BhsNode["kind"],
    x: number,
    y: number,
    plc: string,
    protocol: string,
    redundancy: string,
    hit = 0,
  ): BhsNode => {
    const n = noise(id, t);
    const load = Math.min(100, Math.max(5, 35 + 50 * tr + 8 * n + 30 * hit));
    const tempC = 38 + 12 * tr + 3 * n + 42 * hit;
    const vibration = 1.4 + 1.2 * tr + 0.4 * n + 6.5 * hit;
    const health = worst(healthOf(tempC, 62, 75), healthOf(vibration, 4.5, 7.1));
    return { id, name, kind, x, y, plc, protocol, load, tempC, vibration, health, redundancy };
  };
  const nodes: BhsNode[] = [
    node("ci-1", "Check-in collector A–F", "induction", 60, 70, "PLC-CI-01", "PROFINET", "Dual feed", 0.25 * jam),
    node("ci-2", "Check-in collector G–M", "induction", 60, 190, "PLC-CI-02", "PROFINET", "Dual feed"),
    node("sbd", "Self bag drop induction", "induction", 60, 310, "PLC-SBD-01", "PROFINET", "N+1 units", 0.3 * jam),
    node("eds-1", "EDS L1/L2 CT bank 1", "eds", 230, 110, "PLC-EDS-01", "OPC UA", "N+1 CT", 0),
    node("eds-2", "EDS L1/L2 CT bank 2", "eds", 230, 250, "PLC-EDS-02", "OPC UA", "N+1 CT", 0),
    node("s1", "Tilt-tray sorter S1", "sorter", 420, 110, "PLC-SRT-01", "PROFINET / OPC UA", "Twin loop", 0),
    node("s2", "Tilt-tray sorter S2", "sorter", 420, 250, "PLC-SRT-02", "PROFINET / OPC UA", "Twin loop", jam),
    node("ebs", "Early bag store (EBS)", "store", 600, 60, "PLC-EBS-01", "Modbus/TCP", "Crane pair", 0.35 * jam),
    node("mu-1", "Make-up laterals 1–18", "makeup", 600, 180, "PLC-MU-01", "PROFINET", "Re-route", 0.2 * jam),
    node("mu-2", "Make-up laterals 19–36", "makeup", 600, 300, "PLC-MU-02", "PROFINET", "Re-route", 0.4 * jam),
    node("xfer", "Satellite transfer line", "transfer", 780, 120, "PLC-TX-01", "OPC UA", "Single path", 0.6 * net),
    node("recl", "Arrival reclaim belts 1–12", "reclaim", 780, 260, "PLC-RC-01", "PROFINET", "Belt swap"),
  ];
  const n = noise("bhs", t);
  const bagsPerHour = Math.round(5200 * tr * (1 + 0.06 * n) * (1 - 0.42 * jam));
  const sorterAvail = 99.95 - 0.02 * Math.abs(n) - 6.5 * jam;
  const jamsPer1k = 0.6 + 0.2 * Math.abs(n) + 7.5 * jam;
  const missortPct = 0.18 + 0.05 * Math.abs(n) + 1.6 * jam + 0.3 * net;
  const edsPerHour = Math.round(1800 * tr * (1 + 0.05 * n));
  const l3Alarms = Math.round(4 + 3 * Math.abs(n));
  const ebsFill = Math.min(99, 42 + 18 * tr + 45 * jam);
  const misconnectRisk = Math.round(12 * tr + 140 * jam + 20 * net);
  const resilience = Math.round(Math.max(30, 96 - 2 * Math.abs(n) - 38 * jam - 8 * net));
  return { nodes, bagsPerHour, sorterAvail, jamsPer1k, missortPct, edsPerHour, l3Alarms, ebsFill, misconnectRisk, resilience };
};

export const BHS_LINKS: [string, string][] = [
  ["ci-1", "eds-1"],
  ["ci-2", "eds-1"],
  ["ci-2", "eds-2"],
  ["sbd", "eds-2"],
  ["eds-1", "s1"],
  ["eds-2", "s2"],
  ["s1", "s2"],
  ["s1", "ebs"],
  ["s1", "mu-1"],
  ["s2", "mu-1"],
  ["s2", "mu-2"],
  ["ebs", "mu-1"],
  ["s1", "xfer"],
  ["s2", "recl"],
];

export const bhsAlarms = (now: number, sc: ActiveScenarios) => {
  const jam = intensity(sc, "bhs-sorter-jam", now);
  const net = intensity(sc, "network-core", now);
  const base = [
    { sev: "info", src: "PLC-EDS-01", msg: "CT scanner 3 calibration complete" },
    { sev: "warn", src: "PLC-MU-01", msg: "Lateral 7 photo-eye dirty, cleaning scheduled" },
    { sev: "info", src: "PLC-EBS-01", msg: "Crane B maintenance window closed" },
    { sev: "info", src: "SCADA", msg: "Shift handover: 0 open work orders" },
  ];
  const extra = [];
  if (jam > 0) {
    extra.push(
      { sev: "crit", src: "PLC-SRT-02", msg: `S2 drive motor M14 over-temperature ${Math.round(80 + 15 * jam)} °C, VFD trip` },
      { sev: "crit", src: "PLC-SRT-02", msg: "S2 tray jam at induct 4, loop stopped" },
      { sev: "warn", src: "PLC-EBS-01", msg: `EBS fill ${Math.round(60 + 35 * jam)} %, re-routing to S1` },
      { sev: "warn", src: "PLC-MU-02", msg: "Laterals 19–36 starving, bags rerouted via S1" },
    );
  }
  if (net > 0) extra.push({ sev: "warn", src: "PLC-TX-01", msg: "OPC UA session timeouts to satellite transfer line" });
  return [...extra, ...base].map((a, i) => ({ ...a, at: now - i * 137000 - (a.sev === "crit" ? 0 : 60000) }));
};

// ---------------------------------------------------------------------------
// 3. Airport systems (AIOps) and network
// ---------------------------------------------------------------------------
export type AirportSystem = {
  id: string;
  name: string;
  domain: "Passenger" | "Airside" | "Baggage" | "Security" | "Infrastructure" | "Commercial";
  tier: 1 | 2 | 3;
  availability: number;
  rtMs: number;
  errPct: number;
  health: Health;
};

export const systems = (now: number, sc: ActiveScenarios): AirportSystem[] => {
  const t = minutes(now);
  const dcs = intensity(sc, "dcs-latency", now);
  const jam = intensity(sc, "bhs-sorter-jam", now);
  const gate = intensity(sc, "autogate-outage", now);
  const net = intensity(sc, "network-core", now);
  const cyb = intensity(sc, "cyber-attack", now);
  const sbd = intensity(sc, "sita-bagdrop", now);
  const gas = intensity(sc, "gas-feed", now);
  const s = (
    id: string,
    name: string,
    domain: AirportSystem["domain"],
    tier: 1 | 2 | 3,
    rt: number,
    hit: { rt?: number; err?: number; av?: number } = {},
  ): AirportSystem => {
    const n = noise(id, t);
    const rtMs = rt * (1 + 0.15 * n) + (hit.rt ?? 0);
    const errPct = Math.max(0, 0.15 + 0.1 * n + (hit.err ?? 0));
    const availability = Math.min(100, 99.98 - 0.01 * Math.abs(n) - (hit.av ?? 0));
    const health = worst(healthOf(errPct, 1, 4), healthOf(rtMs / rt, 2, 4), healthOf(availability, 99.5, 98, false));
    return { id, name, domain, tier, availability, rtMs, errPct, health };
  };
  return [
    s("dcs", "Amadeus Altéa DCS (check-in)", "Passenger", 1, 280, { rt: 2400 * dcs, err: 2.5 * dcs, av: 0.4 * dcs }),
    s("cupps", "CUPPS / Common-use platform", "Passenger", 1, 190, { rt: 900 * dcs, err: 1.2 * dcs }),
    s("sbd", "SITA Bag Drop", "Baggage", 1, 210, { rt: 2200 * sbd, err: 8 * sbd, av: 1.8 * sbd }),
    s("myimms", "MyIMMs biometric autogates", "Security", 1, 380, { rt: 3600 * gate, err: 9 * gate, av: 2.2 * gate }),
    s("aodb", "AODB (airport operational DB)", "Airside", 1, 120, { rt: 200 * gas }),
    s("acdm", "A-CDM platform", "Airside", 1, 210, { rt: 180 * net }),
    s("fids", "FIDS / GIDS displays", "Passenger", 2, 95, { rt: 500 * net, err: 3 * net, av: 1.6 * net }),
    s("brs", "SITA BagManager (BRS)", "Baggage", 1, 160, { rt: 400 * jam + 600 * sbd, err: 0.8 * jam + 2.2 * sbd }),
    s("bhs-scada", "BHS SCADA / HMI", "Baggage", 1, 70, { rt: 120 * jam, err: 1.4 * jam, av: 0.6 * jam }),
    s("gas", "Gate Allocation System (GAS)", "Airside", 1, 150, { rt: 900 * gas, err: 3.5 * gas, av: 0.9 * gas }),
    s("aerotrain", "Aerotrain SCADA", "Infrastructure", 1, 60, { rt: 90 * net }),
    s("wifi", "Passenger Wi-Fi", "Infrastructure", 3, 45, { rt: 260 * net, err: 4 * net, av: 1.1 * net }),
    s("portal", "e-Gate pre-registration portal", "Security", 2, 240, { rt: 380 * cyb, err: 1.8 * cyb }),
    s("cctv", "CCTV / VMS", "Security", 1, 85, { rt: 80 * net }),
    s("bms", "Building mgmt (BMS / HVAC)", "Infrastructure", 2, 110),
    s("pay", "Retail & parking payments", "Commercial", 3, 210),
    s("app", "MY Airports app API", "Commercial", 3, 260, { rt: 140 * cyb }),
  ];
};

export type NetLink = { from: string; to: string; label: string; util: number; lossPct: number; latencyMs: number; health: Health };
export const NET_NODES = [
  { id: "inet", name: "Internet / ISP", x: 80, y: 60, kind: "cloud" },
  { id: "sita", name: "SITA WAN", x: 80, y: 200, kind: "cloud" },
  { id: "fw", name: "NGFW cluster", x: 250, y: 130, kind: "fw" },
  { id: "core", name: "Core DC-1 (MTB)", x: 430, y: 130, kind: "core" },
  { id: "dr", name: "Core DC-2 (DR)", x: 430, y: 280, kind: "core" },
  { id: "mtb", name: "MTB distribution", x: 620, y: 50, kind: "dist" },
  { id: "pier", name: "Contact Pier dist.", x: 620, y: 150, kind: "dist" },
  { id: "sat", name: "Satellite dist.", x: 620, y: 250, kind: "dist" },
  { id: "ot", name: "OT DMZ (BHS/Aerotrain)", x: 620, y: 340, kind: "ot" },
  { id: "tower", name: "ATC Tower", x: 250, y: 300, kind: "dist" },
] as const;

export const network = (now: number, sc: ActiveScenarios) => {
  const t = minutes(now);
  const tr = traffic(now);
  const net = intensity(sc, "network-core", now);
  const cyb = intensity(sc, "cyber-attack", now);
  const l = (from: string, to: string, label: string, base: number, hit: { util?: number; loss?: number; lat?: number } = {}): NetLink => {
    const n = noise(from + to, t);
    const util = Math.min(99, base * (0.5 + 0.6 * tr) + 6 * n + (hit.util ?? 0));
    const lossPct = Math.max(0, 0.01 + 0.01 * n + (hit.loss ?? 0));
    const latencyMs = 0.6 + 0.4 * Math.abs(n) + (hit.lat ?? 0);
    return { from, to, label, util, lossPct, latencyMs, health: worst(healthOf(util, 75, 90), healthOf(lossPct, 0.5, 2)) };
  };
  const links = [
    l("inet", "fw", "2×10G", 48, { util: 35 * cyb }),
    l("sita", "fw", "2×1G MPLS", 41),
    l("fw", "core", "4×40G", 36, { util: 12 * cyb }),
    l("core", "dr", "DWDM 100G", 22),
    l("core", "mtb", "2×40G", 55),
    l("core", "pier", "2×40G", 47),
    l("core", "sat", "2×40G fibre", 51, { loss: 6.5 * net, lat: 18 * net, util: 20 * net }),
    l("core", "ot", "2×10G (IEC 62443 zone)", 28),
    l("dr", "sat", "10G backup", 8, { util: 55 * net }),
    l("core", "tower", "2×10G", 19),
  ];
  const wifi = ["MTB L5 Departure", "MTB L3 Arrival", "Contact Pier A/B", "Contact Pier G/H", "Satellite C1–C17", "Satellite C21–C39"].map((z, i) => {
    const n = noise(z, t);
    const hit = i >= 4 ? net : 0;
    const clients = Math.round((1400 + 900 * hash(z)) * tr * (1 + 0.1 * n));
    const apUp = Math.round(100 - 1.5 * Math.abs(n) - 22 * hit);
    const rssi = -58 - 4 * Math.abs(n) - 14 * hit;
    return { zone: z, clients, apUp, rssi, health: worst(healthOf(apUp, 95, 85, false), healthOf(-rssi, 70, 78)) };
  });
  const flows = [
    { app: "SITA DCS (EDIFACT)", mbps: 180 + 60 * tr },
    { app: "CCTV streams", mbps: 2400 + 300 * noise("cctv", t) },
    { app: "Passenger Wi-Fi", mbps: 3100 * tr + 200 },
    { app: "BHS OPC UA / PROFINET", mbps: 95 + 20 * tr },
    { app: "AODB / A-CDM APIs", mbps: 140 + 40 * tr },
    { app: "Attack traffic (blocked)", mbps: 900 * cyb },
  ].filter((f) => f.mbps > 1);
  return { links, wifi, flows };
};

// ---------------------------------------------------------------------------
// 4. Predictive health (2-hour forecast)
// ---------------------------------------------------------------------------
export type Forecast = {
  id: string;
  name: string;
  metric: string;
  unit: string;
  threshold: number;
  history: { t: number; v: number }[];
  forecast: { t: number; v: number; lo: number; hi: number }[];
  breachAtMin: number | null;
  probability: number;
  drivers: string[];
  action: string;
};

/** human text for a forecast breach time */
export const breachText = (m: number | null) => (m === null ? "No breach expected" : m === 0 ? "Breached now" : `Breach in ${m} min`);

export const forecasts = (now: number, sc: ActiveScenarios): Forecast[] => {
  const jam = intensity(sc, "bhs-sorter-jam", now);
  const dcs = intensity(sc, "dcs-latency", now);
  const gate = intensity(sc, "autogate-outage", now);
  const net = intensity(sc, "network-core", now);
  const mk = (
    id: string,
    name: string,
    metric: string,
    unit: string,
    threshold: number,
    fn: (ms: number) => number,
    trend: number,
    drivers: string[],
    action: string,
  ): Forecast => {
    const history = sample(fn, now, 36, 5);
    const last = history[history.length - 1].v;
    const fc = Array.from({ length: 24 }, (_, i) => {
      const t = now + (i + 1) * 5 * 60000;
      const v = fn(t) + trend * (i + 1);
      const spread = Math.abs(last) * 0.04 * Math.sqrt(i + 1);
      return { t, v, lo: v - spread, hi: v + spread };
    });
    const idx = fc.findIndex((p) => p.v >= threshold);
    const hiIdx = fc.findIndex((p) => p.hi >= threshold);
    const breachAtMin = last >= threshold ? 0 : idx >= 0 ? (idx + 1) * 5 : null;
    const probability = last >= threshold ? 0.99 : idx >= 0 ? Math.min(0.98, 0.65 + (24 - idx) / 70) : hiIdx >= 0 ? 0.2 + (24 - hiIdx) / 80 : Math.max(0.02, (Math.max(...fc.map((p) => p.hi)) / threshold) * 0.15);
    return { id, name, metric, unit, threshold, history, forecast: fc, breachAtMin, probability, drivers, action };
  };
  const t0 = now;
  const ramp = (ms: number, k: number) => Math.max(0, (ms - t0) / 60000) * k;
  return [
    mk("s2-temp", "Sorter S2 drive motor M14", "Motor temperature", "°C", 75,
      (ms) => 46 + 10 * traffic(ms) + 2 * noise("m14", minutes(ms)) + 30 * jam + ramp(ms, 0.05),
      0.18 + 0.2 * jam,
      ["Bearing vibration up 38 % in 3 h", "Evening bank load +45 %", "Ambient 31 °C in sorter hall"],
      "Shift S2 load to S1 at 19:30, schedule M14 bearing swap in overnight window"),
    mk("dcs-rt", "DCS check-in API", "p95 response time", "ms", 1500,
      (ms) => 380 + 320 * traffic(ms) + 40 * noise("dcsrt", minutes(ms)) + 2200 * dcs,
      6 + 20 * dcs,
      ["Connection-pool saturation trend", "Evening bank 20:00–22:00", "EDIFACT queue depth rising"],
      "Scale CUPPS gateway pool +4 pods before 19:45 (Workflow: scale-cupps)"),
    mk("ebs-fill", "Early bag store", "Fill level", "%", 90,
      (ms) => 42 + 22 * traffic(ms) + 3 * noise("ebs", minutes(ms)) + 40 * jam,
      0.25 + 0.4 * jam,
      ["Long-haul bank pre-drop at 21:00", "Crane B duty cycle 87 %"],
      "Release early bags for EK/QR banks 15 min earlier"),
    mk("imms-err", "MyIMMs biometric verify", "Error rate", "%", 2,
      (ms) => 0.3 + 0.2 * noise("imms", minutes(ms)) + 9 * gate,
      0.012 + 0.05 * gate,
      ["Certificate expiry in 3 h on verify-api-2", "Error budget burn ×3.1"],
      "Rotate TLS certificate on verify-api-2 now (Workflow: cert-rotate)"),
    mk("sat-link", "Core ↔ Satellite fibre", "Link utilisation", "%", 85,
      (ms) => 38 + 30 * traffic(ms) + 4 * noise("satlink", minutes(ms)) + 25 * net,
      0.12 + 0.3 * net,
      ["CCTV 4K upgrade rollout", "Wi-Fi client growth at C-gates"],
      "Enable QoS policy for CCTV and shift backup to DR path"),
    mk("gas-lag", "Gate Allocation feed", "AODB → GAS consumer lag", "s", 60,
      (ms) => 4 + 3 * traffic(ms) + 1.5 * noise("gaslag", minutes(ms)) + 180 * intensity(sc, "gas-feed", ms),
      0.15 + 3 * intensity(sc, "gas-feed", now),
      ["Arrival bank 20:00 (+38 movements/h)", "Kafka partition skew on gas-ingest-3"],
      "Restart gas-ingest consumer group and freeze non-critical gate changes (Workflow: gas-freeze)"),
    mk("aodb-cpu", "AODB database host", "CPU", "%", 90,
      (ms) => 42 + 15 * traffic(ms) + 3 * noise("aodbcpu", minutes(ms)),
      0.05,
      ["Nightly schedule import at 02:00"],
      "No action needed: within capacity"),
  ];
};

// ---------------------------------------------------------------------------
// 5. 3D map hotspots
// ---------------------------------------------------------------------------
export type Hotspot = {
  id: string;
  name: string;
  area: string;
  domain: "IT" | "OT" | "Network" | "Security" | "Infra";
  pos: [number, number, number];
  health: Health;
  metric: string;
  problem: { title: string; rootCause: string; impact: string; entities: string[]; events: string[] };
};

export const hotspots = (now: number, sc: ActiveScenarios): Hotspot[] => {
  const st = Object.fromEntries(journey(now, sc).map((s) => [s.id, s]));
  const b = bhs(now, sc);
  const sys = Object.fromEntries(systems(now, sc).map((s) => [s.id, s]));
  const nw = network(now, sc);
  const satLink = nw.links.find((l) => l.to === "sat");
  const cyb = intensity(sc, "cyber-attack", now);
  const s2 = b.nodes.find((n) => n.id === "s2");
  const gasModel = gates(now, sc);
  const f = (v: number, d = 0) => v.toFixed(d);
  return [
    {
      id: "checkin", name: "Check-in Rows A–M", area: "MTB Level 5", domain: "IT", pos: [-14, 12, 62], health: st.checkin.health,
      metric: `${f(st.checkin.waitMin)} min wait · ${f(st.checkin.latencyMs)} ms DCS`,
      problem: { title: "Response time degradation on Amadeus Altéa DCS check-in", rootCause: "Connection pool exhaustion on cupps-gateway (pod cupps-gw-7) after EDIFACT retry storm towards Amadeus Altéa DCS", impact: `${Math.round(st.checkin.queue)} passengers queued at rows C–H; 23 flights in check-in window`, entities: ["cupps-gateway", "Amadeus Altéa DCS PNR lookup", "Amadeus kiosks rows C–H"], events: ["Response time > 2 s baseline", "Failure rate +3.1 %", "Thread pool saturated"] },
    },
    {
      id: "bagdrop", name: "Self Bag Drop", area: "MTB Level 5", domain: "IT", pos: [14, 12, 62], health: st.bagdrop.health,
      metric: `${f(st.bagdrop.queue)} in queue · ${f(st.bagdrop.successPct, 1)} % success`,
      problem: intensity(sc, "sita-bagdrop", now) > 0
        ? { title: "Failure rate increase on SITA Bag Drop tag service", rootCause: "SITA bag drop gateway lost its BSM message queue connection (TLS session resets on sita-bsm-gw-2)", impact: "Bag drop units 1–24 rejecting bags; passengers diverted to counters; BagManager receiving late BSMs", entities: ["SITA Bag Drop units 1–24", "sita-bsm-gw-2", "SITA BagManager"], events: ["HTTP 503 on /bagtag", "BSM queue depth > 2k", "Bag drop reject rate 9 %"] }
        : { title: "Bag-drop induction rejects rising", rootCause: "Downstream sorter S2 stopped; induction belts back-pressure into SITA Bag Drop units 4–12", impact: "Bag-drop throughput −45 %, passengers redirected to counters", entities: ["SITA Bag Drop units 4–12", "PLC-SBD-01", "SITA BagManager"], events: ["Induction blocked", "Bag drop reject rate 6 %"] },
    },
    {
      id: "security", name: "Departure Screening", area: "MTB Level 5", domain: "IT", pos: [0, 12, 50], health: st.security.health,
      metric: `${f(st.security.waitMin)} min wait`,
      problem: { title: "Lane management sync delay", rootCause: "Lane controller heartbeats delayed by core network jitter", impact: "2 CT lanes showing stale status", entities: ["Lane mgmt service", "CT lanes 3, 7"], events: ["Heartbeat latency > 500 ms"] },
    },
    {
      id: "immigration", name: "Departure Immigration", area: "MTB Level 5 airside", domain: "IT", pos: [0, 10, 40], health: st.immigration.health,
      metric: `${f(st.immigration.waitMin)} min wait · ${f(st.immigration.successPct, 1)} % autogate OK`,
      problem: { title: "Failure rate increase on biometric verification service", rootCause: "TLS handshake failures on verify-api-2 (certificate chain) cause autogates to fall back to manual", impact: `Immigration wait ${f(st.immigration.waitMin)} min vs SLA 12 min; 31 autogates degraded`, entities: ["myimms-verify-api", "Autogates D1–D31", "IAM token service"], events: ["HTTP 503 rate 9 %", "Autogate fallback mode"] },
    },
    {
      id: "bhs", name: "BHS Sorter Hall", area: "MTB basement", domain: "OT", pos: [8, 2, 72], health: s2?.health ?? "ok",
      metric: `S2 ${f(s2?.tempC ?? 0)} °C · ${f(b.bagsPerHour)} bags/h`,
      problem: { title: "Tilt-tray sorter S2 stopped: drive over-temperature", rootCause: "Motor M14 bearing wear → vibration 7.8 mm/s (ISO 10816 zone D) → VFD thermal trip", impact: `${b.misconnectRisk} transfer bags at mis-connect risk; EBS fill ${f(b.ebsFill)} %`, entities: ["PLC-SRT-02", "Motor M14", "VFD-14", "BHS SCADA"], events: ["Over-temperature alarm", "Loop stop", "EBS high-level"] },
    },
    {
      id: "eds", name: "EDS Hold Baggage Screening", area: "MTB basement", domain: "OT", pos: [-10, 2, 74], health: "ok",
      metric: `${f(b.edsPerHour)} bags/h screened · ${b.l3Alarms} L3 alarms`,
      problem: { title: "EDS CT scanner 3 image backlog", rootCause: "L3 operator workstation reconnect after network flap", impact: "Screening latency +40 s for 6 minutes", entities: ["CT scanner 3", "L3 OSR workstation"], events: ["Image queue > 30"] },
    },
    {
      id: "aerotrain", name: "Aerotrain Station", area: "MTB ↔ Satellite", domain: "OT", pos: [0, 4, 10], health: st.aerotrain.health,
      metric: `${f(st.aerotrain.waitMin, 1)} min headway`,
      problem: { title: "Aerotrain SCADA telemetry latency", rootCause: "Packet loss on the core-to-satellite link delays SCADA polling", impact: "Platform info displays lagging up to 20 s", entities: ["Aerotrain SCADA", "PIDS"], events: ["Polling timeout"] },
    },
    {
      id: "satellite", name: "Satellite C-Gates", area: "Satellite Building", domain: "Network", pos: [0, 10, -40], health: worst(satLink?.health ?? "ok", st.boarding.health),
      metric: `Link loss ${f(satLink?.lossPct ?? 0, 2)} % · util ${f(satLink?.util ?? 0)} %`,
      problem: { title: "Network packet loss: Core ↔ Satellite distribution", rootCause: "CRC errors on 40G optic port Te1/0/49 of core-sw-02 (degrading SFP)", impact: "FIDS, boarding gate readers and Wi-Fi at C1–C39 degraded", entities: ["core-sw-02 Te1/0/49", "sat-dist-01", "Boarding gate readers C-pier"], events: ["Packet loss 6 %", "Interface CRC errors", "Gate reader timeouts"] },
    },
    {
      id: "pier-ab", name: "Contact Pier A/B (domestic)", area: "Contact Pier", domain: "IT", pos: [-45, 9, 30], health: sys.fids.health,
      metric: `FIDS ${f(sys.fids.availability, 2)} % avail`,
      problem: { title: "FIDS screens not refreshing", rootCause: "FIDS publisher reconnect loop after AODB failover", impact: "48 screens showing stale gate info", entities: ["fids-publisher", "AODB"], events: ["WebSocket reconnects > 100/min"] },
    },
    {
      id: "pier-gh", name: "Contact Pier G/H (international)", area: "Contact Pier", domain: "Network", pos: [45, 9, 30], health: nw.wifi[3].health,
      metric: `${nw.wifi[3].apUp} % APs up · ${nw.wifi[3].clients} clients`,
      problem: { title: "Wi-Fi access point availability drop", rootCause: "PoE switch pier-gh-acc-04 rebooted after firmware fault", impact: "12 APs offline at gates H1–H10", entities: ["pier-gh-acc-04", "AP group H"], events: ["AP down", "PoE budget exceeded"] },
    },
    {
      id: "gas", name: "Gate Allocation · Apron Control", area: "Airside / Contact Pier", domain: "IT", pos: [28, 9, 18], health: sys.gas.health,
      metric: `${f(gasModel.feedLagS)} s feed lag · ${gasModel.conflicts} stand conflicts`,
      problem: { title: "Gate Allocation System: stale stand plan", rootCause: "AODB → GAS message consumer lag (Kafka partition rebalance loop on gas-ingest-3)", impact: `${gasModel.conflicts} stand conflicts, ${gasModel.holding} aircraft holding for a stand, GIDS showing outdated gates`, entities: ["gas-ingest", "Gate Allocation engine", "AODB", "VDGS stand C11"], events: ["Consumer lag > 120 s", "Stand conflict detected", "Gate change storm"] },
    },
    {
      id: "tower", name: "ATC Tower", area: "Airside", domain: "Infra", pos: [60, 30, 0], health: "ok",
      metric: "Radio / AMHS links nominal",
      problem: { title: "AMHS gateway CPU saturation", rootCause: "Log rotation job running in business hours", impact: "No operational impact; flagged for NCII audit trail", entities: ["amhs-gw-01"], events: ["CPU > 90 % for 10 min"] },
    },
    {
      id: "dc", name: "Data Centre DC-1", area: "Landside", domain: "Infra", pos: [-60, 6, 70], health: sys.dcs.health === "crit" ? "warn" : "ok",
      metric: `AODB ${f(sys.aodb.rtMs)} ms · DCS ${f(sys.dcs.rtMs)} ms`,
      problem: { title: "Memory saturation on virtualisation host", rootCause: "VM ballooning on esx-dc1-14 hosting cupps-gateway pods", impact: "Contributes to DCS latency during peak", entities: ["esx-dc1-14", "cupps-gateway"], events: ["Memory > 95 %", "Ballooning active"] },
    },
    {
      id: "soc", name: "Security Operations (SOC)", area: "MTB Level 2", domain: "Security", pos: [-28, 8, 70], health: cyb > 0 ? "crit" : sys.portal.health,
      metric: cyb > 0 ? `${Math.round(1800 * cyb)} attacks blocked / h` : "No active attacks",
      problem: { title: "Code-level attack: JNDI injection on e-Gate portal", rootCause: "Exploit attempts against log4j-core 2.14.1 in egate-registration service; blocked by Runtime Application Protection", impact: "No data exfiltration; NCII incident report window 6 h (Cyber Security Act 2024)", entities: ["egate-registration", "log4j-core 2.14.1"], events: ["Attack blocked", "Vulnerable function in use", "Public exposure"] },
    },
    {
      id: "reclaim", name: "Arrival Baggage Reclaim", area: "MTB Level 3", domain: "OT", pos: [-14, 6, 78], health: b.nodes.find((n) => n.id === "recl")?.health ?? "ok",
      metric: "First bag 11 min · last bag 24 min",
      problem: { title: "Reclaim belt 7 slow start", rootCause: "Belt 7 motor soft-start fault", impact: "MH flight bags moved to belt 8", entities: ["PLC-RC-01", "Belt 7"], events: ["Motor fault"] },
    },
  ];
};

// ---------------------------------------------------------------------------
// 6. Flights (A-CDM) & business impact
// ---------------------------------------------------------------------------
const DEST = ["London LHR", "Dubai DXB", "Doha DOH", "Tokyo NRT", "Sydney SYD", "Jeddah JED", "Hong Kong HKG", "Singapore SIN", "Kota Kinabalu BKI", "Kuching KCH", "Penang PEN", "Delhi DEL", "Paris CDG", "Seoul ICN", "Bangkok BKK", "Melbourne MEL"];
export const flights = (now: number, sc: ActiveScenarios) => {
  const jam = intensity(sc, "bhs-sorter-jam", now);
  const dcs = intensity(sc, "dcs-latency", now);
  const gate = intensity(sc, "autogate-outage", now);
  const net = intensity(sc, "network-core", now);
  const sbd = intensity(sc, "sita-bagdrop", now);
  const gas = intensity(sc, "gas-feed", now);
  const slot = Math.floor(now / (10 * 60000));
  return Array.from({ length: 14 }, (_, i) => {
    const k = slot + i;
    const r = hash(`f${k}`);
    const al = AIRLINES[Math.floor(hash(`a${k}`) * AIRLINES.length)];
    const code = al.code === "Others" ? ["TK", "KE", "BA", "NH"][k % 4] : al.code;
    const dest = DEST[Math.floor(r * DEST.length)];
    const intl = !/BKI|KCH|PEN/.test(dest);
    const pier = intl ? (r > 0.45 ? "C" : r > 0.2 ? "H" : "G") : r > 0.5 ? "A" : "B";
    const gateNo = `${pier}${1 + Math.floor(hash(`g${k}`) * (pier === "C" ? 37 : 10))}`;
    const std = (k * 10 + 25) * 60000;
    const pax = Math.round(140 + 320 * hash(`p${k}`));
    const soon = i < 9 ? 1 : 0.45;
    const itRisk = Math.min(
      1,
      0.6 * dcs * (i < 8 ? 1 : 0.4) +
        0.55 * jam * (intl ? 1 : 0.3) * soon +
        0.5 * sbd * (i < 8 ? 1 : 0.3) +
        0.6 * gate * (intl ? 1 : 0) * soon +
        0.55 * gas * (pier === "C" || pier === "H" ? 1 : 0.35) * soon +
        0.7 * net * (pier === "C" ? 1 : 0.1),
    );
    const delay = Math.round(itRisk * 35 * (0.5 + hash(`d${k}`)));
    const status = i < 2 ? "Boarding" : i < 4 ? "Gate open" : delay > 15 ? "Delayed" : "On time";
    const cause =
      itRisk > 0.3
        ? jam > 0 && intl
          ? "Baggage (BHS S2)"
          : sbd > 0 && i < 8
            ? "Bag drop (SITA)"
            : gate > 0 && intl
              ? "Immigration autogates"
              : gas > 0 && (pier === "C" || pier === "H")
                ? "Gate allocation (GAS)"
                : net > 0 && pier === "C"
                  ? "Gate readers / network"
                  : "Check-in (Amadeus DCS)"
        : "";
    return { flight: `${code} ${100 + Math.floor(hash(`n${k}`) * 899)}`, airline: al.name, dest, gate: gateNo, std, pax, delay, status: delay > 15 && i >= 2 ? "Delayed" : status, itRisk, cause };
  });
};

/** business impact roll-up in MYR */
export const impact = (now: number, sc: ActiveScenarios) => {
  const fl = flights(now, sc);
  const atRisk = fl.filter((f) => f.itRisk > 0.3);
  const paxAffected = atRisk.reduce((a, f) => a + f.pax, 0);
  const delayMin = fl.reduce((a, f) => a + f.delay, 0);
  // ~MYR 420 per delay-minute per flight (crew, fuel, slot) + MYR 650 per mis-connected bag
  const b = bhs(now, sc);
  const costMyr = delayMin * 420 * 1.0 + b.misconnectRisk * 650;
  const otp = (100 * fl.filter((f) => f.delay <= 15).length) / fl.length;
  return { flights: fl.length, atRisk: atRisk.length, paxAffected, delayMin, costMyr, otp };
};

/** headline KPIs */
export const headline = (now: number, sc: ActiveScenarios) => {
  const h = mytHour(now);
  const dayPax = Math.round(
    Array.from({ length: Math.floor(h) + 1 }, (_, i) => 3600 * traffic(now - (h - i) * 3600000)).reduce((a, b) => a + b, 0) * 1.05,
  );
  const st = journey(now, sc);
  const b = bhs(now, sc);
  const sys = systems(now, sc);
  const avail = sys.reduce((a, s) => a + s.availability, 0) / sys.length;
  const imp = impact(now, sc);
  const e2e = st.reduce((a, s) => a + s.waitMin, 0);
  return { dayPax, e2eMin: e2e, bagsPerHour: b.bagsPerHour, sorterAvail: b.sorterAvail, avail, otp: imp.otp, costMyr: imp.costMyr, resilience: b.resilience };
};

// ---------------------------------------------------------------------------
// 7. Passenger processing services (Amadeus check-in, SITA bag drop & baggage)
// ---------------------------------------------------------------------------
export type PpsService = {
  id: string;
  name: string;
  vendor: "Amadeus" | "SITA" | "Airport";
  stage: "Check-in" | "Bag drop" | "Baggage" | "Boarding";
  role: string;
  touchpoints: string;
  txPerMin: number;
  rtMs: number;
  errPct: number;
  availability: number;
  health: Health;
};

export const VENDOR_COLOR: Record<PpsService["vendor"], string> = { Amadeus: "#60a5fa", SITA: "#f472b6", Airport: "#a78bfa" };

export const ppsServices = (now: number, sc: ActiveScenarios): PpsService[] => {
  const t = minutes(now);
  const tr = traffic(now);
  const dcs = intensity(sc, "dcs-latency", now);
  const sbd = intensity(sc, "sita-bagdrop", now);
  const jam = intensity(sc, "bhs-sorter-jam", now);
  const net = intensity(sc, "network-core", now);
  const svc = (
    id: string,
    name: string,
    vendor: PpsService["vendor"],
    stage: PpsService["stage"],
    role: string,
    touchpoints: string,
    tpm: number,
    rt: number,
    hit: { rt?: number; err?: number; av?: number; tx?: number } = {},
  ): PpsService => {
    const n = noise(id, t);
    const rtMs = rt * (1 + 0.12 * n) + (hit.rt ?? 0);
    const errPct = Math.max(0, 0.12 + 0.08 * n + (hit.err ?? 0));
    const availability = Math.min(100, 99.99 - 0.01 * Math.abs(n) - (hit.av ?? 0));
    const txPerMin = Math.round(tpm * tr * (1 + 0.08 * n) * (1 - (hit.tx ?? 0)));
    const health = worst(healthOf(errPct, 1, 4), healthOf(rtMs / rt, 2, 4), healthOf(availability, 99.5, 98, false));
    return { id, name, vendor, stage, role, touchpoints, txPerMin, rtMs, errPct, availability, health };
  };
  return [
    svc("am-cm", "Amadeus Altéa DCS · Customer Mgmt", "Amadeus", "Check-in", "PNR retrieve, check-in, seat, APIS", "Counters A–M, kiosks, web, mobile", 420, 280, { rt: 2400 * dcs, err: 2.5 * dcs, av: 0.4 * dcs }),
    svc("am-fm", "Amadeus Altéa DCS · Flight Mgmt", "Amadeus", "Check-in", "Flight open/close, load control, standby", "Load control office", 60, 190, { rt: 700 * dcs }),
    svc("am-kiosk", "Amadeus kiosk check-in", "Amadeus", "Check-in", "Self-service check-in & bag tag print", "120 kiosks, MTB L5", 180, 340, { rt: 1900 * dcs, err: 1.5 * dcs }),
    svc("am-web", "Amadeus web & mobile check-in API", "Amadeus", "Check-in", "Online check-in, digital boarding pass", "Airline apps & web", 260, 230, { rt: 1300 * dcs, err: 1.2 * dcs }),
    svc("cupps", "CUPPS common-use platform", "Airport", "Check-in", "Shared workstations & peripherals for airlines", "Counters, gates", 300, 150, { rt: 600 * dcs + 120 * net }),
    svc("sita-sbd", "SITA Bag Drop", "SITA", "Bag drop", "Self bag drop: tag read, weigh, inject to BHS", "48 bag drop units, MTB L5", 95, 210, { rt: 2200 * sbd + 300 * jam, err: 8 * sbd + 1.5 * jam, av: 1.8 * sbd, tx: 0.55 * sbd + 0.4 * jam }),
    svc("sita-bsm", "SITA BagMessage (BSM / Type B)", "SITA", "Bag drop", "Baggage source messages DCS → BHS / BRS", "Message broker", 140, 60, { rt: 1800 * sbd, err: 4 * sbd }),
    svc("sita-bm", "SITA BagManager (BRS)", "SITA", "Baggage", "Bag reconciliation & loading lists", "Make-up, ramp handhelds", 110, 160, { rt: 600 * sbd + 400 * jam, err: 2.2 * sbd + 0.8 * jam }),
    svc("sita-wt", "SITA WorldTracer", "SITA", "Baggage", "Mishandled bag tracing", "Lost & found, airline offices", 8, 320, { err: 0.3 * jam }),
    svc("bgr", "Boarding gate readers", "Airport", "Boarding", "Boarding pass scan, reconcile with DCS", "Gates A/B/G/H/C", 160, 180, { rt: 1100 * net + 400 * dcs, err: 4 * net }),
  ];
};

// ---------------------------------------------------------------------------
// 8. Gate Allocation System (GAS) & aircraft journey
// ---------------------------------------------------------------------------
export const STANDS = ["A2", "A6", "B4", "B9", "C1", "C5", "C11", "C17", "C23", "C29", "C35", "G3", "G7", "H2", "H8"];

export type StandBlock = { stand: string; flight: string; from: number; to: number; status: "past" | "on-block" | "planned"; conflict: boolean; type: string };

export const gates = (now: number, sc: ActiveScenarios) => {
  const t = minutes(now);
  const tr = traffic(now);
  const g = intensity(sc, "gas-feed", now);
  const net = intensity(sc, "network-core", now);
  const n = noise("gas", t);
  const feedLagS = Math.max(0.5, 2 + 1.5 * Math.abs(n) + 190 * g);
  const engineMs = 160 * (1 + 0.1 * n) + 900 * g;
  const conflicts = Math.round(7 * g + (jitter("gascf", t / 30) > 0.85 ? 1 : 0));
  const reallocs = Math.round(3 + 2 * Math.abs(n) + 16 * g);
  const occupancy = Math.min(98, 52 + 32 * tr + 3 * n);
  const holding = Math.round(4 * g * (0.5 + tr));
  const vdgsOnline = Math.min(100, 99.2 - 0.4 * Math.abs(n) - 9 * net);
  const gidsSyncS = 1 + Math.abs(n) + 140 * g + 25 * net;
  const stability = Math.max(20, Math.round(97 - 2 * Math.abs(n) - 55 * g - 10 * net));

  const TYPES = ["A330-300", "A350-900", "B737-800", "B777-300ER", "A380-800", "B787-9", "A321neo"];
  const blocks: StandBlock[] = [];
  const w0 = now - 60 * 60000;
  const w1 = now + 180 * 60000;
  STANDS.forEach((stand, si) => {
    const slotLen = 95 * 60000;
    const k0 = Math.floor(w0 / slotLen) - 1;
    for (let k = k0; k * slotLen < w1; k++) {
      const r = hash(`${stand}:${k}`);
      if (r < 0.18) continue; // idle slot
      const from = k * slotLen + Math.round(r * 25) * 60000;
      const to = from + (45 + Math.round(hash(`d${stand}${k}`) * 40)) * 60000;
      if (to < w0 || from > w1) continue;
      const code = ["MH", "MH", "MH", "EK", "QR", "SQ", "CX", "JL", "SV"][Math.floor(hash(`c${stand}${k}`) * 9)];
      blocks.push({
        stand,
        flight: `${code} ${100 + Math.floor(hash(`n${stand}${k}`) * 899)}`,
        from,
        to,
        status: to < now ? "past" : from <= now ? "on-block" : "planned",
        conflict: false,
        type: TYPES[Math.floor(hash(`t${stand}${k}`) * TYPES.length)],
      });
    }
    // conflicts: the stale plan double-books stands
    if (si < conflicts) {
      const from = now + (20 + si * 11) * 60000;
      blocks.push({ stand, flight: `MH ${700 + si * 13}`, from, to: from + 55 * 60000, status: "planned", conflict: true, type: "A330-300" });
    }
  });

  const phases = [
    { id: "approach", name: "Approach", sys: "A-CDM · ELDT", count: Math.round(5 + 6 * tr), avgMin: 12 + 2 * n, health: "ok" as Health },
    { id: "landing", name: "Landing", sys: "ATC / A-SMGCS", count: Math.round(1 + 2 * tr), avgMin: 2, health: "ok" as Health },
    {
      id: "taxi",
      name: "Taxi-in",
      sys: "GAS stand assignment",
      count: Math.round(2 + 3 * tr + holding),
      avgMin: 6 + 1.2 * n + 14 * g,
      health: healthOf(6 + 14 * g, 10, 16),
    },
    { id: "onblock", name: "On-block", sys: "VDGS docking · PBB", count: Math.round(3 + 2 * tr), avgMin: 3 + 0.5 * n + 4 * net, health: worst(healthOf(vdgsOnline, 97, 92, false), healthOf(g, 0.5, 2)) },
    { id: "turn", name: "Turnaround", sys: "A-CDM · TOBT / ground handling", count: Math.round(28 + 14 * tr), avgMin: 58 + 4 * n + 9 * g, health: healthOf(9 * g, 4, 8) },
    { id: "offblock", name: "Off-block", sys: "A-CDM · TSAT / AOBT", count: Math.round(2 + 3 * tr), avgMin: 4 + n, health: healthOf(g, 0.6, 2) },
    { id: "takeoff", name: "Take-off", sys: "ATC · ATOT", count: Math.round(1 + 2 * tr), avgMin: 9 + 1.5 * n, health: "ok" as Health },
  ].map((p) => ({ ...p, avgMin: Math.max(1, p.avgMin) }));

  const services = [
    { name: "Gate Allocation engine", role: "Stand & gate planning, conflict detection", rtMs: engineMs, health: healthOf(engineMs, 500, 900) },
    { name: "AODB → GAS feed (Kafka)", role: "Flight schedule & movement updates", rtMs: feedLagS * 1000, health: healthOf(feedLagS, 30, 90) },
    { name: "A-CDM milestones", role: "TOBT, TSAT, ELDT exchange with ATC", rtMs: 210 * (1 + 0.1 * n) + 180 * net, health: healthOf(net, 0.5, 1.5) },
    { name: "VDGS docking guidance", role: "Stand entry guidance (OT, 46 stands)", rtMs: 90 + 400 * net, health: healthOf(vdgsOnline, 97, 92, false) },
    { name: "GIDS / FIDS gate publish", role: "Gate info to passengers and staff", rtMs: gidsSyncS * 1000, health: healthOf(gidsSyncS, 30, 90) },
    { name: "PBB & 400 Hz PLCs", role: "Boarding bridges, ground power (OT)", rtMs: 40 + 3 * Math.abs(n), health: "ok" as Health },
  ];
  return { feedLagS, engineMs, conflicts, reallocs, occupancy, holding, vdgsOnline, gidsSyncS, stability, blocks, phases, services };
};
