import React, { useState, useRef, useEffect } from 'react';
import {
  pollingTiers, LOD, OFF, rgbHex, hexRgb,
  setPolling, setDpiCount, setDpiActive, setLod, setToggle, setDpiValue, setDpiColor,
} from '../schema.js';
import { Panel, Combo, Switch, Radio } from '../ui.jsx';

// DPI row: drag OR type. Local state while editing; writes only on release/commit.
const clampDpi = (v) => Math.max(50, Math.min(26000, Math.round(v / 50) * 50));

function DpiRow({ d, i, active, busy, apply }) {
  const [val, setVal] = useState(d.x);
  const editing = useRef(false);
  useEffect(() => { if (!editing.current) setVal(d.x); }, [d.x]);

  const commit = (raw) => {
    editing.current = false;
    const v = clampDpi(Number(raw) || d.x);
    setVal(v);
    if (v !== d.x) apply(setDpiValue(i, v), `DPI${i + 1} = ${v}`);
  };

  return (
    <div className="dpi-row">
      <input type="color" className="dpi-color" value={rgbHex(d.color)} disabled={busy}
        onChange={(e) => apply(setDpiColor(i, hexRgb(e.target.value)), `DPI${i + 1} color`)} />
      <button className={`dpi-tag ${active ? 'on' : ''}`} disabled={busy} title="set active"
        onClick={() => apply(setDpiActive(i), `active DPI = ${i + 1}`)}>DPI {i + 1}</button>
      <div className="dpi-slider-wrap">
        <input type="range" className="dpi-slider" min={50} max={26000} step={50} value={val} disabled={busy}
          onChange={(e) => setVal(+e.target.value)}
          onPointerDown={() => { editing.current = true; }}
          onPointerUp={(e) => commit(e.target.value)}
          onKeyUp={(e) => commit(e.target.value)} />
        <span className="rng l">50</span><span className="rng r">26000</span>
      </div>
      <input type="number" className="dpi-val-box" min={50} max={26000} step={50} value={val} disabled={busy}
        onFocus={() => { editing.current = true; }}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        onBlur={(e) => commit(e.target.value)} />
    </div>
  );
}

export default function PerformanceTab({ hs }) {
  const c = hs.config;
  const { apply, busy } = hs;
  const n = Math.max(c.dpiCount, 1);
  const tiers = pollingTiers(hs.pid);

  return (
    <div className="perf-grid">
      <Panel className="dpi-panel">
        <div className="panel-head">
          <span className="sec-title">DPI Switcher</span>
          <label className="inline">DPI Stages
            <Combo className="w80" value={String(c.dpiCount)} disabled={busy}
              options={[1, 2, 3, 4].map((v) => ({ value: String(v), label: String(v) }))}
              onChange={(v) => apply(setDpiCount(+v), `DPI stages = ${v}`)} />
          </label>
        </div>
        {c.dpis.slice(0, n).map((d, i) => (
          <DpiRow key={i} d={d} i={i} active={i === c.dpiActive} busy={busy} apply={apply} />
        ))}
      </Panel>

      <div className="perf-bottom">
        <Panel className="poll-panel">
          <div className="sec-title center">Polling Rate{hs.pid === 0x0300 ? ' · 8K' : ''}</div>
          <div className="poll-row">
            {tiers.map((hz) => (
              <div key={hz} className="poll-radio" onClick={() => !busy && apply(setPolling(hz), `Polling = ${hz}`)}>
                <span className={`radio-dot ${c.pollingHz === hz ? 'on' : ''}`} />
                <span className="poll-lbl">{hz}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel className="lod-panel">
          <div className="lod-grid">
            <div className="lod-left">
              <div className="sec-title">LOD</div>
              <div className="row gap8" style={{ marginTop: 10 }}>
                <Radio on={c.lod === 1} label="1mm" disabled={busy} onChange={() => apply(setLod(1), 'LOD = 1mm')} />
                <Radio on={c.lod === 2} label="2mm" disabled={busy} onChange={() => apply(setLod(2), 'LOD = 2mm')} />
              </div>
            </div>
            <div className="lod-right">
              {[
                ['Ripple Control', c.ripple, (v) => apply(setToggle(OFF.ripple, v), `Ripple = ${v}`)],
                ['Angle Snapping', c.angleSnap, (v) => apply(setToggle(OFF.angleSnap, v), `Angle = ${v}`)],
                ['High Performance', c.highPerf, (v) => apply(setToggle(OFF.highPerf, v), `High Perf = ${v}`)],
                ['Long Distance Mode', hs.longRange, (v) => hs.setLong(v)],
              ].map(([label, on, fn]) => (
                <div className="setting-row sm" key={label}><span className="fld-lbl sm">{label}</span>
                  <Switch on={on} disabled={busy} onChange={fn} /></div>
              ))}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
