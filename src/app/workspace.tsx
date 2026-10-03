import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearchParams } from "react-router-dom";
import { scenarios, type Scenario } from "../entities/teaching";
import { readTeachingDay } from "../lib/api/demo";

export function useTeachingDay() {
  const [params] = useSearchParams();
  const requested = params.get("scenario");
  const scenario: Scenario =
    import.meta.env.DEV && scenarios.includes(requested as Scenario)
      ? (requested as Scenario)
      : "ready";
  const query = useQuery({
    queryKey: ["demo-teaching-day", scenario],
    queryFn: ({ signal }) => readTeachingDay(scenario, signal),
    staleTime: Infinity,
    retry: false,
  });
  return { ...query, scenario };
}
export function useWorkspaceHref() {
  const { search } = useLocation();
  return (path: string) => `${path}${search}`;
}
const NetworkContext = createContext(true);
export function NetworkProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return (
    <NetworkContext.Provider value={online}>{children}</NetworkContext.Provider>
  );
}
export function useOnline() {
  const online = useContext(NetworkContext);
  const { scenario } = useTeachingDay();
  return online && scenario !== "offline";
}
