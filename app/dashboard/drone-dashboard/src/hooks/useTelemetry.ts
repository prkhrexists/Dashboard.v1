import { useEffect, useRef, useState } from 'react';

export interface TelemetryState {
  // Connection
  connected: boolean;
  source?: 'MAVSDK' | 'PYMAVLINK' | 'SIMULATION' | 'NONE';
  // Attitude
  pitch_deg?: number;
  roll_deg?: number;
  heading_deg?: number;
  // Position
  altitude_m?: number;
  vertical_speed_ms?: number;
  ground_speed_ms?: number;
  home_distance_m?: number;
  // Power
  battery_pct?: number;
  battery_voltage_v?: number;
  // GPS
  gps_fix?: string;
  satellites?: number;
  latitude?: number;
  longitude?: number;
  signal_strength?: number;
  // Flight
  flight_time_s?: number;
  flight_mode?: string;
  armed?: boolean;
}

const INITIAL_STATE: TelemetryState = { connected: false, source: 'NONE' };
const STALE_TIMEOUT_MS = 3000;

export function useTelemetry(url: string): TelemetryState {
  const [state, setState] = useState<TelemetryState>(INITIAL_STATE);
  const wsRef = useRef<WebSocket | null>(null);
  const staleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;

    const resetStaleTimer = () => {
      if (staleTimerRef.current) window.clearTimeout(staleTimerRef.current);
      staleTimerRef.current = window.setTimeout(() => {
        setState((prev) => ({ ...prev, connected: false, source: 'NONE' }));
      }, STALE_TIMEOUT_MS);
    };

    const connect = () => {
      if (cancelled) return;
      try {
        const ws = new WebSocket(url);

        ws.onopen = () => {
          setState((prev) => ({ ...prev, connected: false, source: 'NONE' }));
          resetStaleTimer();
        };

        ws.onmessage = (e) => {
          try {
            const data = JSON.parse(e.data) as TelemetryState;
            setState({ ...data, connected: data.connected ?? true });
            resetStaleTimer();
          } catch { /* ignore malformed frames */ }
        };

        ws.onclose = () => {
          setState((prev) => ({ ...prev, connected: false, source: 'NONE' }));
          if (staleTimerRef.current) window.clearTimeout(staleTimerRef.current);
          if (!cancelled) setTimeout(connect, 2000);
        };

        ws.onerror = () => {
          setState((prev) => ({ ...prev, connected: false, source: 'NONE' }));
          ws.close();
        };

        wsRef.current = ws;
      } catch {
        setState((prev) => ({ ...prev, connected: false, source: 'NONE' }));
        if (!cancelled) setTimeout(connect, 3000);
      }
    };

    connect();
    return () => {
      cancelled = true;
      if (staleTimerRef.current) window.clearTimeout(staleTimerRef.current);
      wsRef.current?.close();
    };
  }, [url]);

  return state;
}
