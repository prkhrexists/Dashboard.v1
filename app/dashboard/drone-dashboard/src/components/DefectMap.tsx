import React, { useEffect, useMemo, useState } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

type Defect = {
  id: string;
  pylon_id: string;
  type: string;
  severity: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';
  lat: number;
  lng: number;
  change_pct: number;
  notes: string;
};

const FALLBACK_DEFECTS: Defect[] = [
  {
    id: 'DEF-001',
    pylon_id: 'A3',
    type: 'crack',
    severity: 'CRITICAL',
    lat: 19.076,
    lng: 72.877,
    change_pct: 34.2,
    notes: 'Structural hairline crack spanning 2.1m on north face.',
  },
  {
    id: 'DEF-002',
    pylon_id: 'B1',
    type: 'spall',
    severity: 'HIGH',
    lat: 19.078,
    lng: 72.88,
    change_pct: 15.8,
    notes: 'Concrete spalling, rebar exposed over 0.4m².',
  },
  {
    id: 'DEF-003',
    pylon_id: 'C2',
    type: 'corrosion',
    severity: 'MODERATE',
    lat: 19.074,
    lng: 72.875,
    change_pct: 8.1,
    notes: 'Surface corrosion on west face brackets.',
  },
  {
    id: 'DEF-004',
    pylon_id: 'D4',
    type: 'crack',
    severity: 'LOW',
    lat: 19.08,
    lng: 72.882,
    change_pct: 3.1,
    notes: 'Minor hairline, monitor only.',
  },
];

const SEVERITY_COLOR: Record<Defect['severity'], string> = {
  CRITICAL: '#ff2d2d',
  HIGH: '#ff8c00',
  MODERATE: '#ffcc00',
  LOW: '#00ff88',
};

export function DefectMap() {
  const [defects, setDefects] = useState<Defect[]>(FALLBACK_DEFECTS);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch('/api/chat/defect-log');
        if (!res.ok) {
          throw new Error('defect-log unavailable');
        }
        const data = await res.json();
        if (Array.isArray(data)) {
          setDefects(
            data.map((item, index) => ({
              id: item.id || `DEF-${String(index + 1).padStart(3, '0')}`,
              pylon_id: item.pylon_id || 'UNKNOWN',
              type: item.type || 'unknown',
              severity: item.severity || 'LOW',
              lat: Number(item.lat ?? 19.076),
              lng: Number(item.lng ?? 72.877),
              change_pct: Number(item.change_pct ?? 0),
              notes: item.notes || '',
            }))
          );
        }
      } catch {
        setDefects(FALLBACK_DEFECTS);
      }
    };
    load();
  }, []);

  const center = useMemo(() => {
    const sample = defects[0] || FALLBACK_DEFECTS[0];
    return [sample.lat, sample.lng] as [number, number];
  }, [defects]);

  return (
    <div className="w-full h-full flex">
      <div className="flex-1 h-full">
        <MapContainer center={center} zoom={15} style={{ height: '100%', width: '100%' }} zoomControl={false}>
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            attribution="© OpenStreetMap, © CARTO"
          />
          {defects.map((defect) => (
            <CircleMarker
              key={defect.id}
              center={[defect.lat, defect.lng]}
              radius={8}
              pathOptions={{
                color: SEVERITY_COLOR[defect.severity],
                fillColor: SEVERITY_COLOR[defect.severity],
                fillOpacity: 0.85,
              }}
            >
              <Popup>
                <div className="text-xs">
                  <div className="font-bold text-accent mb-1">Pylon {defect.pylon_id}</div>
                  <div>Type: {defect.type}</div>
                  <div>Severity: {defect.severity}</div>
                  <div>Change: {defect.change_pct}%</div>
                  <div className="mt-1 text-muted">{defect.notes}</div>
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>

      <aside className="w-64 h-full gcs-panel border-l border-border p-4 overflow-y-auto flex-shrink-0">
        <div className="gcs-label mb-3">DEFECTS</div>
        {defects.map((defect) => (
          <div
            key={defect.id}
            className="mb-3 p-2 rounded border"
            style={{
              borderColor: `${SEVERITY_COLOR[defect.severity]}66`,
              backgroundColor: `${SEVERITY_COLOR[defect.severity]}11`,
            }}
          >
            <div className="text-xs text-text font-medium">Pylon {defect.pylon_id}</div>
            <div className="text-xs text-muted">{defect.type}</div>
            <div className="text-xs text-muted">{defect.change_pct}% change</div>
            <div className="text-xs" style={{ color: SEVERITY_COLOR[defect.severity] }}>
              {defect.severity}
            </div>
          </div>
        ))}
      </aside>
    </div>
  );
}
