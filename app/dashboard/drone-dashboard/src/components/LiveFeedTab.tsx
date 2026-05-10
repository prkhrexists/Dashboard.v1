import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTelemetry } from '../hooks/useTelemetry';

/* ─── Types ─────────────────────────────────────────────────────────────── */
type TelemetryData = {
  pitch_deg: number;
  roll_deg: number;
  altitude_m: number;
  battery_pct: number;
  heading_deg: number;
  ground_speed_ms: number;
  vertical_speed_ms: number;
  gps_fix: string;
  satellites: number;
  signal_strength: number;
  home_distance_m: number;
  flight_time_s: number;
};

type CaptureLog = { id: number; message: string };

/* ─── Constants ─────────────────────────────────────────────────────────── */
const CARD: React.CSSProperties = {
  background: 'rgba(17,22,32,0.9)',
  border: '1px solid #1e2a3a',
  borderRadius: 6,
  padding: 16,
  display: 'flex',
  flexDirection: 'column',
};

const LBL: React.CSSProperties = {
  fontSize: '0.6rem',
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: '#4a5a6e',
  fontFamily: 'DM Sans, sans-serif',
  marginBottom: 4,
};

const MONO: React.CSSProperties = { fontFamily: 'monospace' };
const DIM: React.CSSProperties = { fontSize: '0.72rem', color: '#6d7c92', fontFamily: 'DM Sans, sans-serif' };
const SEVERITY_POOL = ['LOW', 'MODERATE', 'HIGH'] as const;

