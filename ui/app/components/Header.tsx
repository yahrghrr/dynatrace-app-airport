import React from "react";
import { Link, useLocation } from "react-router-dom";
import { AppHeader } from "@dynatrace/strato-components/layouts";
import {
  HomeIcon,
  GroupIcon,
  BagIcon,
  AiIcon,
  NetworkIcon,
  SecurityIcon,
  AnalyticsIcon,
  AirportFilledIcon,
  AirplaneIcon,
  LocationMarkerIcon,
} from "@dynatrace/strato-icons";
import { useApp } from "../state";
import { C, myt } from "./ui";

export const NAV = [
  { to: "/", label: "Control Tower", icon: <HomeIcon /> },
  { to: "/journey", label: "Journey", icon: <GroupIcon /> },
  { to: "/baggage", label: "Bag Drop & BHS", icon: <BagIcon /> },
  { to: "/gates", label: "Gates", icon: <LocationMarkerIcon /> },
  { to: "/aiops", label: "AIOps", icon: <AiIcon /> },
  { to: "/network", label: "Network", icon: <NetworkIcon /> },
  { to: "/security", label: "Security", icon: <SecurityIcon /> },
  { to: "/predict", label: "Predict 2h", icon: <AnalyticsIcon /> },
  { to: "/map", label: "3D Map", icon: <AirportFilledIcon /> },
  { to: "/flights", label: "Flights", icon: <AirplaneIcon /> },
];

export const Header = () => {
  const { pathname } = useLocation();
  const { now, scenarios, wall, setWall } = useApp();
  const n = Object.keys(scenarios).length;
  return (
    <AppHeader>
      <AppHeader.Navigation>
        <AppHeader.Logo as={Link} to="/" appName="KLIA Control Tower" />
        {NAV.slice(1).map((item) => (
          <AppHeader.NavigationItem key={item.to} as={Link} to={item.to} isSelected={pathname.startsWith(item.to)}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {item.icon}
              {item.label}
            </span>
          </AppHeader.NavigationItem>
        ))}
      </AppHeader.Navigation>
      <AppHeader.ActionItems>
        {n > 0 && (
          <Link to="/" style={{ textDecoration: "none", marginRight: 8 }}>
            <span
              className="klia-blink"
              style={{ padding: "3px 10px", borderRadius: 999, fontSize: 12, fontWeight: 800, color: "#fff", background: `linear-gradient(90deg, ${C.red}, ${C.magenta})` }}
            >
              ● {n} incident scenario{n > 1 ? "s" : ""} active
            </span>
          </Link>
        )}
        <button
          type="button"
          onClick={() => setWall(!wall)}
          title="Wall mode: auto-cycle all views every 25 s for a command-centre screen"
          style={{
            marginRight: 8,
            cursor: "pointer",
            padding: "3px 12px",
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 700,
            border: `1px solid ${wall ? C.cyan : "rgba(148,163,184,.4)"}`,
            background: wall ? "linear-gradient(90deg,#0891b2,#7c3aed)" : "transparent",
            color: wall ? "#fff" : "inherit",
          }}
        >
          {wall ? "■ Wall mode on" : "▶ Wall mode"}
        </button>
        <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 700, fontSize: 13, padding: "3px 10px", borderRadius: 999, border: "1px solid rgba(148,163,184,.35)" }}>
          KUL {myt(now)} MYT
        </span>
      </AppHeader.ActionItems>
    </AppHeader>
  );
};
