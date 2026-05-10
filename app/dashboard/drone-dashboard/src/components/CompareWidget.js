import React, { useRef, useState } from 'react';
import { ReactCompareSlider, ReactCompareSliderImage } from 'react-compare-slider';

const SEVERITY_COLOR = {
  LOW: '#00ff88',
  MODERATE: '#ffcc00',
  HIGH: '#ff8c00',
  CRITICAL: '#ff2d2d',
};

export function CompareWidget() {
  const [pylonId, setPylonId] = useState('pylon_A3');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [currentSrc, setCurrentSrc] = useState(null);
  const fileRef = useRef(null);

  const handleAnalyze = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      alert('Select a current frame first');
      return;
    }

    setLoading(true);
    const fd = new FormData();
    fd.append('pylon_id', pylonId);
    fd.append('current_img', file);

    setCurrentSrc(URL.createObjectURL(file));

    const res = await fetch('/api/analyze-change', { method: 'POST', body: fd });
    const data = await res.json();
    setResult(data);
    setLoading(false);
  };

  const sevColor = result ? SEVERITY_COLOR[result.severity] : '#00d4ff';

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

            <MetricRow
              label="SSIM SCORE"
              value={Number(result.ssim_score).toFixed(4)}
              color={result.ssim_score > 0.9 ? '#00ff88' : '#ff8c00'}
            />

            <MetricRow
              label="CHANGE AREA"
              value={`${Number(result.change_pct).toFixed(1)}%`}
              color={sevColor}
            />

            <div
              className="flex items-center justify-between p-2 rounded border"
              style={{ borderColor: `${sevColor}44`, backgroundColor: `${sevColor}11` }}
            >
              <span className="gcs-label">SEVERITY</span>
              <span className="font-hud text-sm font-bold" style={{ color: sevColor }}>
                ● {result.severity}
              </span>
            </div>

            <div>
              <div className="gcs-label mb-1.5">CHANGE REGIONS</div>
              {(result.bboxes || []).slice(0, 5).map((b, i) => (
                <div key={`${b.x}-${b.y}-${i}`} className="text-xs font-mono text-muted mb-1">
                  [{i + 1}] x:{b.x} y:{b.y} {b.w}×{b.h}px
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>

      <main className="flex-1 flex flex-col">
        {currentSrc && result ? (
          <>
            <div className="px-4 py-2 gcs-label border-b border-border">
              DRAG SLIDER ← HISTORICAL / CURRENT → | DIFF HEATMAP ON RIGHT
            </div>
            <div className="flex flex-1 overflow-hidden">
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
              <div className="w-1/3 flex-shrink-0 border-l border-border bg-black">
                <img
                  src={`data:image/png;base64,${result.diff_img}`}
                  alt="Diff heatmap"
                  className="w-full h-full object-contain"
                />
              </div>
            </div>
          </>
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

function MetricRow({ label, value, color }) {
  return (
    <div className="flex items-center justify-between">
      <span className="gcs-label">{label}</span>
      <span className="font-hud text-sm" style={{ color }}>
        {value}
      </span>
    </div>
  );
}
