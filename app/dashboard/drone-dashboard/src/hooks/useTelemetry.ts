import { useEffect, useRef, useState } from 'react';

export interface TelemetryState {
  pitch_deg?: number;
  roll_deg?: number;
  altitude_m?: number;
  battery_pct?: number;
  heading_deg?: number;
  ground_speed_ms?: number;
  gps_fix?: string;
}

export function useTelemetry(url: string): TelemetryState {
  const [state, setState] = useState<TelemetryState>({});
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const connect = () => {
      try {
        const ws = new WebSocket(url);
        ws.onmessage = (e) => {
          try {
            setState(JSON.parse(e.data));
          } catch {}
        };
        ws.onclose = () => setTimeout(connect, 2000);
        wsRef.current = ws;
      } catch {
        setTimeout(connect, 3000);
      }
    };
    connect();
    return () => wsRef.current?.close();
  }, [url]);

  return state;
}
