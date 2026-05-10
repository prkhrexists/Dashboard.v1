import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';

/* ─── Types ────────────────────────────────────────────────────────────── */
type Severity = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';

type Defect = {
  id: string;
  pylon_id: string;
  type: string;
  severity: Severity;
  change_pct: number;
  position: THREE.Vector3;
  notes: string;
};

type LiveDetection = {
  id: string;
  pylon_id: string;
  severity: string;
  ssim_score: number;
  type: string;
  notes: string;
  change_pct: number;
  timestamp?: string;
};

type StructureStats = {
  totalInspections: number;
  criticalDefects: number;
  lastScan: string;
};

const PYLON_OPTIONS = ['Pylon NW', 'Pylon NE', 'Pylon SW', 'Pylon SE', 'Deck Center'];

/* ─── Constants ────────────────────────────────────────────────────────── */
const SEV_COLOR: Record<Severity, string> = {
  CRITICAL: '#ff2d2d',
  HIGH:     '#ff8c00',
  MODERATE: '#ffcc00',
  LOW:      '#00ff88',
};

const SEV_ORDER: Severity[] = ['CRITICAL', 'HIGH', 'MODERATE', 'LOW'];

const FALLBACK_DEFECTS: Defect[] = [
  {
    id: 'DEF-001', pylon_id: 'Pylon NW', type: 'crack', severity: 'CRITICAL', change_pct: 34.2,
    position: new THREE.Vector3(-7, 2, -1.5),
    notes: 'Structural hairline crack, 2.1m span',
  },
  {
    id: 'DEF-002', pylon_id: 'Pylon NE', type: 'spall', severity: 'HIGH', change_pct: 15.8,
    position: new THREE.Vector3(7, 0, -1.5),
    notes: 'Concrete spalling, rebar exposed',
  },
  {
    id: 'DEF-003', pylon_id: 'Deck Center', type: 'corrosion', severity: 'MODERATE', change_pct: 8.1,
    position: new THREE.Vector3(0, 0.3, 0),
    notes: 'Surface corrosion, west face',
  },
  {
    id: 'DEF-004', pylon_id: 'Pylon SW', type: 'crack', severity: 'LOW', change_pct: 3.1,
    position: new THREE.Vector3(-7, -2, 1.5),
    notes: 'Minor hairline, monitor only',
  },
];

const MODEL_OPTIONS = ['Bridge Deck', 'Pylon Array', 'Tower Cross-Section'];

/* ─── Styles ───────────────────────────────────────────────────────────── */
const PANEL_BG = 'rgba(11,16,24,0.97)';
const BORDER   = '#1e2a3a';
const LBL: React.CSSProperties = {
  fontSize: '0.6rem', letterSpacing: '0.12em',
  textTransform: 'uppercase', color: '#4a5a6e',
  fontFamily: 'DM Sans, sans-serif',
};

