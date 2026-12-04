# KLIA Airport Digital Control Tower

A Dynatrace AppEngine app that gives **Kuala Lumpur International Airport (KLIA) Terminal 1** one "digital control tower" across passenger IT, baggage OT, airport systems, network, NCII security and 2-hour predictive health.

App ID: `my.klia.control.tower` · `https://<env>.apps.dynatrace.com/ui/apps/my.klia.control.tower`

## Views

| View | What it shows | Dynatrace capability |
| --- | --- | --- |
| **Control Tower** | Radar hero, airport status, headline KPIs, live event ticker, seven domain tiles, real Davis problems, incident-scenario switches, top 2-hour forecast risks | One pane of glass, Grail, Davis AI |
| **Passenger Journey** (IT) | Animated kerb-to-gate flow (check-in → bag drop → security → immigration → Aerotrain → boarding), wait vs SLA, throughput, check-in row A–M heatmap, PurePath-style passenger trace (Amadeus Altéa DCS, SITA Bag Drop and BagMessage spans), passenger processing services chain and table, touchpoint health | Distributed tracing, service performance, business observability |
| **Bag Drop & BHS** (IT → OT) | **Passenger processing services**: Amadeus Altéa DCS (customer and flight management), Amadeus kiosk and web/mobile check-in, CUPPS, SITA Bag Drop, SITA BagMessage (BSM), SITA BagManager (BRS), SITA WorldTracer and boarding gate readers, with vendor, throughput, response time, errors and availability, shown as a check-in → bag drop → BSM → BHS → BagManager chain. Then the BHS digital twin (collectors, EDS, tilt-tray sorters, EBS, make-up, transfer, reclaim) with bag flow, ISO 10816 vibration zones, drive temperature, resilience score, redundancy & failover matrix (MTBF/MTTR), SCADA alarm journal | OT telemetry (PROFINET, OPC UA, Modbus/TCP) via extensions & OpenPipeline, IT/OT correlation |
| **Gates & Aircraft** | **Gate Allocation System (GAS)** health and the aircraft journey (approach → landing → taxi → on-block → turnaround → off-block → take-off) with per-phase health, stand allocation Gantt (−1 h to +3 h) with conflicts, engine response time, AODB → GAS feed lag, holding aircraft, re-allocations, plan stability, VDGS, and services (GAS engine, AODB feed, A-CDM, VDGS, GIDS/FIDS publish, PBB / 400 Hz PLCs) | Service performance, Kafka consumer lag, IT/OT correlation |
| **Systems & AIOps** | Honeycomb of the airport systems (incl. Amadeus DCS, SITA Bag Drop, SITA BagManager, GAS), Davis root-cause chains, events → problems noise reduction, **real** problems, services and hosts from the tenant with deep links | Davis AI, Problems / Services / Infrastructure apps |
| **Network** | Live topology (ISP, SITA WAN, NGFW, dual core DC, MTB / Pier / Satellite distribution, OT DMZ, ATC tower), link utilisation & loss, Wi-Fi by zone, NetFlow top apps, **real** host NIC throughput | Network monitoring, NetFlow, SNMP, OneAgent NIC metrics |
| **Security · NCII** | Vulnerabilities by Davis risk (live `security.events`, falls back to labelled sample findings), Runtime Application Protection attacks, posture score, Cyber Security Act 2024 (Act 854) readiness | Dynatrace AppSec (RVA + RAP) |
| **Predictive 2h** | Risk timeline for the next 120 min, **real Davis forecast** (`dt.statistics.GenericForecastAnalyzer`) on the tenant's busiest hosts, twin forecasts with 90 % bands, failure probability, drivers and prescriptive Workflow actions | Davis forecasting, Workflows |
| **3D Airport** | Rotatable three.js model of KLIA T1 (MTB with canopy roof, Contact Pier A/B/G/H, X-shaped Satellite with dome, Aerotrain, runways 14L/32R & 14R/32L with moving aircraft, ATC tower). Health heatmap, pulsing beacons, domain filter, camera presets. Click a hotspot → Davis-style problem card + link to a **real** Davis problem in the tenant | Digital twin + Problems app intent |
| **Flights & Impact** | FIDS-style departures board with IT/OT risk attribution, on-time performance, passengers affected, cost at risk (MYR), A-CDM milestones | Business observability |

Header extras: **Wall mode** (auto-cycles all views every 25 s for the operations-centre screen), active-incident indicator, Malaysia time clock. Every page has **Ask Dynatrace Intelligence**, which sends the current airport snapshot plus real open problems to Davis CoPilot.

## Live vs digital twin

* Badges show the source: **LIVE TENANT** = DQL against this environment (problems, services, hosts, NICs, vulnerabilities, Davis forecasts). **DIGITAL TWIN** = the deterministic KLIA simulator in `ui/app/sim.ts`.
* The simulator is a pure function of wall-clock time and the active scenarios, so every viewer sees the same airport. Traffic follows KLIA's morning and evening banks in Malaysia time.
* To use real airport feeds, replace the functions in `sim.ts` with DQL over your ingested metrics, logs and business events; the pages consume plain objects.

### Incident scenarios
Toggle on the Control Tower page (persisted in the browser). Each ramps up over ~6 minutes and ripples through every view, the 3D map and the flights board:

* `bhs-sorter-jam`: sorter S2 motor M14 bearing wear → VFD trip, EBS fills, transfer bags at risk
* `dcs-latency`: Amadeus Altéa DCS check-in latency (CUPPS gateway pool exhaustion) → check-in queues on rows C–H
* `sita-bagdrop`: SITA Bag Drop gateway errors → tag/inject rejects, BSM backlog, bag drop queues, BagManager reconciliation gaps
* `gas-feed`: AODB → Gate Allocation System feed lag → stand conflicts, aircraft holding at piers C/H, gate changes
* `autogate-outage`: TLS chain error on the biometric verify API → autogates fall back to manual
* `network-core`: degrading SFP on the core ↔ Satellite link → packet loss, FIDS, gate readers, Wi-Fi
* `cyber-attack`: JNDI/SQLi against the e-Gate portal → RAP blocks, NCII notification clock

## Develop & deploy

```bash
npm install
export DT_APP_ENVIRONMENT_URL=https://<env>.apps.dynatrace.com
npm run start     # dev server
npm run lint
npm run build
npm run deploy    # my.klia.control.tower
```

Authentication for deploy uses `DT_APP_PLATFORM_TOKEN` or `DT_APP_OAUTH_CLIENT_ID` / `DT_APP_OAUTH_CLIENT_SECRET` from the environment.

## Layout
```
ui/app/sim.ts                  KLIA digital-twin simulator + scenarios
ui/app/data.ts                 real tenant DQL (problems, services, hosts, NICs, vulnerabilities)
ui/app/links.tsx               intents into Problems, Services, Infra & Ops, Vulnerabilities, Davis CoPilot
ui/app/state.tsx               clock, scenarios, wall mode
ui/app/components/ui.tsx       neon design kit: panels, KPIs, SVG charts, gauges
ui/app/components/widgets.tsx  scenario switches, problem list, Ask Dynatrace Intelligence
ui/app/components/PassengerProcessing.tsx  Amadeus / SITA passenger processing chain and table
ui/app/pages/*                 Overview, Journey, Baggage, Gates, AiOps, Network, Security, Predictive, AirportMap (three.js), Flights
```
