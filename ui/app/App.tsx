import React, { Suspense, lazy, useEffect } from "react";
import { PageLayout } from "@dynatrace/strato-components/layouts";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { Header, NAV } from "./components/Header";
import { GlobalStyles, Page, Empty } from "./components/ui";
import { StateProvider, useApp } from "./state";
import { Overview } from "./pages/Overview";
import { Journey } from "./pages/Journey";
import { Baggage } from "./pages/Baggage";
import { AiOps } from "./pages/AiOps";
import { Network } from "./pages/Network";
import { Security } from "./pages/Security";
import { Predictive } from "./pages/Predictive";
import { Flights } from "./pages/Flights";
import { Gates } from "./pages/Gates";

// three.js is only loaded when the 3D map is opened
const AirportMap = lazy(() => import("./pages/AirportMap").then((m) => ({ default: m.AirportMap })));

/** wall mode: rotate through every view */
const WallMode = () => {
  const { wall } = useApp();
  const nav = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!wall) return;
    const id = window.setTimeout(() => {
      const i = NAV.findIndex((n) => (n.to === "/" ? pathname === "/" : pathname.startsWith(n.to)));
      nav(NAV[(i + 1) % NAV.length].to);
    }, 25000);
    return () => window.clearTimeout(id);
  }, [wall, pathname, nav]);
  return null;
};

export const App = () => (
  <StateProvider>
    <GlobalStyles />
    <WallMode />
    <PageLayout>
      <PageLayout.Header>
        <Header />
      </PageLayout.Header>
      <PageLayout.Content>
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/journey" element={<Journey />} />
          <Route path="/baggage" element={<Baggage />} />
          <Route path="/aiops" element={<AiOps />} />
          <Route path="/network" element={<Network />} />
          <Route path="/security" element={<Security />} />
          <Route path="/predict" element={<Predictive />} />
          <Route
            path="/map"
            element={
              <Suspense
                fallback={
                  <Page title="3D Airport Health Map">
                    <Empty>Loading 3D engine…</Empty>
                  </Page>
                }
              >
                <AirportMap />
              </Suspense>
            }
          />
          <Route path="/gates" element={<Gates />} />
          <Route path="/flights" element={<Flights />} />
        </Routes>
      </PageLayout.Content>
    </PageLayout>
  </StateProvider>
);
