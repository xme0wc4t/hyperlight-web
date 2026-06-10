import React, { useState } from 'react';
import { useHitscan } from './useHitscan.js';
import PerformanceTab from './components/PerformanceTab.jsx';
import KeyConfigTab from './components/KeyConfigTab.jsx';
import MainTab from './components/MainTab.jsx';

const TABS = [
  { id: 'Main', label: 'Main' },
  { id: 'Key', label: 'Key Configuration' },
  { id: 'Perf', label: 'Performance' },
];

export default function App() {
  const hs = useHitscan();
  const [tabId, setTabId] = useState('Key');

  // not connected → Connect screen only (no tabs / menu)
  if (!hs.connected) {
    return (
      <div className="connect-screen">
        <div className="connect-box">
          <div className="logo lg"><span className="logo-x">✕</span> HITSCAN</div>
          <p className="connect-hint">เชื่อมต่อเมาส์ Hitscan เพื่อเริ่มตั้งค่า</p>
          <button className="btn primary lg" onClick={hs.connect}>Connect</button>
          {hs.error && <p className="connect-err">{hs.error}</p>}
          <p className="connect-sub">เปิดผ่าน localhost / https ใน Chrome หรือ Edge · VID 0x3770</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="logo"><span className="logo-x">✕</span> HITSCAN</div>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t.id} className={`navtab ${tabId === t.id ? 'active' : ''}`} onClick={() => setTabId(t.id)}>{t.label}</button>
          ))}
        </nav>
        <div className="topright">
          <span className="pairing">Receiver Pairing</span>
          {hs.battery && (
            <span className="batt" title={`raw ${hs.battery.raw?.map((b) => b.toString(16).padStart(2, '0')).join(' ')}`}>
              <span className="batt-ico"><span className="batt-fill" style={{ width: `${hs.battery.percent}%` }} /></span>
              {hs.battery.percent}%
            </span>
          )}
        </div>
      </header>

      <main className="content">
        {!hs.config && tabId !== 'Main' && <div className="hint-center">กำลังอ่านค่า...</div>}
        {hs.config && tabId === 'Key' && <KeyConfigTab hs={hs} />}
        {hs.config && tabId === 'Perf' && <PerformanceTab hs={hs} />}
        {tabId === 'Main' && <MainTab hs={hs} />}
      </main>
    </div>
  );
}