/* ═══════════════════════════════════════════════════════════════════════
   THREE.JS SCENE BUILDER (runs outside React tree)
════════════════════════════════════════════════════════════════════════ */
function buildScene(defects: Defect[]) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#06090f');
  scene.fog = new THREE.Fog('#06090f', 35, 70);

  /* ── Lighting ── */
  scene.add(new THREE.AmbientLight('#1a2a3a', 0.8));
  const dir = new THREE.DirectionalLight('#00d4ff', 1.2);
  dir.position.set(10, 15, 10);
  dir.castShadow = true;
  scene.add(dir);
  const pt = new THREE.PointLight('#ff6600', 0.5, 30);
  pt.position.set(-10, 5, -5);
  scene.add(pt);

  const mat = (color: string | number) =>
    new THREE.MeshPhongMaterial({ color, shininess: 60 });

  /* ── A) Deck ── */
  const deck = new THREE.Mesh(new THREE.BoxGeometry(20, 0.4, 4), mat('#2a3a4a'));
  deck.position.set(0, 0, 0);
  deck.receiveShadow = true;
  scene.add(deck);

  /* Deck edge trim */
  const trimMat = new THREE.MeshPhongMaterial({ color: '#3a4e60' });
  [-2.1, 2.1].forEach((z) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(20, 0.15, 0.15), trimMat);
    trim.position.set(0, 0.27, z);
    scene.add(trim);
  });

  /* ── Pylon positions ── */
  const pylonDefs = [
    { id: 'Pylon NW', pos: new THREE.Vector3(-7, -4, -1.5) },
    { id: 'Pylon SW', pos: new THREE.Vector3(-7, -4,  1.5) },
    { id: 'Pylon NE', pos: new THREE.Vector3( 7, -4, -1.5) },
    { id: 'Pylon SE', pos: new THREE.Vector3( 7, -4,  1.5) },
  ];

  const pylonMeshes: Record<string, THREE.Mesh> = {};
  pylonMeshes['Deck Center'] = deck;

  pylonDefs.forEach(({ id, pos }) => {
    /* B) Pylon shaft */
    const pylonMat = new THREE.MeshPhongMaterial({ color: '#1e2d3d', shininess: 60 });
    const pylon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.35, 8, 12),
      pylonMat
    );
    pylon.position.copy(pos);
    pylon.castShadow = true;
    scene.add(pylon);
    pylonMeshes[id] = pylon;

    /* C) Pylon cap */
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.4, 0.25, 0.5, 12),
      mat('#3a4a5a')
    );
    cap.position.set(pos.x, 0.25, pos.z); // top of pylon = y=0
    scene.add(cap);

    /* E) Foundation base */
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.6, 1.5), mat('#151e28'));
    base.position.set(pos.x, -8.3, pos.z);
    scene.add(base);
  });

  /* ── D) Cables ── */
  const cableMat = new THREE.MeshPhongMaterial({
    color: '#00d4ff', transparent: true, opacity: 0.55,
  });

  const cableAnchors = [
    { from: new THREE.Vector3(-7, 0.3, -1.5), to: new THREE.Vector3(-3, 0.2, -1.5) },
    { from: new THREE.Vector3(-7, 0.3, -1.5), to: new THREE.Vector3(-5, 0.2, -1.5) },
    { from: new THREE.Vector3(-7, 0.3,  1.5), to: new THREE.Vector3(-3, 0.2,  1.5) },
    { from: new THREE.Vector3(-7, 0.3,  1.5), to: new THREE.Vector3(-5, 0.2,  1.5) },
    { from: new THREE.Vector3( 7, 0.3, -1.5), to: new THREE.Vector3( 3, 0.2, -1.5) },
    { from: new THREE.Vector3( 7, 0.3, -1.5), to: new THREE.Vector3( 5, 0.2, -1.5) },
    { from: new THREE.Vector3( 7, 0.3,  1.5), to: new THREE.Vector3( 3, 0.2,  1.5) },
    { from: new THREE.Vector3( 7, 0.3,  1.5), to: new THREE.Vector3( 5, 0.2,  1.5) },
  ];

  cableAnchors.forEach(({ from, to }) => {
    const curve = new THREE.LineCurve3(from, to);
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.03, 6, false), cableMat);
    scene.add(tube);
  });

  /* ── F) River bed ── */
  const river = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 14),
    new THREE.MeshPhongMaterial({ color: '#0a1520', shininess: 15 })
  );
  river.rotation.x = -Math.PI / 2;
  river.position.y = -8.6;
  river.receiveShadow = true;
  scene.add(river);

  /* Water shimmer lines */
  const wMat = new THREE.LineBasicMaterial({ color: '#0d2540', transparent: true, opacity: 0.4 });
  for (let i = -5; i <= 5; i++) {
    const pts = [new THREE.Vector3(-15, -8.58, i * 1.2), new THREE.Vector3(15, -8.58, i * 1.2)];
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wMat));
  }

  /* ── Grid overlay on deck ── */
  const gridHelper = new THREE.GridHelper(20, 20, '#1a2a3a', '#1a2a3a');
  gridHelper.position.y = 0.22;
  scene.add(gridHelper);

  /* ── Defect Markers ── */
  const markerMeshes: THREE.Mesh[] = [];
  const ringMeshes:   THREE.Mesh[] = [];
  const markerMap: Record<string, THREE.Mesh> = {};

  defects.forEach((def, i) => {
    const color = new THREE.Color(SEV_COLOR[def.severity]);

    /* Glow point light */
    const glow = new THREE.PointLight(color, 0.8, 3);
    glow.position.copy(def.position);
    scene.add(glow);

    /* Sphere marker */
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 16, 16),
      new THREE.MeshPhongMaterial({ color, transparent: true, opacity: 0.9, emissive: color, emissiveIntensity: 0.4 })
    );
    sphere.position.copy(def.position);
    sphere.userData = { defectIndex: i };
    sphere.castShadow = true;
    scene.add(sphere);
    markerMeshes.push(sphere);
    markerMap[def.pylon_id] = sphere;

    /* Pulsing ring */
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.52, 32),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, side: THREE.DoubleSide })
    );
    ring.position.copy(def.position);
    ring.lookAt(new THREE.Vector3(def.position.x, def.position.y, def.position.z + 10));
    scene.add(ring);
    ringMeshes.push(ring);
  });

  return { scene, markerMeshes, ringMeshes, markerMap, pylonMeshes };
}

