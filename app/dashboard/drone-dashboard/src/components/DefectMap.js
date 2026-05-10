import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.heat';

const MOCK_DEFECTS = [
  { lat: 19.076, lng: 72.877, severity: 0.9, label: 'Pylon A3 — Major crack', type: 'crack' },
  { lat: 19.078, lng: 72.88, severity: 0.5, label: 'Pylon B1 — Surface spall', type: 'spall' },
  { lat: 19.074, lng: 72.875, severity: 0.7, label: 'Tower C2 — Corrosion', type: 'corrosion' },
  { lat: 19.08, lng: 72.882, severity: 0.3, label: 'Pylon D4 — Minor hairline', type: 'crack' },
];

const SEVERITY_COLOR = {
  crack: '#ff2d2d',
  spall: '#ff8c00',
  corrosion: '#ffcc00',
  delamination: '#cc44ff',
};

export function DefectMap() {
  const mapRef = useRef(null);
  const divRef = useRef(null);

  useEffect(() => {
    if (!divRef.current || mapRef.current) return;

    const map = L.map(divRef.current, {
      center: [19.077, 72.878],
      zoom: 15,
      zoomControl: false,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
      attribution: '© OpenStreetMap, © CARTO',
      maxZoom: 20,
    }).addTo(map);

    const heatPoints = MOCK_DEFECTS.map((d) => [d.lat, d.lng, d.severity]);
    L.heatLayer(heatPoints, {
      radius: 35,
      blur: 25,
      maxZoom: 17,
      gradient: { 0.2: '#00d4ff', 0.5: '#ff8c00', 0.8: '#ff4400', 1.0: '#ff0000' },
    }).addTo(map);

    MOCK_DEFECTS.forEach((defect) => {
      const icon = L.divIcon({
        className: '',
        html: `
          <div style="
            width:12px; height:12px; border-radius:50%;
            background:${SEVERITY_COLOR[defect.type]};
            border:2px solid white;
            box-shadow:0 0 8px ${SEVERITY_COLOR[defect.type]};
          "></div>
        `,
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      });

      L.marker([defect.lat, defect.lng], { icon })
        .addTo(map)
        .bindPopup(
          `
          <div style="font-family:monospace; background:#111620; color:#c8d8e8;
                      padding:8px; border:1px solid #1e2a3a; border-radius:4px; font-size:12px;">
            <strong style="color:${SEVERITY_COLOR[defect.type]}">${defect.label}</strong><br/>
            <span style="color:#4a5a6e">TYPE:</span> ${defect.type.toUpperCase()}<br/>
            <span style="color:#4a5a6e">SEV:</span> ${(defect.severity * 100).toFixed(0)}%
          </div>
        `,
          { className: 'dark-popup' }
        );
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    mapRef.current = map;
  }, []);

  return (
    <div className="w-full h-full flex">
      <div ref={divRef} className="flex-1 h-full" />

      <aside className="w-64 h-full gcs-panel border-l border-border p-4 overflow-y-auto flex-shrink-0">
        <div className="gcs-label mb-3">DEFECT LEGEND</div>
        {Object.entries(SEVERITY_COLOR).map(([type, color]) => (
          <div key={type} className="flex items-center gap-2 mb-2">
            <div
              className="w-3 h-3 rounded-full border border-white/30"
              style={{ backgroundColor: color }}
            />
            <span className="text-xs text-text capitalize">{type}</span>
          </div>
        ))}

        <div className="border-t border-border mt-4 pt-4">
          <div className="gcs-label mb-3">DETECTIONS</div>
          {MOCK_DEFECTS.map((d, i) => (
            <div
              key={d.label + i}
              className="mb-3 p-2 rounded border"
              style={{
                borderColor: `${SEVERITY_COLOR[d.type]}44`,
                backgroundColor: `${SEVERITY_COLOR[d.type]}11`,
              }}
            >
              <div className="text-xs text-text font-medium">{d.label}</div>
              <div className="text-xs text-muted mt-0.5">
                SEV:{' '}
                <span style={{ color: SEVERITY_COLOR[d.type] }}>
                  {(d.severity * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
