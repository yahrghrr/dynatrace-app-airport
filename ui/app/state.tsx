import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ActiveScenarios, ScenarioId } from "./sim";

/**
 * Global app state: the simulation clock (ticks every 3 s so the airport feels
 * alive), active incident scenarios (persisted in localStorage so a demo
 * survives page reloads) and wall mode (auto-cycles pages on a big screen).
 */
type Ctx = {
  now: number;
  scenarios: ActiveScenarios;
  toggle: (id: ScenarioId) => void;
  clear: () => void;
  wall: boolean;
  setWall: (v: boolean) => void;
};

const KEY = "klia.scenarios";
const StateCtx = createContext<Ctx>({ now: Date.now(), scenarios: {}, toggle: () => undefined, clear: () => undefined, wall: false, setWall: () => undefined });

const load = (): ActiveScenarios => {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as ActiveScenarios) : {};
  } catch {
    return {};
  }
};

export const StateProvider = ({ children }: { children: ReactNode }) => {
  const [now, setNow] = useState(Date.now());
  const [scenarios, setScenarios] = useState<ActiveScenarios>(load);
  const [wall, setWall] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 3000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(scenarios));
    } catch {
      /* storage unavailable */
    }
  }, [scenarios]);

  const toggle = useCallback((id: ScenarioId) => {
    setScenarios((s) => {
      const next = { ...s };
      if (next[id] === undefined) next[id] = Date.now();
      else delete next[id];
      return next;
    });
  }, []);
  const clear = useCallback(() => setScenarios({}), []);

  const value = useMemo(() => ({ now, scenarios, toggle, clear, wall, setWall }), [now, scenarios, toggle, clear, wall]);
  return <StateCtx.Provider value={value}>{children}</StateCtx.Provider>;
};

export const useApp = () => useContext(StateCtx);
