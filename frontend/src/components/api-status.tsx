"use client";

import { useEffect, useState } from "react";

import { API_BASE_URL } from "@/lib/config";

type HealthResponse = {
  status: string;
  service: string;
  version: string;
  environment: string;
  time: string;
};

type HealthState =
  | { kind: "loading" }
  | { kind: "online"; data: HealthResponse }
  | { kind: "offline"; message: string };

export function ApiStatus() {
  const [state, setState] = useState<HealthState>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);
    let active = true;

    async function checkHealth() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/v1/health`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as HealthResponse;
        if (active) {
          setState({ kind: "online", data });
        }
      } catch (error) {
        if (!active) {
          return;
        }
        setState({
          kind: "offline",
          message: controller.signal.aborted
            ? "Request timed out"
            : error instanceof Error
              ? error.message
              : "Request failed",
        });
      } finally {
        window.clearTimeout(timeout);
      }
    }

    void checkHealth();

    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  const dotClass =
    state.kind === "online"
      ? "bg-emerald-400"
      : state.kind === "offline"
        ? "bg-rose-400"
        : "animate-pulse bg-amber-300";

  return (
    <div aria-live="polite">
      <div className="flex items-center gap-3">
        <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} aria-hidden="true" />
        <div>
          <p className="text-sm font-medium text-white">
            {state.kind === "loading"
              ? "Checking API…"
              : state.kind === "online"
                ? "API online"
                : "API offline"}
          </p>
          <p className="mt-0.5 text-xs text-slate-400">
            {state.kind === "loading"
              ? "GET /api/v1/health"
              : state.kind === "online"
                ? `${state.data.service} v${state.data.version} · ${state.data.environment}`
                : `${state.message} · start uvicorn`}
          </p>
        </div>
      </div>
      <p className="mt-3 truncate font-mono text-[11px] text-slate-500">{API_BASE_URL}</p>
    </div>
  );
}
