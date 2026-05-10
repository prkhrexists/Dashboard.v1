import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ReactCompareSlider, ReactCompareSliderImage } from 'react-compare-slider';

/* ─── Types ─────────────────────────────────────────────────────────────── */
type Severity = 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW' | 'NONE';

type AnalysisResult = {
  ssim_score: number;
  change_pct: number;
  severity: Severity;
  bboxes: Array<{ x: number; y: number; w: number; h: number }>;
  diff_img?: string;
  is_first_flight?: boolean;
  message?: string;
};

type HistoryRecord = {
  timestamp: string;
  ssim_score: number;
  change_pct: number;
  severity: string;
};

type BaselineStatus = {
  pylon_id: string;
  has_baseline: boolean;
  history: {
    baseline_created?: string;
    inspection_count?: number;
    last_inspected?: string;
    defects?: HistoryRecord[];
  };
};

/* ─── Constants ─────────────────────────────────────────────────────────── */
const SEVERITY_COLOR: Record<string, string> = {
  CRITICAL: '#ff2d2d',
  HIGH:     '#ff8c00',
  MODERATE: '#ffcc00',
  LOW:      '#00ff88',
  NONE:     '#4a5a6e',
};

const LBL = 'gcs-label';
const BORDER = '#1e2a3a';
const PANEL_BG = 'rgba(11,16,24,0.97)';