/* ═══════════════════════════════════════════════════════════════════════
   REACT COMPONENT
════════════════════════════════════════════════════════════════════════ */
export function DefectMap() {
  const mountRef   = useRef<HTMLDivElement>(null);
  const [defects, setDefects]           = useState<Defect[]>(FALLBACK_DEFECTS);
  const [selected, setSelected]         = useState<Defect | null>(null);
  const [liveDetections, setLiveDetections] = useState<LiveDetection[]>([]);
  const [modelChoice, setModelChoice]   = useState(MODEL_OPTIONS[0]);
  const [selectedPylon, setSelectedPylon] = useState(PYLON_OPTIONS[0]);
  const [capturedImages, setCapturedImages] = useState<string[]>([]);
  const [imageRefreshKey, setImageRefreshKey] = useState(0);
  const [structureStats, setStructureStats] = useState<StructureStats>({
    totalInspections: 0, criticalDefects: 0, lastScan: '—',
  });

  /* Stable ref so Three.js callbacks always see latest defect list */
  const defectsRef = useRef<Defect[]>(FALLBACK_DEFECTS);
  defectsRef.current = defects;
  const markerMapRef = useRef<Record<string, THREE.Mesh>>({});
  const pylonMeshesRef = useRef<Record<string, THREE.Mesh>>({});

  /* ── Fetch captured images ── */
  const fetchImages = useCallback(async () => {
    try {
      const res = await fetch(`/api/pylon/${encodeURIComponent(selectedPylon)}/images`);
      if (!res.ok) return;
      const data = await res.json();
      setCapturedImages(data.images ?? []);
    } catch { /* silent */ }
  }, [selectedPylon]);

  /* ── Fetch structure stats ── */
  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/pylons');
      if (!res.ok) return;
      const pylons = await res.json();
      let total = 0, critical = 0;
      let lastTs = '';
      Object.values(pylons).forEach((p: any) => {
        total += p.inspection_count ?? 0;
        (p.defects ?? []).forEach((d: any) => {
          if (d.severity === 'CRITICAL') critical++;
        });
        if (p.last_inspected && p.last_inspected > lastTs) lastTs = p.last_inspected;
      });
      setStructureStats({
        totalInspections: total,
        criticalDefects: critical,
        lastScan: lastTs ? new Date(lastTs).toLocaleString() : '—',
      });
    } catch { /* silent */ }
  }, []);

  /* Poll images every 5s + on refreshKey change */
  useEffect(() => {
    fetchImages();
    const iv = setInterval(fetchImages, 5000);
    return () => clearInterval(iv);
  }, [fetchImages, imageRefreshKey]);

  /* Poll stats every 10s */
  useEffect(() => {
    fetchStats();
    const iv = setInterval(fetchStats, 10000);
    return () => clearInterval(iv);
  }, [fetchStats]);

  /* ── Highlight selected pylon ── */
  useEffect(() => {
    Object.entries(pylonMeshesRef.current).forEach(([pid, mesh]) => {
      const mat = mesh.material as THREE.MeshPhongMaterial;
      if (pid === selectedPylon) {
        mat.emissive = new THREE.Color('#00d4ff');
        mat.emissiveIntensity = 0.5;
      } else {
        mat.emissive = new THREE.Color('#000000');
        mat.emissiveIntensity = 0;
      }
    });
  }, [selectedPylon]);

  /* ── Fetch defects ── */
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch(`/api/pylon/${encodeURIComponent(selectedPylon)}/history`);
        if (!res.ok) throw new Error('unavailable');
        const data = await res.json();
        if (data.defects && data.defects.length) {
          setDefects(
            data.defects.map((item: any, idx: number) => ({
              id:         `HIST-${idx}-${Date.now()}`,
              pylon_id:   selectedPylon,
              type:       'inspection',
              severity:   item.severity   ?? 'LOW',
              change_pct: Number(item.change_pct ?? 0),
              position:   new THREE.Vector3(
                FALLBACK_DEFECTS[idx % FALLBACK_DEFECTS.length].position.x,
                FALLBACK_DEFECTS[idx % FALLBACK_DEFECTS.length].position.y,
                FALLBACK_DEFECTS[idx % FALLBACK_DEFECTS.length].position.z,
              ),
              notes: `SSIM Score: ${item.ssim_score}`,
            }))
          );
        } else {
          setDefects(FALLBACK_DEFECTS.filter(d => d.pylon_id === selectedPylon || selectedPylon === 'Deck Center'));
        }
      } catch {
        /* keep fallback */
        setDefects(FALLBACK_DEFECTS.filter(d => d.pylon_id === selectedPylon || selectedPylon === 'Deck Center'));
      }
    })();
  }, [selectedPylon]);

  /* ── Three.js bootstrap ── */
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    /* Renderer */
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    /* Camera */
    const camera = new THREE.PerspectiveCamera(
      55,
      container.clientWidth / container.clientHeight,
      0.1,
      200
    );
    camera.position.set(15, 8, 15);

    /* Controls */
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping  = true;
    controls.dampingFactor  = 0.05;
    controls.minDistance    = 5;
    controls.maxDistance    = 40;
    controls.target.set(0, 0, 0);
    controls.update();

    /* Build scene */
    const { scene, markerMeshes, ringMeshes, markerMap, pylonMeshes } =
      buildScene(defectsRef.current);
    markerMapRef.current = markerMap;
    pylonMeshesRef.current = pylonMeshes;

    /* Raycaster */
    const raycaster = new THREE.Raycaster();
    const mouse     = new THREE.Vector2();

    const onCanvasClick = (e: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x =  ((e.clientX - rect.left)  / rect.width)  * 2 - 1;
      mouse.y = -((e.clientY - rect.top)   / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(markerMeshes);
      if (hits.length) {
        const idx = hits[0].object.userData.defectIndex as number;
        setSelected(defectsRef.current[idx] ?? null);
        const mesh = hits[0].object as THREE.Mesh;
        mesh.scale.setScalar(1.6);
        setTimeout(() => mesh.scale.setScalar(1.0), 400);
      }
    };
    renderer.domElement.addEventListener('click', onCanvasClick);

    /* Live detection listener — enhanced */
    const onDefectDetected = (e: Event) => {
      const { pylon_id, severity, ssim_score, timestamp } =
        (e as CustomEvent).detail;

      // 1. Flash the 3D marker
      const marker = markerMap[pylon_id] || markerMap['Pylon NW'];
      if (marker) {
        const origScale = marker.scale.x;
        marker.scale.setScalar(2.5);
        setTimeout(() => marker.scale.setScalar(origScale), 800);
      }

      // 2. Update live detections in sidebar
      setLiveDetections(prev => [
        { id: `LIVE-${Date.now()}`, pylon_id, severity, ssim_score,
          type: 'inspection', notes: `Auto-captured at ${timestamp}`,
          change_pct: Math.round((1 - ssim_score) * 100) },
        ...prev.slice(0, 9),
      ]);

      // 3. Refresh image strip
      setImageRefreshKey(k => k + 1);

      // 4. Update marker color if severity changed
      const color: Record<string, string> = {
        CRITICAL: '#ff2d2d', HIGH: '#ff8c00', MODERATE: '#ffcc00', LOW: '#00ff88',
      };
      if (marker && color[severity]) {
        (marker.material as THREE.MeshPhongMaterial).color.setStyle(color[severity]);
      }
    };
    window.addEventListener('defect-detected', onDefectDetected);

    /* Resize */
    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    /* Animation loop */
    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = Date.now() * 0.002;
      ringMeshes.forEach((ring, i) => {
        ring.scale.setScalar(1 + 0.3 * Math.sin(t + i));
        ring.rotation.z += 0.005;
      });
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('click', onCanvasClick);
      window.removeEventListener('defect-detected', onDefectDetected);
      window.removeEventListener('resize', onResize);
      controls.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defects]);

  /* ── Panel helpers ── */
  const sortedDefects = [...defects].sort(
    (a, b) => SEV_ORDER.indexOf(a.severity) - SEV_ORDER.indexOf(b.severity)
  );

  return (
    <div style={{ display: 'flex', width: '100%', height: '100%', background: '#06090f', fontFamily: 'DM Sans, sans-serif' }}>

      {/* ── Canvas ── */}
      <div ref={mountRef} style={{ flex: 1, height: '100%', cursor: 'grab', position: 'relative' }}>
        {/* Corner HUD */}
        <div style={{
          position: 'absolute', top: 12, left: 12, pointerEvents: 'none',
          background: 'rgba(11,16,24,0.75)', border: '1px solid #1e2a3a',
          borderRadius: 4, padding: '4px 10px',
          fontFamily: 'monospace', fontSize: '0.65rem', color: '#4a5a6e',
        }}>
          3D VIEWER · DRAG TO ORBIT · SCROLL TO ZOOM
        </div>
      </div>

      {/* ── Right Panel ── */}
      <aside style={{
        width: 288,
        flexShrink: 0,
        background: PANEL_BG,
        borderLeft: `1px solid ${BORDER}`,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}>

        {/* Header */}
        <div style={{ padding: '12px 14px', borderBottom: `1px solid ${BORDER}` }}>
          <div style={{ ...LBL, marginBottom: 8 }}>INSPECT PYLON</div>
          <select
            value={selectedPylon}
            onChange={(e) => setSelectedPylon(e.target.value)}
            style={{
              width: '100%',
              background: '#0a0d12',
              border: `1px solid ${BORDER}`,
              borderRadius: 4,
              color: '#c8d8ea',
              fontFamily: 'monospace',
              fontSize: '0.72rem',
              padding: '5px 8px',
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            {PYLON_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>

        {/* Defect list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '10px 12px' }}>
          <div style={{ ...LBL, marginBottom: 8 }}>DETECTED DEFECTS</div>
          {sortedDefects.map((def) => {
            const col = SEV_COLOR[def.severity];
            const isActive = selected?.id === def.id;
            return (
              <div
                key={def.id}
                onClick={() => setSelected(def)}
                style={{
                  marginBottom: 8,
                  padding: '8px 10px',
                  borderRadius: 4,
                  borderLeft: `3px solid ${col}`,
                  background: isActive
                    ? `${col}18`
                    : 'rgba(17,22,32,0.8)',
                  border: isActive ? `1px solid ${col}55` : `1px solid ${BORDER}`,
                  borderLeftColor: col,
                  cursor: 'pointer',
                  transition: 'background 0.2s',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                  <span style={{ fontFamily: 'monospace', fontSize: '0.76rem', color: '#c8d8ea', fontWeight: 600 }}>
                    {def.pylon_id}
                  </span>
                  <span style={{
                    fontSize: '0.6rem', padding: '1px 6px', borderRadius: 3,
                    background: `${col}22`, color: col, fontFamily: 'monospace',
                    border: `1px solid ${col}44`,
                  }}>
                    {def.severity}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 10, fontSize: '0.65rem', color: '#4a5a6e', marginBottom: 3 }}>
                  <span>TYPE: {def.type.toUpperCase()}</span>
                  <span>Δ {def.change_pct}%</span>
                </div>
                <div style={{ fontSize: '0.65rem', color: '#3a4a5e', lineHeight: 1.4 }}>{def.notes}</div>
              </div>
            );
          })}

          {/* Live detections */}
          {liveDetections.length > 0 && (
            <>
              <div style={{ ...LBL, marginTop: 12, marginBottom: 8 }}>LIVE DETECTIONS</div>
              {liveDetections.slice().reverse().map((ld, i) => (
                <div key={i} style={{
                  marginBottom: 5, padding: '5px 8px', borderRadius: 3,
                  background: 'rgba(0,0,0,0.4)', border: `1px solid ${BORDER}`,
                  fontFamily: 'monospace', fontSize: '0.62rem', color: '#9fb0c5',
                }}>
                  <span style={{ color: '#4a5a6e' }}>{new Date(ld.timestamp || '').toLocaleTimeString()} </span>
                  <span style={{ color: SEV_COLOR[ld.severity as Severity] ?? '#fff' }}>[{ld.severity}] </span>
                  {ld.pylon_id} · SSIM {Number(ld.ssim_score).toFixed(2)}
                </div>
              ))}
            </>
          )}
        </div>

        {/* Selected defect detail */}
        {selected && (
          <div style={{
            padding: '12px 14px',
            borderTop: `1px solid ${BORDER}`,
            background: 'rgba(6,9,15,0.95)',
          }}>
            <div style={{ ...LBL, marginBottom: 8 }}>SELECTED DEFECT</div>
            <div style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: '#c8d8ea', marginBottom: 2 }}>
              {selected.id} — {selected.pylon_id}
            </div>
            <div style={{ fontSize: '0.68rem', color: '#4a5a6e', marginBottom: 2 }}>
              TYPE: {selected.type.toUpperCase()} | Δ CHANGE: {selected.change_pct}%
            </div>
            <div style={{ fontSize: '0.65rem', color: SEV_COLOR[selected.severity], marginBottom: 8 }}>
              {selected.severity}
            </div>
            <div style={{ fontSize: '0.65rem', color: '#6d7c92', marginBottom: 10, lineHeight: 1.5 }}>
              {selected.notes}
            </div>
            <button
              onClick={() => console.info('[DefectMap] MARK FOR REPAIR:', selected.id)}
              style={{
                width: '100%',
                padding: '7px 0',
                background: 'transparent',
                border: `1px solid ${SEV_COLOR[selected.severity]}`,
                borderRadius: 4,
                color: SEV_COLOR[selected.severity],
                fontFamily: 'monospace',
                fontSize: '0.72rem',
                cursor: 'pointer',
                letterSpacing: '0.08em',
                transition: 'background 0.2s',
              }}
              onMouseEnter={(e) => { (e.target as HTMLButtonElement).style.background = `${SEV_COLOR[selected.severity]}18`; }}
              onMouseLeave={(e) => { (e.target as HTMLButtonElement).style.background = 'transparent'; }}
            >
              ⚠ MARK FOR REPAIR
            </button>
          </div>
        )}

        {/* Captured Frames */}
        <div style={{
          padding: '12px 14px',
          borderTop: `1px solid ${BORDER}`,
          background: 'rgba(6,9,15,0.95)',
        }}>
          <div style={{ ...LBL, marginBottom: 8 }}>CAPTURED FRAMES</div>
          {capturedImages.length === 0 ? (
            <div style={{ fontSize: '0.65rem', color: '#4a5a6e', fontStyle: 'italic' }}>
              No frames captured yet. Start capture on Live Feed.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {capturedImages.slice(-3).map((url, i) => (
                <img key={i} src={url} alt={`Frame ${i}`} style={{
                  width: '100%', aspectRatio: '16/9', objectFit: 'cover',
                  border: `1px solid #1e2a3a`, borderRadius: 4
                }} />
              ))}
            </div>
          )}
        </div>

        {/* Structure Stats */}
        <div style={{
          padding: '12px 14px',
          borderTop: `1px solid ${BORDER}`,
          background: '#0a0d12',
        }}>
          <div style={{ ...LBL, marginBottom: 8 }}>STRUCTURE STATS</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.68rem', color: '#c8d8ea' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#4a5a6e' }}>Total inspections:</span>
              <span style={{ fontFamily: 'monospace' }}>{structureStats.totalInspections}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#4a5a6e' }}>Critical defects:</span>
              <span style={{ fontFamily: 'monospace', color: SEV_COLOR['CRITICAL'] }}>{structureStats.criticalDefects}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#4a5a6e' }}>Last scan:</span>
              <span style={{ fontFamily: 'monospace' }}>{structureStats.lastScan}</span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}

export default DefectMap;
