import React from 'react';

export type TelemetryState = {
  pitch_deg?: number;
  roll_deg?: number;
  altitude_m?: number;
  battery_pct?: number;
  heading_deg?: number;
};

export function HUD({ telemetry }: { telemetry: TelemetryState }) {
  const {
    pitch_deg = 0,
    roll_deg = 0,
    altitude_m = 0,
    battery_pct = 100,
    heading_deg = 0,
  } = telemetry || {};

  const batteryColor = battery_pct < 10 ? '#ff2d2d' : battery_pct < 25 ? '#ff8c00' : '#00ff88';

  return (
    <div className="absolute inset-0 pointer-events-none font-hud">
      <div className="absolute inset-0 flex items-center justify-center">
        <ArtificialHorizon pitch={pitch_deg} roll={roll_deg} />
      </div>

      <div
        className="absolute top-4 left-4 gcs-panel px-3 py-2"
        style={{ borderColor: 'rgba(0,212,255,0.5)', backgroundColor: 'rgba(10,13,18,0.7)' }}
      >
        <div className="gcs-label mb-0.5">ALTITUDE</div>
        <div className="text-2xl font-bold text-accent tracking-wider">
          {altitude_m.toFixed(1)}
          <span className="text-xs text-muted ml-1">m</span>
        </div>
      </div>

      <div
        className="absolute top-4 right-4 gcs-panel px-3 py-2"
        style={{ borderColor: 'rgba(0,212,255,0.5)', backgroundColor: 'rgba(10,13,18,0.7)' }}
      >
        <div className="gcs-label mb-0.5">BATTERY</div>
        <div className="flex items-center gap-2">
          <BatteryBar pct={battery_pct} color={batteryColor} />
          <span className="text-lg font-bold" style={{ color: batteryColor }}>
            {Math.round(battery_pct)}%
          </span>
        </div>
      </div>

      <div className="absolute bottom-4 left-4 flex gap-3">
        <HUDReadout label="PITCH" value={`${formatSigned(pitch_deg)}deg`} />
        <HUDReadout label="ROLL" value={`${formatSigned(roll_deg)}deg`} />
      </div>

      <div className="absolute bottom-4 left-1/2 -translate-x-1/2">
        <CompassStrip heading={heading_deg} />
      </div>
    </div>
  );
}

function formatSigned(value: number) {
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)}`;
}

function ArtificialHorizon({ pitch, roll }: { pitch: number; roll: number }) {
  const r = 60;
  const pitchOffset = (pitch / 90) * r;

  return (
    <svg
      width="140"
      height="140"
      viewBox="-70 -70 140 140"
      style={{ filter: 'drop-shadow(0 0 8px rgba(0,212,255,0.3))' }}
    >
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

function BatteryBar({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="relative w-16 h-4 border rounded-sm" style={{ borderColor: color }}>
      <div className="absolute inset-0.5 rounded-sm" style={{ width: `${pct}%`, backgroundColor: color, opacity: 0.85 }} />
      <div className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-1.5 h-2 rounded-r-sm" style={{ backgroundColor: color }} />
    </div>
  );
}

function HUDReadout({ label, value }: { label: string; value: string }) {
  return (
    <div
      className="gcs-panel px-2.5 py-1.5 text-center"
      style={{ borderColor: 'rgba(0,212,255,0.4)', backgroundColor: 'rgba(10,13,18,0.7)' }}
    >
      <div className="gcs-label">{label}</div>
      <div className="text-sm font-bold text-accent mt-0.5">{value}</div>
    </div>
  );
}

function CompassStrip({ heading }: { heading: number }) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const active = dirs[Math.round(heading / 45) % 8];

  return (
    <div
      className="gcs-panel px-4 py-1.5 flex items-center gap-1 overflow-hidden"
      style={{ width: 220, borderColor: 'rgba(0,212,255,0.4)', backgroundColor: 'rgba(10,13,18,0.7)' }}
    >
      <div className="gcs-label mr-2">HDG</div>
      <div className="flex gap-3 text-xs font-hud text-muted">
        {dirs.map((d) => (
          <span key={d} className={d === active ? 'text-accent font-bold' : ''}>
            {d}
          </span>
        ))}
      </div>
      <div className="ml-auto text-accent text-sm font-bold">{Math.round(heading)}deg</div>
    </div>
  );
}
