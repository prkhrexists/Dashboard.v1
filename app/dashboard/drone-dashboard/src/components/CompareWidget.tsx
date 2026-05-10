import React, { useRef, useState } from 'react';
import { ReactCompareSlider, ReactCompareSliderImage } from 'react-compare-slider';

type AnalysisResult = {
  ssim_score: number;
  change_pct: number;
  severity: 'CRITICAL' | 'HIGH' | 'MODERATE' | 'LOW';
  bboxes: Array<{ x: number; y: number; w: number; h: number }>;
  diff_img?: string;
};

const SEVERITY_COLOR: Record<AnalysisResult['severity'], string> = {
  CRITICAL: '#ff2d2d',
  HIGH: '#ff8c00',
  MODERATE: '#ffcc00',
  LOW: '#00ff88',
};

export function CompareWidget() {
  const [pylonId, setPylonId] = useState('pylon_A3');
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [currentSrc, setCurrentSrc] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleAnalyze = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      alert('Select a current frame first');
      return;
    }

    setLoading(true);
    setDemoMode(false);

    const fd = new FormData();
    fd.append('pylon_id', pylonId);
    fd.append('current_img', file);

    setCurrentSrc(URL.createObjectURL(file));

    try {
      const res = await fetch('/api/analyze-change', { method: 'POST', body: fd });
      if (!res.ok) {
        throw new Error('analysis failed');
      }
      const data = await res.json();
      setResult({
        ssim_score: Number(data.ssim_score ?? 0),
        change_pct: Number(data.change_pct ?? 0),
        severity: data.severity || 'LOW',
        bboxes: Array.isArray(data.bboxes) ? data.bboxes : [],
        diff_img: data.diff_img,
      });
    } catch {
      setDemoMode(true);
      setResult({
        ssim_score: 0.72,
        change_pct: 18.4,
        severity: 'HIGH',
        bboxes: [{ x: 120, y: 80, w: 200, h: 150 }],
      });
    } finally {
      setLoading(false);
    }
  };

  const ssimColor = !result
    ? '#00d4ff'
    : result.ssim_score > 0.9
      ? '#00ff88'
      : result.ssim_score > 0.7
        ? '#ff8c00'
        : '#ff2d2d';
  const severityColor = result ? SEVERITY_COLOR[result.severity] : '#00d4ff';

  return (
    <div className="flex h-full bg-surface text-text">
      <aside className="w-72 flex-shrink-0 gcs-panel border-r border-border p-5 flex flex-col gap-4">
        <div>
          <div className="gcs-label mb-1.5">PYLON ID</div>
          <input
            value={pylonId}
            onChange={(e) => setPylonId(e.target.value)}
            className="w-full bg-surface border border-border rounded px-3 py-2 text-sm font-mono text-text focus:border-accent focus:outline-none"
          />
        </div>

        <div>
          <div className="gcs-label mb-1.5">CURRENT FRAME</div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="w-full text-xs text-muted file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-mono file:bg-accent/10 file:text-accent hover:file:bg-accent/20"
          />
        </div>

        <button
          onClick={handleAnalyze}
          disabled={loading}
          className="w-full py-2.5 rounded font-mono text-sm font-bold tracking-wider bg-accent text-surface hover:bg-accent/90 transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? 'ANALYZING...' : '▶ RUN SSIM ANALYSIS'}
        </button>

        {result && (
          <div className="flex flex-col gap-3 mt-2">
            <div className="gcs-label">ANALYSIS RESULTS</div>
            <MetricRow label="SSIM SCORE" value={result.ssim_score.toFixed(4)} color={ssimColor} />
            <MetricRow label="CHANGE AREA" value={`${result.change_pct.toFixed(1)}%`} color={severityColor} />
            <div
              className="flex items-center justify-between p-2 rounded border"
              style={{ borderColor: `${severityColor}44`, backgroundColor: `${severityColor}11` }}
            >
              <span className="gcs-label">SEVERITY</span>
              <span className="font-hud text-sm font-bold" style={{ color: severityColor }}>
                ● {result.severity}
              </span>
            </div>
            <div>
              <div className="gcs-label mb-1.5">CHANGE REGIONS</div>
              {result.bboxes.map((b, i) => (
                <div key={`${b.x}-${b.y}-${i}`} className="text-xs font-mono text-muted mb-1">
                  [{i + 1}] x:{b.x} y:{b.y} {b.w}×{b.h}
                </div>
              ))}
            </div>
            {demoMode && (
              <div className="text-xs text-warn">DEMO MODE — backend endpoint not yet connected</div>
            )}
          </div>
        )}
      </aside>

      <main className="flex-1 flex flex-col">
        {currentSrc ? (
          <div className="flex-1 flex flex-col">
            <div className="px-4 py-2 gcs-label border-b border-border">
              DRAG SLIDER ← HISTORICAL / CURRENT →
            </div>
            <div className="flex-1">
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
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center text-muted">
              <div className="text-4xl mb-3 opacity-30">⊕</div>
              <div className="gcs-label">Select a pylon ID and current frame to begin analysis</div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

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
