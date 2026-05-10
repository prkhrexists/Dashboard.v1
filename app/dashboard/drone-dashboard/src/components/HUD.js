import React from 'react';

export function HUD({ telemetry }) {
  const {
    pitch_deg = 0,
    roll_deg = 0,
    altitude_m = 0,
    battery_pct = 100,
    heading_deg = 0,
  } = telemetry || {};

  const batteryColor =
    battery_pct > 50 ? '#00ff88' : battery_pct > 25 ? '#ff8c00' : '#ff2d2d';

  return (
    <div className="absolute inset-0 pointer-events-none font-hud">
      <div className="absolute inset-0 flex items-center justify-center">
        <ArtificialHorizon pitch={pitch_deg} roll={roll_deg} />
      </div>

      <div
        className="absolute top-4 left-4 gcs-panel px-3 py-2 border-accent/30"
        style={{ borderColor: 'rgba(0,212,255,0.3)' }}
      >
        <div className="gcs-label mb-0.5">ALTITUDE</div>
        <div className="text-2xl font-bold text-accent tracking-wider">
          {altitude_m.toFixed(1)}
          <span className="text-xs text-muted ml-1">m</span>
        </div>
      </div>

      <div className="absolute top-4 right-4 gcs-panel px-3 py-2">
        <div className="gcs-label mb-0.5">BATTERY</div>
        <div className="flex items-center gap-2">
          <BatteryBar pct={battery_pct} />
          <span className="text-lg font-bold" style={{ color: batteryColor }}>
            {battery_pct}%
          </span>
        </div>
      </div>

      <div className="absolute bottom-4 left-4 flex gap-3">
        <HUDReadout
          label="PITCH"
          value={`${pitch_deg > 0 ? '+' : ''}${pitch_deg.toFixed(1)}deg`}
        />
        <HUDReadout
          label="ROLL"
          value={`${roll_deg > 0 ? '+' : ''}${roll_deg.toFixed(1)}deg`}
        />
      </div>

      <div className="absolute bottom-4 left-1/2 -translate-x-1/2">
        <CompassStrip heading={heading_deg} />
      </div>

      <Crosshair />
    </div>
  );
}

function ArtificialHorizon({ pitch, roll }) {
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
        <line
          x1={-r}
          y1={pitchOffset}
          x2={r}
          y2={pitchOffset}
          stroke="#00d4ff"
          strokeWidth="1.5"
        />
        {[-20, -10, 10, 20].map((deg) => {
          const y = pitchOffset - (deg / 90) * r;
          return (
            <g key={deg}>
              <line x1={-20} y1={y} x2={20} y2={y} stroke="rgba(0,212,255,0.5)" strokeWidth="0.8" />
              <text x={24} y={y + 3} fill="#00d4ff" fontSize="6" fontFamily="Orbitron">
                {deg}
              </text>
            </g>
          );
        })}
      </g>

      <circle r={r} fill="none" stroke="#00d4ff" strokeWidth="1.5" strokeOpacity="0.6" />

      <g stroke="#ffffff" strokeWidth="1.5" fill="none">
        <line x1={-20} y1={0} x2={-8} y2={0} />
        <line x1={8} y1={0} x2={20} y2={0} />
        <circle r={3} fill="#ffffff" />
        <line x1={0} y1={-6} x2={0} y2={-12} />
      </g>

      <line
        x1={0}
        y1={-r + 2}
        x2={0}
        y2={-r + 10}
        stroke="#ff8c00"
        strokeWidth="2"
        transform={`rotate(${-roll})`}
      />
    </svg>
  );
}

function BatteryBar({ pct }) {
  const color = pct > 50 ? '#00ff88' : pct > 25 ? '#ff8c00' : '#ff2d2d';
  return (
    <div className="relative w-16 h-4 border rounded-sm" style={{ borderColor: color }}>
      <div
        className="absolute inset-0.5 rounded-sm transition-all"
        style={{ width: `${pct}%`, backgroundColor: color, opacity: 0.8 }}
      />
      <div
        className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-1.5 h-2 rounded-r-sm"
        style={{ backgroundColor: color }}
      />
    </div>
  );
}

function HUDReadout({ label, value }) {
  return (
    <div className="gcs-panel px-2.5 py-1.5 text-center" style={{ borderColor: 'rgba(0,212,255,0.2)' }}>
      <div className="gcs-label">{label}</div>
      <div className="text-sm font-bold text-accent mt-0.5">{value}</div>
    </div>
  );
}

function CompassStrip({ heading }) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return (
    <div
      className="gcs-panel px-4 py-1.5 flex items-center gap-1 overflow-hidden"
      style={{ width: 200, borderColor: 'rgba(0,212,255,0.2)' }}
    >
      <div className="gcs-label mr-2">HDG</div>
      <div className="flex gap-3 text-xs font-hud text-muted">
        {dirs.map((d) => {
          const isActive = d === headingToCardinal(heading);
          return (
            <span key={d} className={isActive ? 'text-accent font-bold' : ''}>
              {d}
            </span>
          );
        })}
      </div>
      <div className="ml-auto text-accent text-sm font-bold">{Math.round(heading)}deg</div>
    </div>
  );
}

function headingToCardinal(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function Crosshair() {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      <div className="relative w-12 h-12">
        <div className="absolute top-0 left-1/2 -translate-x-px w-px h-4 bg-accent/50" />
        <div className="absolute bottom-0 left-1/2 -translate-x-px w-px h-4 bg-accent/50" />
        <div className="absolute left-0 top-1/2 -translate-y-px h-px w-4 bg-accent/50" />
        <div className="absolute right-0 top-1/2 -translate-y-px h-px w-4 bg-accent/50" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-1.5 h-1.5 rounded-full border border-accent/70" />
        </div>
      </div>
    </div>
  );
}
