import { useEffect, useState } from 'react';
import { getHealth, type ApiHealth } from '../api';

export type HealthState =
  | { state: 'checking' }
  | { state: 'online'; health: ApiHealth }
  | { state: 'offline' };

export function useApiHealth(intervalMs = 15_000): HealthState {
  const [health, setHealth] = useState<HealthState>({ state: 'checking' });

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const next = await getHealth();
        if (!cancelled) setHealth({ state: 'online', health: next });
      } catch {
        if (!cancelled) setHealth({ state: 'offline' });
      }
    };

    void check();
    const timer = window.setInterval(() => void check(), intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [intervalMs]);

  return health;
}
