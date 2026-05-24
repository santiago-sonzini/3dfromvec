'use client';

import { useState, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import * as THREE from 'three';
import { exportSTL } from '@/lib/stlExporter';
import { CurveMode } from '@/lib/heightCurve';

const ThreeViewer = dynamic(() => import('@/components/ThreeViewer'), { ssr: false });

const CURVE_MODES: { value: CurveMode; label: string; desc: string }[] = [
  { value: 'linear',      label: 'LINEAR',  desc: 'direct brightness → depth' },
  { value: 'exponential', label: 'EXPO',    desc: 'exaggerated highlights' },
  { value: 'logarithmic', label: 'LOG',     desc: 'compressed darks' },
  { value: 'stepped',     label: 'STEPPED', desc: '5 discrete layers' },
];

export interface ShapeInfo {
  index: number;
  fill: string;
  brightness: number;
  depth: number;
}

export interface SessionJSON {
  version: 1;
  fileName: string;
  maxDepth: number;
  curveMode: CurveMode;
  brightTall: boolean;
  shapes: ShapeInfo[];
}

export default function Home() {
  const [svgString, setSvgString]     = useState<string | null>(null);
  const [maxDepth, setMaxDepth]       = useState(40);
  const [curveMode, setCurveMode]     = useState<CurveMode>('linear');
  const [brightTall, setBrightTall]   = useState(false);
  const [overrides, setOverrides]     = useState<Record<number, number>>({});
  const [selected, setSelected]       = useState<Set<number>>(new Set());
  const [overlayPos, setOverlayPos]   = useState<{ x: number; y: number } | null>(null);
  const [inputValue, setInputValue]   = useState('');
  const [fileName, setFileName]       = useState('');
  const [pathCount, setPathCount]     = useState(0);
  const [showLabels, setShowLabels]   = useState(false);
  const [viewMode, setViewMode]       = useState<'preview' | 'sections'>('preview');
  const [exporting, setExporting]     = useState(false);
  const sceneRef     = useRef<THREE.Scene | null>(null);
  const shapeInfoRef = useRef<ShapeInfo[]>([]);
  const jsonImportRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    const text = await file.text();
    if (!text.includes('<svg')) return;
    setSvgString(text);
    setFileName(file.name);
    setOverrides({});
    setSelected(new Set());
    setOverlayPos(null);
  };

  const handleMeshClick = useCallback((info: {
    meshIndex: number; screenX: number; screenY: number; depth: number; shiftKey: boolean;
  }) => {
    if (info.meshIndex === -1) {
      setSelected(new Set());
      setOverlayPos(null);
      return;
    }
    setSelected(prev => {
      const next = new Set(prev);
      if (info.shiftKey) {
        if (next.has(info.meshIndex)) next.delete(info.meshIndex);
        else next.add(info.meshIndex);
      } else {
        if (next.size === 1 && next.has(info.meshIndex)) {
          next.clear();
          setOverlayPos(null);
          return next;
        }
        next.clear();
        next.add(info.meshIndex);
      }
      return next;
    });
    setOverlayPos({ x: info.screenX, y: info.screenY });
    setInputValue('');
  }, []);

  const applyOverride = () => {
    const val = parseFloat(inputValue);
    if (isNaN(val) || val < 0) return;
    const clamped = Math.min(200, Math.max(0, val));
    const updates: Record<number, number> = {};
    selected.forEach(idx => { updates[idx] = clamped; });
    setOverrides(prev => ({ ...prev, ...updates }));
    setInputValue('');
  };

  // Export JSON with all shape info
  const handleExportJSON = () => {
    if (!svgString || shapeInfoRef.current.length === 0) return;
    const session: SessionJSON = {
      version: 1,
      fileName,
      maxDepth,
      curveMode,
      brightTall,
      shapes: shapeInfoRef.current.map(s => ({
        ...s,
        depth: overrides[s.index] !== undefined ? overrides[s.index] : s.depth,
      })),
    };
    const blob = new Blob([JSON.stringify(session, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.replace('.svg', '') + '_relief.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Import JSON and apply overrides
  const handleImportJSON = async (file: File) => {
    try {
      const text = await file.text();
      const session: SessionJSON = JSON.parse(text);
      if (session.version !== 1 || !Array.isArray(session.shapes)) {
        alert('Invalid session file.');
        return;
      }
      setMaxDepth(session.maxDepth);
      setCurveMode(session.curveMode);
      setBrightTall(session.brightTall);
      const newOverrides: Record<number, number> = {};
      session.shapes.forEach(s => { newOverrides[s.index] = s.depth; });
      setOverrides(newOverrides);
      setSelected(new Set());
      setOverlayPos(null);
    } catch {
      alert('Failed to parse JSON file.');
    }
  };

  const handleExportSTL = async () => {
    if (!sceneRef.current) return;
    setExporting(true);
    await new Promise(r => setTimeout(r, 50));
    const blob = exportSTL(sceneRef.current);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.replace('.svg', '') + '_relief.stl';
    a.click();
    URL.revokeObjectURL(url);
    setExporting(false);
  };

  const overlayX = overlayPos
    ? Math.min(overlayPos.x + 12, (typeof window !== 'undefined' ? window.innerWidth - 260 : 900) - 230)
    : 0;
  const overlayY = overlayPos ? Math.max(overlayPos.y - 40, 8) : 0;

  return (
    <div style={{ display: 'flex', height: '100vh', background: '#0a0a0a', overflow: 'hidden' }}>

      {/* SIDEBAR */}
      <div style={{ width: 260, minWidth: 260, borderRight: '1px solid #1c1c1c', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>

        <div style={{ padding: '20px', borderBottom: '1px solid #1c1c1c' }}>
          <div style={{ fontSize: 10, color: '#444', letterSpacing: '0.15em', marginBottom: 4 }}>SVG RELIEF</div>
          <div style={{ fontSize: 18, color: '#d4cfc8', fontWeight: 300 }}>
            flat → <span style={{ color: '#c8b99a' }}>3D</span>
          </div>
        </div>

        {/* File */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #1c1c1c' }}>
          <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 10 }}>SOURCE FILE</div>
          <input
            type="file" accept=".svg,image/svg+xml"
            style={{ width: '100%', color: '#d4cfc8', fontSize: 11, cursor: 'pointer' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''; }}
          />
          {fileName && (
            <div style={{ fontSize: 9, color: '#555', marginTop: 8, wordBreak: 'break-all' }}>
              {fileName} · {pathCount} shapes
            </div>
          )}
        </div>

        {/* Direction */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #1c1c1c' }}>
          <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 10 }}>DIRECTION</div>
          <div style={{ display: 'flex', gap: 6 }}>
            {[{ val: false, label: 'DARK TALL' }, { val: true, label: 'BRIGHT TALL' }].map(opt => (
              <button key={String(opt.val)} onClick={() => setBrightTall(opt.val)} style={{
                flex: 1, padding: '7px 6px', fontSize: 9, letterSpacing: '0.06em',
                background: brightTall === opt.val ? '#1a1810' : 'transparent',
                border: `1px solid ${brightTall === opt.val ? '#c8b99a44' : '#1c1c1c'}`,
                color: brightTall === opt.val ? '#c8b99a' : '#444',
                borderRadius: 3, cursor: 'pointer', fontFamily: 'inherit',
              }}>{opt.label}</button>
            ))}
          </div>
        </div>

        {/* Curve */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #1c1c1c' }}>
          <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 10 }}>HEIGHT CURVE</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {CURVE_MODES.map(c => (
              <button key={c.value} onClick={() => setCurveMode(c.value)} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '6px 10px',
                background: curveMode === c.value ? '#1a1810' : 'transparent',
                border: `1px solid ${curveMode === c.value ? '#c8b99a44' : '#1c1c1c'}`,
                borderRadius: 3, cursor: 'pointer', fontFamily: 'inherit',
              }}>
                <span style={{ fontSize: 10, color: curveMode === c.value ? '#c8b99a' : '#555' }}>{c.label}</span>
                <span style={{ fontSize: 9, color: '#333' }}>{c.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Max depth */}
        <div style={{ padding: '16px 20px', borderBottom: '1px solid #1c1c1c' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
            <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em' }}>MAX DEPTH</div>
            <div style={{ fontSize: 10, color: '#c8b99a' }}>{maxDepth} mm</div>
          </div>
          <input type="range" min={1} max={200} step={1} value={maxDepth}
            onChange={e => setMaxDepth(Number(e.target.value))} style={{ width: '100%' }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
            <span style={{ fontSize: 9, color: '#2a2a2a' }}>1</span>
            <span style={{ fontSize: 9, color: '#2a2a2a' }}>200 mm</span>
          </div>
        </div>

        {/* View mode toggle */}
        {svgString && (
          <div style={{ padding: '12px 20px', borderBottom: '1px solid #1c1c1c' }}>
            <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em', marginBottom: 8 }}>VIEW</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[
                { val: 'preview',  label: 'PREVIEW' },
                { val: 'sections', label: 'SECTIONS' },
              ].map(opt => (
                <button
                  key={opt.val}
                  onClick={() => setViewMode(opt.val as 'preview' | 'sections')}
                  style={{
                    flex: 1, padding: '7px 6px', fontSize: 9, letterSpacing: '0.08em',
                    background: viewMode === opt.val ? '#0a1a2a' : 'transparent',
                    border: `1px solid ${viewMode === opt.val ? '#3a5f8a' : '#1c1c1c'}`,
                    color: viewMode === opt.val ? '#4a8abf' : '#444',
                    borderRadius: 3, cursor: 'pointer', fontFamily: 'inherit',
                  }}
                >{opt.label}</button>
              ))}
            </div>
            {viewMode === 'preview' && (
              <button onClick={() => setShowLabels(v => !v)} style={{
                width: '100%', marginTop: 8, padding: '6px 10px', fontSize: 9, letterSpacing: '0.1em',
                background: showLabels ? '#1a1810' : 'transparent',
                border: `1px solid ${showLabels ? '#c8b99a44' : '#1c1c1c'}`,
                color: showLabels ? '#c8b99a' : '#444',
                borderRadius: 3, cursor: 'pointer', fontFamily: 'inherit',
              }}>
                {showLabels ? '◉ LABELS ON' : '◎ LABELS OFF'}
              </button>
            )}
          </div>
        )}

        {/* Overrides list */}
        {Object.keys(overrides).length > 0 && (
          <div style={{ padding: '16px 20px', borderBottom: '1px solid #1c1c1c', flex: 1, overflow: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ fontSize: 9, color: '#444', letterSpacing: '0.12em' }}>OVERRIDES ({Object.keys(overrides).length})</div>
              <button onClick={() => setOverrides({})} style={{
                fontSize: 9, color: '#555', background: 'none', border: 'none', cursor: 'pointer', fontFamily: 'inherit',
              }}>RESET ALL</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 120, overflow: 'auto' }}>
              {Object.entries(overrides).map(([idx, depth]) => (
                <div key={idx} style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 9, color: '#444' }}>#{idx}</span>
                  <span style={{ fontSize: 9, color: '#c8b99a' }}>{(depth as number).toFixed(1)} mm</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Export / Import */}
        <div style={{ padding: '16px 20px', marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          {/* JSON row */}
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              onClick={handleExportJSON}
              disabled={!svgString}
              style={{
                flex: 1, padding: '8px 0', fontSize: 9, letterSpacing: '0.1em',
                background: svgString ? '#1a2a1a' : '#111',
                color: svgString ? '#6abf6a' : '#333',
                border: `1px solid ${svgString ? '#2a4a2a' : '#1a1a1a'}`,
                borderRadius: 3, cursor: svgString ? 'pointer' : 'not-allowed', fontFamily: 'inherit',
              }}
            >↓ JSON</button>
            <button
              onClick={() => jsonImportRef.current?.click()}
              style={{
                flex: 1, padding: '8px 0', fontSize: 9, letterSpacing: '0.1em',
                background: '#1a1a2a', color: '#6a6abf',
                border: '1px solid #2a2a4a',
                borderRadius: 3, cursor: 'pointer', fontFamily: 'inherit',
              }}
            >↑ JSON</button>
            <input
              ref={jsonImportRef} type="file" accept=".json"
              style={{ display: 'none' }}
              onChange={e => { const f = e.target.files?.[0]; if (f) handleImportJSON(f); e.target.value = ''; }}
            />
          </div>

          {/* STL */}
          <button onClick={handleExportSTL} disabled={!svgString || exporting} style={{
            width: '100%', padding: 10,
            background: svgString ? '#c8b99a' : '#1a1a1a',
            color: svgString ? '#0a0a0a' : '#333',
            border: 'none', borderRadius: 3,
            cursor: svgString ? 'pointer' : 'not-allowed',
            fontSize: 10, letterSpacing: '0.15em', fontFamily: 'inherit',
          }}>
            {exporting ? 'GENERATING…' : 'EXPORT STL'}
          </button>
        </div>
      </div>

      {/* VIEWER */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {!svgString && (
          <div style={{
            position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center', zIndex: 2, pointerEvents: 'none',
          }}>
            <div style={{ fontSize: 11, color: '#2a2a2a', marginBottom: 8 }}>NO FILE LOADED</div>
            <div style={{ fontSize: 10, color: '#1e1e1e' }}>upload an SVG to begin</div>
          </div>
        )}

        <ThreeViewer
          svgString={svgString}
          maxDepth={maxDepth}
          curveMode={curveMode}
          brightTall={brightTall}
          overrides={overrides}
          selected={selected}
          showLabels={showLabels}
          viewMode={viewMode}
          onSceneReady={scene => { sceneRef.current = scene; }}
          onMeshClick={handleMeshClick}
          onPathCount={setPathCount}
          onShapeInfo={info => { shapeInfoRef.current = info; }}
        />

        {/* Selection overlay */}
        {selected.size > 0 && overlayPos && (
          <div style={{
            position: 'absolute', left: overlayX, top: overlayY,
            background: '#111111', border: '1px solid #3a5f8a',
            borderRadius: 4, padding: '12px 14px', width: 210,
            zIndex: 100, pointerEvents: 'auto',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontSize: 9, color: '#4a8abf', letterSpacing: '0.1em' }}>
                {selected.size} SHAPE{selected.size > 1 ? 'S' : ''} SELECTED
              </span>
              <button onClick={() => { setSelected(new Set()); setOverlayPos(null); }} style={{
                fontSize: 9, color: '#444', background: 'none', border: 'none', cursor: 'pointer',
              }}>✕</button>
            </div>
            <div style={{ fontSize: 9, color: '#444', marginBottom: 6, letterSpacing: '0.08em' }}>SET DEPTH (mm)</div>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="number" min={0} max={200} step={0.1}
                value={inputValue}
                placeholder="0 – 200"
                onChange={e => setInputValue(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') applyOverride(); }}
                style={{
                  flex: 1, padding: '6px 8px',
                  background: '#0a0a0a', border: '1px solid #2a2a2a',
                  borderRadius: 3, color: '#d4cfc8', fontSize: 12,
                  fontFamily: 'inherit', outline: 'none',
                }}
                autoFocus
              />
              <button onClick={applyOverride} style={{
                padding: '6px 10px', background: '#4a8abf', border: 'none',
                borderRadius: 3, color: '#fff', fontSize: 9, letterSpacing: '0.08em',
                cursor: 'pointer', fontFamily: 'inherit',
              }}>APPLY</button>
            </div>
            <div style={{ fontSize: 9, color: '#2a2a2a', marginTop: 6 }}>shift+click to add to selection</div>
          </div>
        )}

        {svgString && (
          <div style={{
            position: 'absolute', bottom: 16, right: 16,
            fontSize: 9, color: '#2a2a2a', letterSpacing: '0.1em', lineHeight: 1.8, textAlign: 'right',
          }}>
            <div>DRAG — ORBIT</div>
            <div>SCROLL — ZOOM</div>
            <div>CLICK — SELECT</div>
            <div>SHIFT+CLICK — MULTI</div>
          </div>
        )}
      </div>
    </div>
  );
}