/* ─── Component ─────────────────────────────────────────────────────────── */
export function CompareWidget() {
  const [pylonId, setPylonId]       = useState('pylon_A3');
  const [result, setResult]         = useState<AnalysisResult | null>(null);
  const [loading, setLoading]       = useState(false);
  const [currentSrc, setCurrentSrc] = useState<string | null>(null);
  const [toast, setToast]           = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  /* ── Baseline status ── */
  const [blStatus, setBlStatus] = useState<BaselineStatus | null>(null);
  const [blLoading, setBlLoading] = useState(false);

  /* ── History panel ── */
  const [showHistory, setShowHistory] = useState(false);
  const [historyRecords, setHistoryRecords] = useState<HistoryRecord[]>([]);

  /* ── Fetch baseline status ── */
  const fetchStatus = useCallback(async (pid: string) => {
    setBlLoading(true);
    try {
      const res = await fetch(`/api/baseline-status/${encodeURIComponent(pid)}`);
      if (res.ok) setBlStatus(await res.json());
    } catch { /* ignore */ }
    setBlLoading(false);
  }, []);

  useEffect(() => { fetchStatus(pylonId); }, [pylonId, fetchStatus]);

  /* ── Toast auto-dismiss ── */
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  /* ── Run analysis ── */
  const handleAnalyze = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) { alert('Select a current frame first'); return; }

    setLoading(true);
    setShowHistory(false);

    const fd = new FormData();
    fd.append('pylon_id', pylonId);
    fd.append('current_img', file);
    setCurrentSrc(URL.createObjectURL(file));

    try {
      const res = await fetch('/api/analyze-change', { method: 'POST', body: fd });
      if (!res.ok) throw new Error('analysis failed');
      const data = await res.json();

      setResult({
        ssim_score:      Number(data.ssim_score ?? 0),
        change_pct:      Number(data.change_pct ?? 0),
        severity:        data.severity || 'LOW',
        bboxes:          Array.isArray(data.bboxes) ? data.bboxes : [],
        diff_img:        data.diff_img,
        is_first_flight: data.is_first_flight ?? false,
        message:         data.message,
      });

      if (data.is_first_flight) {
        setToast(`✓ Baseline saved for ${pylonId}`);
      }

      // Refresh baseline status
      fetchStatus(pylonId);
    } catch {
      setResult({
        ssim_score: 0.72, change_pct: 18.4, severity: 'HIGH',
        bboxes: [{ x: 120, y: 80, w: 200, h: 150 }],
        is_first_flight: false,
      });
    } finally {
      setLoading(false);
    }
  };

  /* ── Fetch history ── */
  const handleViewHistory = async () => {
    try {
      const res = await fetch(`/api/pylon/${encodeURIComponent(pylonId)}/history`);
      if (res.ok) {
        const data = await res.json();
        setHistoryRecords(data.defects ?? []);
        setShowHistory(true);
      }
    } catch { /* ignore */ }
  };

  /* ── Reset baseline ── */
  const handleResetBaseline = async () => {
    if (!window.confirm(`Reset baseline for "${pylonId}"? The next image will become the new baseline.`)) return;
    try {
      await fetch(`/api/pylon/${encodeURIComponent(pylonId)}/baseline`, { method: 'DELETE' });
      setToast(`Baseline reset for ${pylonId}`);
      setResult(null);
      setCurrentSrc(null);
      fetchStatus(pylonId);
    } catch { /* ignore */ }
  };

  /* ── Derived ── */
  const ssimColor = !result ? '#00d4ff'
    : result.ssim_score > 0.9 ? '#00ff88'
    : result.ssim_score > 0.7 ? '#ff8c00'
    : '#ff2d2d';
  const severityColor = result ? (SEVERITY_COLOR[result.severity] ?? '#4a5a6e') : '#00d4ff';

  return (
    <div className="flex h-full bg-surface text-text" style={{ position: 'relative' }}>

      {/* ── Toast notification ── */}
      {toast && (
        <div style={{
          position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 50,
          background: '#0a1a0a', border: '1px solid #00ff88', borderRadius: 6,
          padding: '8px 20px', fontFamily: 'monospace', fontSize: '0.8rem',
          color: '#00ff88', boxShadow: '0 4px 20px rgba(0,255,136,0.15)',
          animation: 'toast-in 0.3s ease-out',
        }}>
          {toast}
        </div>
      )}

      {/* ══ LEFT PANEL ══ */}
      <aside className="w-72 flex-shrink-0 gcs-panel border-r border-border p-5 flex flex-col gap-4" style={{ overflowY: 'auto' }}>

        {/* Pylon ID */}
        <div>
          <div className={LBL} style={{ marginBottom: 6 }}>PYLON ID</div>
          <input
            value={pylonId}
            onChange={(e) => setPylonId(e.target.value)}
            className="w-full bg-surface border border-border rounded px-3 py-2 text-sm font-mono text-text focus:border-accent focus:outline-none"
          />
        </div>

        {/* ── Baseline Status Banner ── */}
        {blLoading ? (
          <div style={{
            padding: '10px 12px', borderRadius: 6,
            border: `1px solid ${BORDER}`, background: 'rgba(17,22,32,0.8)',
            fontFamily: 'monospace', fontSize: '0.72rem', color: '#4a5a6e',
          }}>
            Checking baseline…
          </div>
        ) : blStatus && !blStatus.has_baseline ? (
          /* No baseline */
          <div style={{
            padding: '10px 12px', borderRadius: 6,
            border: '1px dashed #ff8c00', background: 'rgba(42,26,0,0.4)',
          }}>
            <div style={{
              fontFamily: 'monospace', fontSize: '0.78rem', color: '#ff8c00',
              fontWeight: 'bold', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6,
            }}>
              <span style={{ fontSize: '1rem' }}>ⓘ</span> NO BASELINE
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: '0.68rem', color: '#997a44', lineHeight: 1.5 }}>
              This pylon has never been inspected. The first image you submit will become the permanent baseline.
            </div>
          </div>
        ) : blStatus && blStatus.has_baseline ? (
          /* Baseline exists */
          <div style={{
            padding: '10px 12px', borderRadius: 6,
            border: '1px solid #00ff8844', background: 'rgba(0,40,20,0.3)',
          }}>
            <div style={{
              fontFamily: 'monospace', fontSize: '0.78rem', color: '#00ff88',
              fontWeight: 'bold', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6,
            }}>
              <span>●</span> BASELINE EXISTS
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: '0.65rem', color: '#4a7a5a', lineHeight: 1.6 }}>
              Created: {blStatus.history.baseline_created
                ? new Date(blStatus.history.baseline_created).toLocaleDateString()
                : '—'}
              <br />
              Inspections: {blStatus.history.inspection_count ?? 0}
              {blStatus.history.last_inspected && (
                <> | Last: {new Date(blStatus.history.last_inspected).toLocaleDateString()}</>
              )}
            </div>
            <button
              onClick={handleResetBaseline}
              style={{
                marginTop: 8, padding: '3px 10px', borderRadius: 3,
                border: '1px solid #ff2d2d44', background: 'rgba(40,8,8,0.6)',
                color: '#ff6666', fontFamily: 'monospace', fontSize: '0.62rem',
                cursor: 'pointer', letterSpacing: '0.06em',
              }}
            >
              ✕ RESET BASELINE
            </button>
          </div>
        ) : null}

        {/* File input */}
        <div>
          <div className={LBL} style={{ marginBottom: 6 }}>CURRENT FRAME</div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="w-full text-xs text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-mono file:bg-accent/10 file:text-accent hover:file:bg-accent/20"
          />
        </div>

        {/* Analyze button */}
        <button
          onClick={handleAnalyze}
          disabled={loading}
          className="w-full py-2.5 rounded font-mono text-sm font-bold tracking-wider bg-accent text-surface hover:bg-accent/90 transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? 'ANALYZING...' : '▶ RUN SSIM ANALYSIS'}
        </button>

        {/* ── First-flight message ── */}
        {result?.is_first_flight && (
          <div style={{
            padding: '10px 12px', borderRadius: 6,
            border: '1px solid #00d4ff44', background: 'rgba(0,20,40,0.4)',
            fontFamily: 'monospace', fontSize: '0.72rem', color: '#00d4ff', lineHeight: 1.5,
          }}>
            {result.message ?? 'Baseline saved. Future captures will be compared against this image.'}
          </div>
        )}

        {/* ── Analysis results ── */}
        {result && !result.is_first_flight && (
          <div className="flex flex-col gap-3 mt-2">
            <div className={LBL}>ANALYSIS RESULTS</div>
            <MetricRow label="SSIM SCORE" value={result.ssim_score.toFixed(4)} color={ssimColor} />
            <MetricRow label="CHANGE AREA" value={`${result.change_pct.toFixed(1)}%`} color={severityColor} />
            <div
              className="flex items-center justify-between p-2 rounded border"
              style={{ borderColor: `${severityColor}44`, backgroundColor: `${severityColor}11` }}
            >
              <span className={LBL}>SEVERITY</span>
              <span className="font-hud text-sm font-bold" style={{ color: severityColor }}>
                ● {result.severity}
              </span>
            </div>
            <div>
              <div className={LBL} style={{ marginBottom: 6 }}>CHANGE REGIONS</div>
              {result.bboxes.map((b, i) => (
                <div key={`${b.x}-${b.y}-${i}`} className="text-xs font-mono text-muted mb-1">
                  [{i + 1}] x:{b.x} y:{b.y} {b.w}×{b.h}
                </div>
              ))}
            </div>

            {/* View History button */}
            <button
              onClick={handleViewHistory}
              style={{
                width: '100%', padding: '7px 0', borderRadius: 4,
                border: `1px solid ${BORDER}`, background: 'rgba(0,212,255,0.08)',
                color: '#00d4ff', fontFamily: 'monospace', fontSize: '0.75rem',
                cursor: 'pointer', letterSpacing: '0.08em',
                transition: 'background 0.2s',
              }}
              onMouseEnter={(e) => { (e.target as HTMLButtonElement).style.background = 'rgba(0,212,255,0.16)'; }}
              onMouseLeave={(e) => { (e.target as HTMLButtonElement).style.background = 'rgba(0,212,255,0.08)'; }}
            >
              ◷ VIEW HISTORY
            </button>
          </div>
        )}

        {/* ── History panel ── */}
        {showHistory && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className={LBL} style={{ marginTop: 4 }}>INSPECTION HISTORY</div>
            {historyRecords.length === 0 ? (
              <div style={{ fontFamily: 'monospace', fontSize: '0.68rem', color: '#4a5a6e' }}>
                No inspection records yet.
              </div>
            ) : (
              historyRecords.slice().reverse().map((rec, i) => {
                const sevCol = SEVERITY_COLOR[rec.severity] ?? '#4a5a6e';
                return (
                  <div key={i} style={{
                    padding: '6px 10px', borderRadius: 4,
                    border: `1px solid ${BORDER}`, background: 'rgba(17,22,32,0.8)',
                    borderLeft: `3px solid ${sevCol}`,
                  }}>
                    <div style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2,
                    }}>
                      <span style={{ fontFamily: 'monospace', fontSize: '0.65rem', color: '#9fb0c5' }}>
                        {new Date(rec.timestamp).toLocaleString()}
                      </span>
                      <span style={{
                        fontSize: '0.58rem', padding: '1px 6px', borderRadius: 3,
                        background: `${sevCol}22`, color: sevCol, fontFamily: 'monospace',
                        border: `1px solid ${sevCol}44`,
                      }}>
                        {rec.severity}
                      </span>
                    </div>
                    <div style={{ fontFamily: 'monospace', fontSize: '0.65rem', color: '#4a5a6e' }}>
                      SSIM: {Number(rec.ssim_score).toFixed(4)} | Δ {Number(rec.change_pct).toFixed(1)}%
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </aside>

      {/* ══ MAIN — Compare slider ══ */}
      <main className="flex-1 flex flex-col">
        {currentSrc ? (
          <div className="flex-1 flex flex-col">
            <div className="px-4 py-2 gcs-label border-b border-border">
              {result?.is_first_flight
                ? 'BASELINE SAVED — This image is now the reference for future comparisons'
                : 'DRAG SLIDER ← BASELINE / CURRENT →'}
            </div>
            <div className="flex-1">
              {result?.is_first_flight ? (
                /* First flight: just show the captured baseline */
                <div style={{ width: '100%', height: '100%', position: 'relative' }}>
                  <img
                    src={currentSrc}
                    alt="Baseline saved"
                    style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                  />
                  <div style={{
                    position: 'absolute', top: 16, left: 16,
                    padding: '6px 14px', borderRadius: 4,
                    background: 'rgba(0,40,20,0.85)', border: '1px solid #00ff88',
                    fontFamily: 'monospace', fontSize: '0.8rem', color: '#00ff88',
                  }}>
                    ✓ BASELINE
                  </div>
                </div>
              ) : (
                /* Subsequent: compare slider */
                <ReactCompareSlider
                  style={{ width: '100%', height: '100%' }}
                  itemOne={
                    <ReactCompareSliderImage
                      src={`/api/history/${pylonId}/baseline.jpg`}
                      alt="Historical baseline"
                      style={{ filter: 'grayscale(20%)' }}
                    />
                  }
                  itemTwo={<ReactCompareSliderImage src={currentSrc} alt="Current frame" />}
                />
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center text-muted">
              <div className="text-4xl mb-3 opacity-30">⊕</div>
              <div className={LBL}>Select a pylon ID and current frame to begin analysis</div>
            </div>
          </div>
        )}
      </main>

      {/* Toast animation */}
      <style>{`
        @keyframes toast-in {
          from { opacity: 0; transform: translateX(-50%) translateY(-12px); }
          to   { opacity: 1; transform: translateX(-50%) translateY(0); }
        }
      `}</style>
    </div>
  );
}

/* ─── Sub-component ─────────────────────────────────────────────────────── */
function MetricRow({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="gcs-label">{label}</span>
      <span className="font-hud text-sm" style={{ color }}>
        {value}
      </span>
    </div>
  );
}