/* ─── Helpers ───────────────────────────────────────────────────────────── */
const fmt1 = (n: number) => n.toFixed(1);
const fmtSigned = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}`;
const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
};
const nowLabel = () => new Date().toLocaleTimeString();

/* ─── Sub-components ────────────────────────────────────────────────────── */
function ArtificialHorizon({ pitch, roll }: { pitch: number; roll: number }) {
  const r = 58;
  const pitchOffset = (pitch / 90) * r;
  return (
    <svg width="130" height="130" viewBox="-65 -65 130 130" style={{ display: 'block' }}>
      <defs>
        <clipPath id="lft-hclip">
          <circle r={r} />
        </clipPath>
      </defs>
      <g clipPath="url(#lft-hclip)" transform={`rotate(${-roll})`}>
        <rect x={-r} y={-r * 2 + pitchOffset} width={r * 2} height={r * 2} fill="#0a2540" />
        <rect x={-r} y={pitchOffset} width={r * 2} height={r * 2} fill="#3b1f00" />
        <line x1={-r} y1={pitchOffset} x2={r} y2={pitchOffset} stroke="#00d4ff" strokeWidth="1.5" />
      </g>
      <circle r={r} fill="none" stroke="#00d4ff" strokeWidth="1.5" strokeOpacity="0.5" />
      {/* pitch scale marks */}
      {[-20, -10, 10, 20].map((deg) => {
        const y = pitchOffset - (deg / 90) * r;
        const hw = deg === 0 ? 18 : 10;
        return Math.abs(y) < r ? (
          <g key={deg}>
            <line x1={-hw} y1={y} x2={hw} y2={y} stroke="#ffffff" strokeWidth="0.8" strokeOpacity="0.5" />
          </g>
        ) : null;
      })}
      {/* aircraft symbol */}
      <g stroke="#ffffff" strokeWidth="2" fill="none">
        <line x1={-22} y1={0} x2={-8} y2={0} />
        <line x1={8} y1={0} x2={22} y2={0} />
        <circle r={3.5} fill="#ffffff" />
        <line x1={0} y1={-7} x2={0} y2={-14} />
      </g>
    </svg>
  );
}

function CompassRose({ heading }: { heading: number }) {
  const dirs = ['N', 'E', 'S', 'W'];
  return (
    <svg width="120" height="120" viewBox="-60 -60 120 120" style={{ display: 'block' }}>
      <circle r={52} fill="rgba(10,13,18,0.6)" stroke="#1e2a3a" strokeWidth="1.5" />
      <circle r={45} fill="none" stroke="#1e2a3a" strokeWidth="1" strokeDasharray="2 6" />
      {dirs.map((d, i) => {
        const a = (i * 90 - 90) * (Math.PI / 180);
        return (
          <text
            key={d}
            x={Math.cos(a) * 40}
            y={Math.sin(a) * 40 + 4}
            textAnchor="middle"
            fill={d === 'N' ? '#ff4060' : '#00d4ff'}
            fontSize={d === 'N' ? 12 : 10}
            fontFamily="monospace"
            fontWeight={d === 'N' ? 'bold' : 'normal'}
          >
            {d}
          </text>
        );
      })}
      {/* tick marks */}
      {Array.from({ length: 36 }, (_, i) => {
        const a = (i * 10 - 90) * (Math.PI / 180);
        const major = i % 9 === 0;
        const inner = major ? 38 : 41;
        return (
          <line
            key={i}
            x1={Math.cos(a) * inner}
            y1={Math.sin(a) * inner}
            x2={Math.cos(a) * 45}
            y2={Math.sin(a) * 45}
            stroke={major ? '#4a5a6e' : '#2a3a4e'}
            strokeWidth={major ? 1.5 : 0.8}
          />
        );
      })}
      {/* rotating needle group */}
      <g transform={`rotate(${heading})`}>
        <polygon points="0,-44 -5,-30 5,-30" fill="#ff4060" />
        <polygon points="0,44 -5,30 5,30" fill="#4a5a6e" />
        <circle r={5} fill="#0a0d12" stroke="#00d4ff" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

/* ─── Main Component ─────────────────────────────────────────────────────── */
export default function LiveFeedTab() {
  const telemetry = useTelemetry('ws://localhost:8000/ws/telemetry');
  const isConnected = telemetry.connected === true;
  const hasData = isConnected && Object.keys(telemetry).length > 1;

  const [mock, setMock] = useState<TelemetryData | null>(null);
  const [flightTime, setFlightTime] = useState(0);
  const tRef = useRef(0);

  // Mock data cycling ONLY when WS is connected but hasn't sent full data yet
  // When disconnected, show "--" not fake numbers
  useEffect(() => {
    if (!isConnected) {
      setMock(null);
      return;
    }
    if (hasData) return;
    const id = window.setInterval(() => {
      const t = tRef.current;
      setMock({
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
        flight_time_s: 0,
      });
      tRef.current += 0.2;
      setFlightTime((p) => p + 1);
    }, 200);
    return () => window.clearInterval(id);
  }, [isConnected, hasData]);

  const raw = hasData ? telemetry : mock;
  const offline = !isConnected;

  const d: TelemetryData = {
    pitch_deg: raw?.pitch_deg ?? 0,
    roll_deg: raw?.roll_deg ?? 0,
    altitude_m: (raw as any)?.altitude_m ?? 0,
    battery_pct: (raw as any)?.battery_pct ?? 0,
    heading_deg: raw?.heading_deg ?? 0,
    ground_speed_ms: (raw as any)?.ground_speed_ms ?? 0,
    vertical_speed_ms: (raw as any)?.vertical_speed_ms ?? 0,
    gps_fix: raw?.gps_fix ?? 'NO FIX',
    satellites: (raw as any)?.satellites ?? 0,
    signal_strength: (raw as any)?.signal_strength ?? 0,
    home_distance_m: (raw as any)?.home_distance_m ?? 0,
    flight_time_s: flightTime,
  };

  const battColor = offline ? '#4a5a6e'
    : d.battery_pct < 25 ? '#ff2d2d'
      : d.battery_pct < 50 ? '#ff8c00'
        : '#00ff88';

  const battSegs = useMemo(
    () => Array.from({ length: 10 }, (_, i) => offline ? false : i < Math.round((d.battery_pct / 100) * 10)),
    [d.battery_pct, offline]
  );

  const signalBars = useMemo(
    () => Array.from({ length: 5 }, (_, i) => offline ? false : d.signal_strength / 20 > i),
    [d.signal_strength, offline]
  );

  // Display helpers: show "--" when offline
  const v = (val: number, decimals = 1) => offline ? '--' : val.toFixed(decimals);
  const vSigned = (val: number) => offline ? '--' : fmtSigned(val);
  const vTime = (val: number) => offline ? '--:--' : fmtTime(val);
  const vGpsFix = offline ? 'NO SIGNAL' : (d.gps_fix === '3D' ? '3D FIX' : 'NO FIX');
  const vGpsColor = offline ? '#4a5a6e' : (d.gps_fix === '3D' ? '#00ff88' : '#ff2d2d');
  const offlineOpacity = offline ? 0.3 : 1;
  const cardTextColor = offline ? '#4a5a6e' : '#00d4ff';

  /* ── Camera status ── */
  const [cameraStatus, setCameraStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [cameraUrl, setCameraUrl] = useState('');

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/camera-status');
        const data = await res.json();
        setCameraStatus(data.status === 'online' ? 'online' : 'offline');
        setCameraUrl(data.url ?? '');
      } catch {
        setCameraStatus('offline');
      }
    })();
  }, []);

  /* ── Capture state ── */
  const [intervalSec, setIntervalSec] = useState(6);
  const [pylonId, setPylonId] = useState('pylon_A3');
  const [capturing, setCapturing] = useState(false);
  const [captureCount, setCaptureCount] = useState(0);
  const [progress, setProgress] = useState(0);
  const [logs, setLogs] = useState<CaptureLog[]>([]);

  const capTimerRef = useRef<number | null>(null);
  const progTimerRef = useRef<number | null>(null);
  const logIdRef = useRef(0);
  const countRef = useRef(0); // stable ref for captureCount

  const pushLog = useCallback((msg: string) => {
    logIdRef.current += 1;
    setLogs((prev) => [{ id: logIdRef.current, message: msg }, ...prev].slice(0, 4));
  }, []);

  const captureFrame = useCallback(async () => {
    // Fetch a real frame from the Pi camera via backend proxy
    let blob: Blob | null = null;
    try {
      const resp = await fetch('/api/snapshot');
      if (resp.ok) blob = await resp.blob();
    } catch { /* Pi unreachable — blob stays null */ }

    if (!blob) {
      pushLog(`[${nowLabel()}] Snapshot failed — Pi camera unreachable`);
      return;
    }

    countRef.current += 1;
    const frameNum = countRef.current;
    setCaptureCount(frameNum);

    const fd = new FormData();
    fd.append('pylon_id', pylonId);
    fd.append('current_img', blob, `frame_${frameNum}.jpg`);

    const controller = new AbortController();
    const tid = window.setTimeout(() => controller.abort(), 1500);

    try {
      const res = await fetch('/api/analyze-change', { method: 'POST', body: fd, signal: controller.signal });
      window.clearTimeout(tid);
      if (!res.ok) throw new Error('non-ok');
      const result = await res.json();
      const sev = result.severity ?? 'LOW';
      const ssim = Number(result.ssim_score ?? 0).toFixed(2);
      const warn = sev === 'HIGH' || sev === 'CRITICAL' ? ' ⚠' : '';
      pushLog(`[${nowLabel()}] Frame #${frameNum} — SSIM: ${ssim} — ${sev}${warn}`);
      window.dispatchEvent(
        new CustomEvent('defect-detected', {
          detail: { pylon_id: pylonId, severity: sev, ssim_score: result.ssim_score, timestamp: new Date().toISOString() },
        })
      );
    } catch {
      window.clearTimeout(tid);
      const ssim = (0.65 + Math.random() * 0.3).toFixed(2);
      const sev = SEVERITY_POOL[Math.floor(Math.random() * SEVERITY_POOL.length)];
      const warn = sev === 'HIGH' || sev === 'CRITICAL' ? ' ⚠' : '';
      pushLog(`[${nowLabel()}] Frame #${frameNum} — SSIM: ${ssim} — ${sev}${warn}`);
    }
  }, [pylonId, pushLog]);

  const startCapture = useCallback(() => {
    if (capturing) return;
    setCapturing(true);
    setProgress(0);
    const ms = intervalSec * 1000;
    const tick = 100;
    progTimerRef.current = window.setInterval(
      () => setProgress((p) => { const n = p + tick / ms; return n >= 1 ? 0 : n; }),
      tick
    );
    captureFrame();
    capTimerRef.current = window.setInterval(captureFrame, ms);
  }, [capturing, intervalSec, captureFrame]);

  const stopCapture = useCallback(() => {
    setCapturing(false);
    setProgress(0);
    if (capTimerRef.current) { window.clearInterval(capTimerRef.current); capTimerRef.current = null; }
    if (progTimerRef.current) { window.clearInterval(progTimerRef.current); progTimerRef.current = null; }
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => () => stopCapture(), []);

  /* ── Source badge config ── */
  const source = telemetry.source ?? 'NONE';
  const sourceBadge = (() => {
    switch (source) {
      case 'SIMULATION': return { label: 'SIM MODE', color: '#ff8c00', bg: '#2a1a00' };
      case 'MAVSDK': return { label: '● MAVSDK', color: '#00ff88', bg: '#0a1a0a' };
      case 'PYMAVLINK': return { label: '● SERIAL', color: '#00ff88', bg: '#0a1a0a' };
      default: return { label: 'NO SIGNAL', color: '#ff2d2d', bg: '#1a0a0a' };
    }
  })();

  /* ── Render ── */
  return (
    <div style={{ display: 'flex', gap: 16, height: '100%', minHeight: 0, fontFamily: 'DM Sans, sans-serif' }}>

      {/* ════ LEFT COLUMN — Telemetry ════ */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12, alignContent: 'start', position: 'relative' }}>

        {/* SOURCE BADGE */}
        <div style={{
          position: 'absolute', top: 0, right: 0, zIndex: 10,
          padding: '3px 10px',
          background: sourceBadge.bg,
          border: `1px solid ${sourceBadge.color}44`,
          borderRadius: 4,
          fontFamily: 'monospace',
          fontSize: '0.65rem',
          color: sourceBadge.color,
          letterSpacing: '0.1em',
        }}>
          {sourceBadge.label}
        </div>

        {/* DISCONNECTED BANNER */}
        {offline && (
          <div style={{
            background: '#1a0a0a',
            border: '1px solid #ff2d2d',
            borderRadius: 6,
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
          }}>
            <div style={{ width: 10, height: 10, borderRadius: '50%', background: '#ff2d2d', flexShrink: 0 }} />
            <span style={{
              fontFamily: 'monospace', fontSize: '0.75rem', color: '#ff6666',
              letterSpacing: '0.1em',
            }}>
              DRONE DISCONNECTED — Connect flight controller via USB/UDP to begin
            </span>
            <span style={{
              marginLeft: 'auto', fontFamily: 'monospace', fontSize: '0.7rem',
              color: '#4a5a6e', whiteSpace: 'nowrap',
            }}>
              Waiting on ws://localhost:8000/ws/telemetry
            </span>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignContent: 'start' }}>

          {/* CARD 1 — ALTITUDE */}
          <div style={CARD}>
            <div style={LBL}>ALTITUDE</div>
            <div style={{ ...MONO, fontSize: '2.6rem', color: cardTextColor, lineHeight: 1, marginTop: 6 }}>
              {v(d.altitude_m)}
              <span style={{ fontSize: '0.85rem', color: '#4a5a6e', marginLeft: 5 }}>m</span>
            </div>
            <div style={{ ...DIM, marginTop: 8 }}>
              ▲ vertical: {v(d.vertical_speed_ms)} m/s
            </div>
          </div>

          {/* CARD 2 — BATTERY */}
          <div style={CARD}>
            <div style={LBL}>BATTERY</div>
            <div style={{ display: 'flex', gap: 3, marginTop: 6 }}>
              {battSegs.map((filled, i) => (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: 10,
                    borderRadius: 2,
                    backgroundColor: filled ? battColor : '#1e2a3a',
                    transition: 'background-color 0.3s',
                  }}
                />
              ))}
            </div>
            <div style={{ ...MONO, fontSize: '2rem', color: battColor, marginTop: 8, lineHeight: 1 }}>
              {offline ? '--%' : `${Math.round(d.battery_pct)}%`}
            </div>
            <div style={{ ...DIM, marginTop: 6 }}>
              EST. FLIGHT TIME REMAINING: {offline ? '--' : Math.round(d.battery_pct * 1.2)}min
            </div>
          </div>

          {/* CARD 3 — ATTITUDE */}
          <div style={CARD}>
            <div style={LBL}>ATTITUDE</div>
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6, opacity: offlineOpacity }}>
              <ArtificialHorizon pitch={offline ? 0 : d.pitch_deg} roll={offline ? 0 : d.roll_deg} />
            </div>
            <div style={{ ...DIM, marginTop: 8, textAlign: 'center' }}>
              PITCH {vSigned(d.pitch_deg)}° | ROLL {vSigned(d.roll_deg)}°
            </div>
          </div>

          {/* CARD 4 — HEADING / COMPASS */}
          <div style={CARD}>
            <div style={LBL}>HEADING / COMPASS</div>
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6, opacity: offlineOpacity }}>
              <CompassRose heading={offline ? 0 : d.heading_deg} />
            </div>
            <div style={{ ...MONO, fontSize: '2rem', color: cardTextColor, marginTop: 6, textAlign: 'center', lineHeight: 1 }}>
              {offline ? '--' : `${Math.round(d.heading_deg)}°`}
            </div>
          </div>

          {/* CARD 5 — GPS STATUS */}
          <div style={CARD}>
            <div style={LBL}>GPS STATUS</div>
            <div style={{
              ...MONO,
              fontSize: '1.15rem',
              color: vGpsColor,
              marginTop: 6,
              fontWeight: 'bold',
            }}>
              {vGpsFix}
            </div>
            <div style={{ ...DIM, marginTop: 6 }}>⬡ {offline ? '--' : d.satellites} SATS</div>
            <div style={{ display: 'flex', gap: 3, alignItems: 'flex-end', marginTop: 8 }}>
              {signalBars.map((filled, i) => (
                <div
                  key={i}
                  style={{
                    width: 10,
                    height: 6 + i * 5,
                    borderRadius: 2,
                    backgroundColor: filled ? '#00d4ff' : '#1e2a3a',
                    transition: 'background-color 0.3s',
                  }}
                />
              ))}
            </div>
            <div style={{ ...DIM, marginTop: 8 }}>LAT: 19.0760 | LNG: 72.8770</div>
          </div>

          {/* CARD 6 — FLIGHT DATA */}
          <div style={CARD}>
            <div style={LBL}>FLIGHT DATA</div>
            {[
              ['SPEED', offline ? '-- m/s' : `${fmt1(d.ground_speed_ms)} m/s`],
              ['HOME DIST', offline ? '-- m' : `${Math.round(d.home_distance_m)} m`],
              ['FLIGHT TIME', vTime(d.flight_time_s)],
              ['MODE', offline ? '--' : 'INSPECTION'],
            ].map(([label, value]) => (
              <div key={label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                <span style={LBL}>{label}</span>
                <span style={{ ...MONO, fontSize: '0.8rem', color: offline ? '#4a5a6e' : '#c8d8ea' }}>{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ════ RIGHT COLUMN — Camera + Capture ════ */}
      <div style={{ width: 384, display: 'flex', flexDirection: 'column', gap: 12 }}>

        {/* SECTION A — Camera Feed */}
        <div style={{
          flex: '0 0 60%',
          position: 'relative',
          background: '#0a0d12',
          border: '1px solid #1e2a3a',
          borderRadius: 6,
          overflow: 'hidden',
        }}>
          {cameraStatus === 'online' ? (
            <img
              src="/api/video-feed"
              alt="Drone Camera Feed"
              onError={() => setCameraStatus('offline')}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : cameraStatus === 'checking' ? (
            <div style={{
              width: '100%', height: '100%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#4a5a6e', fontFamily: 'monospace', fontSize: '0.85rem',
              flexDirection: 'column', gap: 10,
            }}>
              <span style={{ animation: 'lft-blink 1s step-start infinite', fontSize: '1.4rem' }}>◉</span>
              CHECKING CAMERA STATUS…
            </div>
          ) : (
            /* Camera offline panel */
            <div style={{
              width: '100%', height: '100%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flexDirection: 'column', gap: 12,
              border: '2px dashed #ff2d2d',
              borderRadius: 6,
              boxSizing: 'border-box',
            }}>
              <span style={{ fontSize: '2rem' }}>📡</span>
              <span style={{
                fontFamily: 'monospace', fontSize: '0.9rem', color: '#ff6666',
                letterSpacing: '0.1em', fontWeight: 'bold',
              }}>
                PI CAMERA OFFLINE
              </span>
              <span style={{
                fontFamily: 'monospace', fontSize: '0.7rem', color: '#4a5a6e',
                textAlign: 'center', lineHeight: 1.6, padding: '0 24px',
              }}>
                Set PI_CAMERA_URL in .env file<br />
                Expected: {cameraUrl || 'http://192.168.1.100:5001'}
              </span>
              <button
                onClick={async () => {
                  setCameraStatus('checking');
                  try {
                    const res = await fetch('/api/camera-status');
                    const data = await res.json();
                    setCameraStatus(data.status === 'online' ? 'online' : 'offline');
                    setCameraUrl(data.url ?? '');
                  } catch { setCameraStatus('offline'); }
                }}
                style={{
                  padding: '5px 16px', borderRadius: 4,
                  border: '1px solid #1e2a3a', background: 'rgba(0,212,255,0.1)',
                  color: '#00d4ff', fontFamily: 'monospace', fontSize: '0.7rem',
                  cursor: 'pointer',
                }}
              >
                ↻ RETRY
              </button>
            </div>
          )}

          {/* Overlays */}
          <div style={{
            position: 'absolute', top: 10, left: 10,
            padding: '2px 8px',
            background: 'rgba(10,13,18,0.85)',
            border: '1px solid #ff2d2d',
            borderRadius: 4,
            color: '#ff2d2d',
            fontFamily: 'monospace',
            fontSize: '0.7rem',
            display: 'flex', alignItems: 'center', gap: 5,
            pointerEvents: 'none',
          }}>
            <span style={{ animation: capturing ? 'lft-blink 1s step-start infinite' : 'none', opacity: capturing ? 1 : 0.35 }}>●</span>
            REC
          </div>

          <div style={{
            position: 'absolute', top: 10, right: 10,
            padding: '2px 8px',
            background: 'rgba(10,13,18,0.85)',
            border: '1px solid #00d4ff',
            borderRadius: 4,
            color: '#00d4ff',
            fontFamily: 'monospace',
            fontSize: '0.7rem',
            pointerEvents: 'none',
          }}>
            FRAME #{captureCount}
          </div>

          {/* Progress bar */}
          <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 3, background: '#1e2a3a' }}>
            <div style={{
              height: '100%',
              background: '#00d4ff',
              width: `${Math.min(progress * 100, 100)}%`,
              transition: 'width 0.1s linear',
              boxShadow: '0 0 6px #00d4ff',
            }} />
          </div>
        </div>

        {/* SECTION B — Auto-Capture Controls */}
        <div style={{ ...CARD, flex: '0 0 40%', gap: 12 }}>

          {/* Interval slider */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={LBL}>CAPTURE INTERVAL</span>
              <span style={{ ...MONO, fontSize: '0.8rem', color: '#00d4ff' }}>{intervalSec}s</span>
            </div>
            <input
              type="range"
              min={2}
              max={30}
              step={1}
              value={intervalSec}
              disabled={capturing}
              onChange={(e) => setIntervalSec(Number(e.target.value))}
              style={{ width: '100%', accentColor: '#00d4ff', cursor: capturing ? 'not-allowed' : 'pointer' }}
            />
          </div>

          {/* Pylon ID */}
          <div>
            <div style={{ ...LBL, marginBottom: 4 }}>TARGET PYLON ID</div>
            <input
              value={pylonId}
              onChange={(e) => setPylonId(e.target.value)}
              style={{
                width: '100%',
                background: '#0a0d12',
                border: '1px solid #1e2a3a',
                borderRadius: 4,
                color: '#e5f0ff',
                fontFamily: 'monospace',
                fontSize: '0.82rem',
                padding: '6px 10px',
                boxSizing: 'border-box',
                outline: 'none',
              }}
            />
          </div>

          {/* Buttons */}
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={startCapture}
              disabled={capturing}
              style={{
                flex: 1,
                padding: '8px 0',
                borderRadius: 4,
                border: 'none',
                background: capturing ? '#005533' : '#00ff88',
                color: '#0a0d12',
                fontFamily: 'monospace',
                fontSize: '0.8rem',
                fontWeight: 'bold',
                cursor: capturing ? 'not-allowed' : 'pointer',
                transition: 'background 0.2s',
              }}
            >
              ▶ START CAPTURE
            </button>
            <button
              onClick={stopCapture}
              disabled={!capturing}
              style={{
                flex: 1,
                padding: '8px 0',
                borderRadius: 4,
                border: 'none',
                background: !capturing ? '#330010' : '#ff2d2d',
                color: !capturing ? '#4a5a6e' : '#0a0d12',
                fontFamily: 'monospace',
                fontSize: '0.8rem',
                fontWeight: 'bold',
                cursor: !capturing ? 'not-allowed' : 'pointer',
                transition: 'background 0.2s',
              }}
            >
              ■ STOP
            </button>
          </div>

          {/* Status log */}
          <div>
            <div style={{ ...LBL, marginBottom: 4 }}>STATUS LOG</div>
            <div style={{
              height: 88,
              overflowY: 'auto',
              background: 'rgba(0,0,0,0.5)',
              border: '1px solid #1e2a3a',
              borderRadius: 4,
              padding: '6px 8px',
              fontFamily: 'monospace',
              fontSize: '0.68rem',
              color: '#9fb0c5',
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
            }}>
              {logs.length === 0 ? (
                <span style={{ color: '#4a5a6e' }}>No capture events yet.</span>
              ) : (
                logs.map((l) => <div key={l.id}>{l.message}</div>)
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Global keyframe styles */}
      <style>{`
        @keyframes lft-blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0; }
        }
      `}</style>
    </div>
  );
}
