import React, { type ReactNode } from "react";
import { sendIntent, openApp } from "@dynatrace-sdk/navigation";
import { ExternalLinkIcon } from "@dynatrace/strato-icons";
import { C } from "./components/ui";

/**
 * Deep links into Dynatrace apps. Intent ids and payloads come from the target
 * apps' manifests in the AppEngine registry of this environment.
 */
export const dt = {
  problem: (eventId: string) =>
    sendIntent({ "event.id": eventId, "event.kind": "DAVIS_PROBLEM" }, { recommendedAppId: "dynatrace.davis.problems", recommendedIntentId: "view-problem" }),
  service: (serviceId: string) =>
    sendIntent({ meId: serviceId }, { recommendedAppId: "dynatrace.services", recommendedIntentId: "view-entity-dt.entity.service" }),
  serviceResponseTime: (serviceId: string) =>
    sendIntent({ "dt.entity.service": serviceId }, { recommendedAppId: "dynatrace.services", recommendedIntentId: "view-service-response-time-analysis" }),
  host: (hostId: string) => sendIntent({ meId: hostId }, { recommendedAppId: "dynatrace.infraops", recommendedIntentId: "view_host" }),
  networkDevices: () => sendIntent({}, { recommendedAppId: "dynatrace.infraops", recommendedIntentId: "view_network_device_list" }),
  networkInterfaces: () => sendIntent({}, { recommendedAppId: "dynatrace.infraops", recommendedIntentId: "view_network_interface_list" }),
  vulnerability: (id: string) =>
    sendIntent({ "vulnerability.id": id }, { recommendedAppId: "dynatrace.security.vulnerabilities", recommendedIntentId: "view_vulnerability_via_vulnerability_id" }),
  askIntelligence: (prompt: string) =>
    sendIntent({ prompt, execute: true }, { recommendedAppId: "dynatrace.davis.copilot", recommendedIntentId: "ask-question" }),
  openProblems: () => openApp("dynatrace.davis.problems"),
  openServices: () => openApp("dynatrace.services"),
  openInfra: () => openApp("dynatrace.infraops"),
  openVulns: () => openApp("dynatrace.security.vulnerabilities"),
  openWorkflows: () => openApp("dynatrace.automations"),
  openNotebooks: () => openApp("dynatrace.notebooks"),
};

export const DtLink = ({ onClick, children, color = C.cyan, title }: { onClick: () => void; children: ReactNode; color?: string; title?: string }) => (
  <button
    type="button"
    title={title}
    className="klia-dtlink"
    onClick={(e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    }}
    style={{ color, borderColor: `${color}66`, background: `${color}14` }}
  >
    {children}
    <ExternalLinkIcon style={{ width: 12, height: 12 }} />
  </button>
);
