import React from 'react';
import MouseView from './MouseView.jsx';

export default function MainTab({ hs }) {
  const c = hs.config;
  const active = c?.dpis?.[c.dpiActive] || c?.dpis?.[0];
  return (
    <div className="main-grid">
      {/* {c && (
        <div className="main-status">
          <div className="kv"><span>Device</span><b>{hs.name}</b></div>
          <div className="kv"><span>PID</span><b>0x{hs.pid.toString(16).padStart(4, '0')}</b></div>
          {hs.cidMid && <div className="kv"><span>CID / MID</span><b>{hs.cidMid.cid} / {hs.cidMid.mid}</b></div>}
          <div className="kv"><span>Battery</span><b>{hs.battery ? `${hs.battery.percent}%` : '—'}</b></div>
          <div className="kv"><span>Polling</span><b>{c.pollingHz ?? '?'} Hz</b></div>
          <div className="kv"><span>Active DPI</span><b>{active?.x} ({c.dpiActive + 1}/{c.dpiCount})</b></div>
          <div className="kv"><span>LOD</span><b>{c.lod} mm</b></div>
          <div className="kv"><span>Long Distance</span><b>{hs.longRange ? 'On' : 'Off'}</b></div>
        </div>
      )} */}
      <div className="main-mouse"><MouseView color={hs.color} variant="main" width={200} /></div>
    </div>
  );
}
