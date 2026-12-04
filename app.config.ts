import type { CliOptions } from "dt-app";

/**
 * KLIA Airport Digital Control Tower
 *   npm run deploy   → my.klia.control.tower
 * The environment URL is read from DT_APP_ENVIRONMENT_URL (set in the shell / CI).
 */
const config: CliOptions = {
  environmentUrl: process.env.DT_APP_ENVIRONMENT_URL ?? "",
  app: {
    name: "KLIA Control Tower",
    version: "1.1.0",
    description: "KLIA Airport Digital Control Tower: passenger, baggage OT, AIOps, NCII, 3D map",
    id: "my.klia.control.tower",
    icon: "./ui/assets/klia-logo.svg",
    scopes: [
      { name: "storage:logs:read", comment: "Environment logs" },
      { name: "storage:buckets:read", comment: "Read Grail buckets" },
      { name: "storage:metrics:read", comment: "Service, host and network metrics" },
      { name: "storage:bizevents:read", comment: "Business events" },
      { name: "storage:events:read", comment: "Davis problems (dt.davis.problems)" },
      { name: "storage:entities:read", comment: "Service and host names" },
      { name: "storage:security.events:read", comment: "Runtime vulnerabilities (Dynatrace AppSec)" },
      { name: "davis:analyzers:read", comment: "List Davis analyzers" },
      { name: "davis:analyzers:execute", comment: "Davis forecast analyzer for 2-hour predictive health" },
      { name: "davis-copilot:conversations:execute", comment: "Ask Dynatrace Intelligence to interpret airport health" },
    ],
  },
};

module.exports = config;
