import { useCallback, useEffect, useState } from "react";
import { getSamples } from "@/services/api";
import type { SampleInfo } from "@/types/api";

export type SamplesState =
  | { state: "loading" }
  | { state: "error"; message: string }
  | { state: "ready"; samples: SampleInfo[] };

export function useSamples(): { result: SamplesState; reload: () => void } {
  const [result, setResult] = useState<SamplesState>({ state: "loading" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setResult({ state: "loading" });
    getSamples()
      .then((samples) => !cancelled && setResult({ state: "ready", samples }))
      .catch((e: Error) => !cancelled && setResult({ state: "error", message: e.message }));
    return () => {
      cancelled = true;
    };
  }, [tick]);
  return { result, reload: useCallback(() => setTick((t) => t + 1), []) };
}
