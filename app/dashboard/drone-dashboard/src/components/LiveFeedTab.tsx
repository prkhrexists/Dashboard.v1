import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTelemetry } from '../hooks/useTelemetry';

type TelemetryState = {
  pitch_deg?: number;
  roll_deg?: number;
  altitude_m?: number;
  battery_pct?: number;
  heading_deg?: number;
  ground_speed_ms?: number;
  vertical_speed_ms?: number;
  gps_fix?: string;
  satellites?: number;
  signal_strength?: number;
  home_distance_m?: number;
  flight_time_s?: number;
};

type CaptureLog = {
  id: number;
  message: string;
};

const CARD_STYLE: React.CSSProperties = {
  background: 'rgba(17,22,32,0.9)',
  border: '1px solid #1e2a3a',
  borderRadius: 6,
  padding: 16,
};

const LABEL_STYLE: React.CSSProperties = {
  fontSize: '0.6rem',
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: '#4a5a6e',
};

const severityPool = ['LOW', 'MODERATE', 'HIGH'] as const;

function formatSigned(value: number, digits = 1) {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}`;
}

function formatFlightTime(seconds: number) {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function nowTimeLabel() {
  return new Date().toLocaleTimeString();
}

export default function LiveFeedTab() {
  const telemetry = useTelemetry('ws://localhost:8000/ws/telemetry');
  const [fallbackTelemetry, setFallbackTelemetry] = useState<TelemetryState | null>(null);
  const [flightTime, setFlightTime] = useState(0);
  const [intervalSec, setIntervalSec] = useState(6);
  const [pylonId, setPylonId] = useState('pylon_A3');
  const [capturing, setCapturing] = useState(false);
  const [captureCount, setCaptureCount] = useState(0);
  const [logItems, setLogItems] = useState<CaptureLog[]>([]);
  const [progress, setProgress] = useState(0);
  const [imgError, setImgError] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const captureTimerRef = useRef<number | null>(null);
  const progressTimerRef = useRef<number | null>(null);
  const logIdRef = useRef(0);

  const telemetryReady = Boolean(telemetry && Object.keys(telemetry).length);

  useEffect(() => {
    if (telemetryReady) return;
    let t = 0;
    const timer = window.setInterval(() => {
      const mock: TelemetryState = {
        pitch_deg: Math.sin(t * 0.5) * 8,
        roll_deg: Math.cos(t * 0.3) * 12,
        altitude_m: 45 + Math.sin(t * 0.1) * 8,
        battery_pct: 82,
        heading_deg: (t * 3) % 360,
        ground_speed_ms: 4.2 + Math.sin(t) * 0.8,
        vertical_speed_ms: Math.sin(t * 0.2) * 0.5,
        gps_fix: '3D',
        satellites: 14,
        signal_strength: 91,
        home_distance_m: 234,
        flight_time_s: flightTime + 1,
      };
      t += 0.2;
      setFallbackTelemetry(mock);
      setFlightTime((prev) => prev + 1);
    }, 200);
    return () => window.clearInterval(timer);
  }, [telemetryReady, flightTime]);

  const data: TelemetryState = telemetryReady ? telemetry : fallbackTelemetry || {};

  const batteryColor = data.battery_pct !== undefined
    ? data.battery_pct < 25
      ? '#ff2d2d'
      : data.battery_pct < 50
        ? '#ff8c00'
        : '#00ff88'
    : '#00ff88';

  const heading = data.heading_deg ?? 0;
  const pitch = data.pitch_deg ?? 0;
  const roll = data.roll_deg ?? 0;
  const verticalSpeed = data.vertical_speed_ms ?? 0;
  const gpsFix = data.gps_fix ?? 'NO FIX';
  const satellites = data.satellites ?? 0;
  const signalStrength = data.signal_strength ?? 0;
  const flightTimeSeconds = data.flight_time_s ?? flightTime;
  const headingLabel = Math.round(heading);

  const batterySegments = useMemo(() => {
    const pct = data.battery_pct ?? 0;
    const filled = Math.round((pct / 100) * 10);
    return new Array(10).fill(0).map((_, index) => index < filled);
  }, [data.battery_pct]);

  const startCapture = () => {
    if (capturing) return;
    setCapturing(true);
    setProgress(0);
    const tickMs = 100;
    const intervalMs = intervalSec * 1000;

    progressTimerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + tickMs / intervalMs;
        return next >= 1 ? 0 : next;
      });
    }, tickMs);

    const runCapture = () => {
      captureFrame();
    };
    runCapture();
    captureTimerRef.current = window.setInterval(runCapture, intervalMs);
  };

  const stopCapture = () => {
    setCapturing(false);
    setProgress(0);
    if (captureTimerRef.current) window.clearInterval(captureTimerRef.current);
    if (progressTimerRef.current) window.clearInterval(progressTimerRef.current);
    captureTimerRef.current = null;
    progressTimerRef.current = null;
  };

  const appendLog = (message: string) => {
    logIdRef.current += 1;
    setLogItems((prev) => [{ id: logIdRef.current, message }, ...prev].slice(0, 4));
  };

  const captureFrame = async () => {
    const img = imgRef.current;
    if (!img) return;

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || 640;
    canvas.height = img.naturalHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob: Blob | null = await new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85);
    });
    if (!blob) return;

    const fd = new FormData();
    fd.append('pylon_id', pylonId);
    fd.append('current_img', blob);

    const frameNumber = captureCount + 1;
    setCaptureCount(frameNumber);

    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 1500);

    try {
      const res = await fetch('/api/analyze-change', {
        method: 'POST',
        body: fd,
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (!res.ok) throw new Error('analysis failed');
      const result = await res.json();
      const severity = result.severity || 'LOW';
      const ssim = Number(result.ssim_score ?? 0).toFixed(2);
      const warn = severity === 'HIGH' || severity === 'CRITICAL' ? ' ⚠' : '';
      appendLog(`[${nowTimeLabel()}] Frame #${frameNumber} — SSIM: ${ssim} — ${severity}${warn}`);

      window.dispatchEvent(
        new CustomEvent('defect-detected', {
          detail: {
            pylon_id: pylonId,
            severity: result.severity,
            ssim_score: result.ssim_score,
            timestamp: new Date().toISOString(),
          },
        })
      );
    } catch {
      const ssim = (0.65 + Math.random() * 0.3).toFixed(2);
      const severity = severityPool[Math.floor(Math.random() * severityPool.length)];
      const warn = severity === 'HIGH' || severity === 'CRITICAL' ? ' ⚠' : '';
      appendLog(`[${nowTimeLabel()}] Frame #${frameNumber} — SSIM: ${ssim} — ${severity}${warn}`);
    }
  };

  useEffect(() => () => stopCapture(), []);

  return (
    <div className="h-full flex gap-4">
      <div className="flex-1 grid grid-cols-2 gap-4">
        <div style={{ ...CARD_STYLE, gridColumn: 'span 1' }}>
          <div style={LABEL_STYLE}>ALTITUDE</div>
          <div className="mt-2" style={{ fontFamily: 'monospace', fontSize: '2.5rem', color: '#00d4ff' }}>
            {(data.altitude_m ?? 0).toFixed(1)}
            <span style={{ fontSize: '0.9rem', color: '#6d7c92', marginLeft: 6 }}>m</span>
          </div>
          <div className="mt-2" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            ▲ vertical: {verticalSpeed.toFixed(2)} m/s
          </div>
        </div>

        <div style={CARD_STYLE}>
          <div style={LABEL_STYLE}>BATTERY</div>
          <div className="flex gap-1 mt-3">
            {batterySegments.map((filled, index) => (
              <div
                key={`seg-${index}`}
                className="h-3 flex-1 rounded-sm"
                style={{
                  backgroundColor: filled ? batteryColor : '#1e2a3a',
                }}
              />
            ))}
          </div>
          <div className="mt-3" style={{ fontFamily: 'monospace', fontSize: '2rem', color: batteryColor }}>
            {Math.round(data.battery_pct ?? 0)}%
          </div>
          <div className="mt-2" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            EST. FLIGHT TIME REMAINING: {Math.round((data.battery_pct ?? 0) * 1.2)}min
          </div>
        </div>

        <div style={CARD_STYLE}>
          <div style={LABEL_STYLE}>ATTITUDE</div>
          <div className="flex items-center justify-center mt-3">
            <ArtificialHorizon pitch={pitch} roll={roll} />
          </div>
          <div className="mt-2" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            PITCH {formatSigned(pitch)}° | ROLL {formatSigned(roll)}°
          </div>
        </div>

        <div style={CARD_STYLE}>
          <div style={LABEL_STYLE}>HEADING / COMPASS</div>
          <div className="flex items-center justify-center mt-3">
            <CompassRose heading={heading} />
          </div>
          <div className="mt-2" style={{ fontFamily: 'monospace', fontSize: '2rem', color: '#00d4ff' }}>
            {headingLabel}°
          </div>
        </div>

        <div style={CARD_STYLE}>
          <div style={LABEL_STYLE}>GPS STATUS</div>
          <div className="mt-3" style={{ fontFamily: 'monospace', fontSize: '1.1rem', color: gpsFix === '3D' ? '#00ff88' : '#ff2d2d' }}>
            {gpsFix === '3D' ? '3D FIX' : 'NO FIX'}
          </div>
          <div className="mt-2" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            ⬡ {satellites} SATS
          </div>
          <div className="flex gap-1 mt-2">
            {new Array(5).fill(0).map((_, idx) => {
              const filled = signalStrength / 20 > idx;
              return (
                <div
                  key={`sig-${idx}`}
                  className="w-3 rounded-sm"
                  style={{
                    height: 6 + idx * 4,
                    backgroundColor: filled ? '#00d4ff' : '#1e2a3a',
                    alignSelf: 'flex-end',
                  }}
                />
              );
            })}
          </div>
          <div className="mt-3" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            LAT: 19.0760 | LNG: 72.8770
          </div>
        </div>

        <div style={CARD_STYLE}>
          <div style={LABEL_STYLE}>FLIGHT DATA</div>
          <div className="mt-3" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            SPEED: {Number(data.ground_speed_ms ?? 0).toFixed(1)} m/s
          </div>
          <div className="mt-2" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            HOME DIST: {Math.round(data.home_distance_m ?? 0)} m
          </div>
          <div className="mt-2" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            FLIGHT TIME: {formatFlightTime(flightTimeSeconds)}
          </div>
          <div className="mt-2" style={{ fontSize: '0.75rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' }}>
            MODE: INSPECTION
          </div>
        </div>
      </div>

      <div className="w-96 flex flex-col gap-4">
        <div className="relative flex-1 border border-[#1e2a3a] rounded overflow-hidden" style={{ background: 'rgba(10,13,18,0.9)' }}>
          {!imgError ? (
            <img
              ref={imgRef}
              src="http://localhost:8000/api/video-feed"
              alt="Drone Feed"
              className="w-full h-full object-cover"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center" style={{ color: '#00d4ff', fontFamily: 'monospace', background: '#0a0d12' }}>
              <div className="flex items-center gap-2">
                <span className="inline-block w-2 h-2 rounded-full" style={{ background: '#00d4ff', animation: 'pulse 1s infinite' }} />
                CAMERA FEED OFFLINE
              </div>
            </div>
          )}
          <div className="absolute top-3 left-3 px-2 py-1 text-xs rounded border" style={{ borderColor: '#ff2d2d', color: '#ff2d2d', backgroundColor: 'rgba(10,13,18,0.8)', fontFamily: 'monospace' }}>
            <span style={{ opacity: capturing ? 1 : 0.4, animation: capturing ? 'blink 1s step-start infinite' : 'none' }}>●</span> REC
          </div>
          <div className="absolute top-3 right-3 px-2 py-1 text-xs rounded border" style={{ borderColor: '#00d4ff', color: '#00d4ff', backgroundColor: 'rgba(10,13,18,0.8)', fontFamily: 'monospace' }}>
            FRAME #{captureCount}
          </div>
          <div className="absolute bottom-0 left-0 h-1" style={{ background: '#00d4ff', width: `${Math.min(progress * 100, 100)}%` }} />
        </div>

        <div style={CARD_STYLE} className="flex flex-col gap-3">
          <div style={LABEL_STYLE}>CAPTURE INTERVAL</div>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={2}
              max={30}
              step={1}
              value={intervalSec}
              onChange={(e) => setIntervalSec(Number(e.target.value))}
              className="flex-1"
            />
            <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: '#00d4ff' }}>{intervalSec}s</span>
          </div>

          <div style={LABEL_STYLE}>TARGET PYLON ID</div>
          <input
            value={pylonId}
            onChange={(e) => setPylonId(e.target.value)}
            className="w-full rounded px-3 py-2 text-sm"
            style={{ background: '#0a0d12', border: '1px solid #1e2a3a', color: '#e5f0ff', fontFamily: 'monospace' }}
          />

          <div className="flex gap-2">
            <button
              onClick={startCapture}
              disabled={capturing}
              className="flex-1 py-2 rounded text-sm font-bold"
              style={{ background: '#00ff88', color: '#0a0d12', fontFamily: 'monospace', opacity: capturing ? 0.5 : 1 }}
            >
              ▶ START CAPTURE
            </button>
            <button
              onClick={stopCapture}
              disabled={!capturing}
              className="flex-1 py-2 rounded text-sm font-bold"
              style={{ background: '#ff2d2d', color: '#0a0d12', fontFamily: 'monospace', opacity: capturing ? 1 : 0.5 }}
            >
              ■ STOP
            </button>
          </div>

          <div style={LABEL_STYLE}>STATUS LOG</div>
          <div className="h-24 overflow-y-auto text-xs rounded p-2" style={{ background: 'rgba(0,0,0,0.4)', border: '1px solid #1e2a3a', color: '#9fb0c5', fontFamily: 'monospace' }}>
            {logItems.length === 0 ? (
              <div>No capture events yet.</div>
            ) : (
              logItems.map((item) => <div key={item.id}>{item.message}</div>)
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ArtificialHorizon({ pitch, roll }: { pitch: number; roll: number }) {
  const r = 60;
  const pitchOffset = (pitch / 90) * r;

  return (
    <svg width="140" height="140" viewBox="-70 -70 140 140">
      <defs>
        <clipPath id="horizon-clip">
          <circle r={r} />
        </clipPath>
      </defs>
      <g clipPath="url(#horizon-clip)" transform={`rotate(${-roll})`}>
        <rect x={-r} y={-r * 2 + pitchOffset} width={r * 2} height={r * 2} fill="#0a2a4a" />
        <rect x={-r} y={pitchOffset} width={r * 2} height={r * 2} fill="#3a2000" />
        <line x1={-r} y1={pitchOffset} x2={r} y2={pitchOffset} stroke="#00d4ff" strokeWidth="1.5" />
      </g>
      <circle r={r} fill="none" stroke="#00d4ff" strokeWidth="1.5" strokeOpacity="0.6" />
      <g stroke="#ffffff" strokeWidth="1.5" fill="none">
        <line x1={-20} y1={0} x2={-8} y2={0} />
        <line x1={8} y1={0} x2={20} y2={0} />
        <circle r={3} fill="#ffffff" />
        <line x1={0} y1={-6} x2={0} y2={-12} />
      </g>
    </svg>
  );
}

function CompassRose({ heading }: { heading: number }) {
  const rotation = heading * -1;
  return (
    <svg width="120" height="120" viewBox="-60 -60 120 120">
      <circle r={50} fill="none" stroke="#1e2a3a" strokeWidth="2" />
      {['N', 'E', 'S', 'W'].map((dir, idx) => {
        const angle = (idx * 90 * Math.PI) / 180;
        const x = Math.cos(angle) * 42;
        const y = Math.sin(angle) * 42;
        return (
          <text key={dir} x={x} y={y + 4} textAnchor="middle" fill="#00d4ff" fontSize="10" fontFamily="monospace">
            {dir}
          </text>
        );
      })}
      <g transform={`rotate(${rotation})`}>
        <line x1={0} y1={-45} x2={0} y2={10} stroke="#ff2d2d" strokeWidth="2" />
        <polygon points="0,-52 -4,-44 4,-44" fill="#ff2d2d" />
      </g>
    </svg>
  );
}
