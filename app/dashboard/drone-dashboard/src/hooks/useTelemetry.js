import { useState, useEffect, useRef } from 'react';

export function useTelemetry(url) {
  const [state, setState] = useState({});
  const wsRef = useRef(null);

  useEffect(() => {
    const connect = () => {
      const ws = new WebSocket(url);
      ws.onmessage = (e) => {
        try {
          setState(JSON.parse(e.data));
        } catch {}
      };
      ws.onclose = () => setTimeout(connect, 2000);
      wsRef.current = ws;
    };
    connect();
    return () => wsRef.current?.close();
  }, [url]);

  return state;
}
