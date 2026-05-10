import React, { useEffect, useRef, useState } from 'react';

const AVAILABLE_SPLATS = [
  { id: 'bridge_deck', label: 'Bridge Deck - Sector 2', path: '/static/splats/bridge_deck.splat' },
  { id: 'pylon_a3', label: 'Pylon A3 - North Face', path: '/static/splats/pylon_a3.splat' },
  { id: 'tower_c2', label: 'Tower C2 - Full Survey', path: '/static/splats/tower_c2.splat' },
];

export function DigitalTwin() {
  const canvasRef = useRef(null);
  const [selected, setSelected] = useState(AVAILABLE_SPLATS[0]);
  const [loading, setLoading] = useState(false);
  const [fps, setFps] = useState(0);
  const [error, setError] = useState(null);

  const initSplat = () => {
    const canvas = canvasRef.current;
    if (!canvas || !window.SplatViewer) {
      setError('SplatViewer not available on window. Ensure the script loaded.');
      return;
    }

    const viewer = new window.SplatViewer(canvas, {
      url: selected.path,
      controls: 'fly',
      onLoad: () => setLoading(false),
      onError: (e) => {
        setError(e.message);
        setLoading(false);
      },
      onFps: (f) => setFps(Math.round(f)),
    });
    window.__splatStop = () => viewer.stop?.();
  };

  useEffect(() => {
    if (!canvasRef.current) return;
    setLoading(true);
    setError(null);

    const existing = document.getElementById('splat-script');
    if (existing) existing.remove();

    const script = document.createElement('script');
    script.id = 'splat-script';
    script.src = 'https://cdn.jsdelivr.net/gh/antimatter15/splat@main/main.js';
    script.onload = () => initSplat();
    script.onerror = () => setError('Failed to load splat renderer. Check network.');
    document.head.appendChild(script);

    return () => {
      if (window.__splatStop) window.__splatStop();
    };
  }, [selected, initSplat]);

  return (
    <div className="relative w-full h-full bg-black flex flex-col">
      <div className="flex items-center gap-4 px-4 py-2 gcs-panel border-b border-border flex-shrink-0 z-10">
        <span className="gcs-label">MODEL</span>
        <select
          value={selected.id}
          onChange={(e) => setSelected(AVAILABLE_SPLATS.find((s) => s.id === e.target.value))}
          className="bg-surface border border-border rounded px-2 py-1 text-xs font-mono text-text focus:border-accent focus:outline-none"
        >
          {AVAILABLE_SPLATS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>

        <div className="ml-auto flex items-center gap-4">
          <span className="gcs-label">FPS</span>
          <span className="font-hud text-xs text-accent">{fps || '--'}</span>
          <span className="gcs-label">CONTROLS: WASD + DRAG</span>
        </div>
      </div>

      <div className="flex-1 relative">
        <canvas ref={canvasRef} className="w-full h-full" style={{ display: 'block' }} />

        {loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-surface/80">
            <div className="font-hud text-accent text-sm mb-3 tracking-widest animate-pulse">
              LOADING POINT CLOUD...
            </div>
            <div className="w-48 h-1 bg-border rounded-full overflow-hidden">
              <div className="h-full bg-accent rounded-full animate-[loading_1.5s_ease-in-out_infinite]" />
            </div>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div
              className="gcs-panel p-6 border-danger/50 max-w-sm text-center"
              style={{ borderColor: 'rgba(255,45,45,0.4)' }}
            >
              <div className="text-danger text-2xl mb-2">⊗</div>
              <div className="gcs-label text-danger mb-2">RENDER ERROR</div>
              <div className="text-xs text-muted">{error}</div>
              <div className="mt-4 text-xs text-muted">
                Ensure .splat files are placed at:
                <br />
                <code className="text-accent">app/static/splats/*.splat</code>
              </div>
            </div>
          </div>
        )}

        <div className="absolute bottom-4 left-4 gcs-panel px-3 py-2 pointer-events-none">
          <div className="gcs-label mb-1">3DGS DIGITAL TWIN</div>
          <div className="text-xs text-muted">{selected.label}</div>
        </div>
      </div>
    </div>
  );
}
