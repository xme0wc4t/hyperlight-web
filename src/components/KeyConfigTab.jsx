import React, { useRef, useState } from 'react';
import {
  OFF, SLEEP_OPTIONS, BUTTON_OFFSETS, BUTTON_FUNCS, buttonFuncKey,
  setToggle, setSleepTime, setDebounce, setButton,
} from '../schema.js';
import { Panel, Combo, Switch } from '../ui.jsx';
import MouseView from './MouseView.jsx';
import RemapMenu from './RemapMenu.jsx';

function curLabel(b) {
  const k = buttonFuncKey(b);
  if (k) return BUTTON_FUNCS[k].label;
  if (b.type === 0 && b.code === 0) return 'Disabled';
  return `Custom (${[b.type, b.code, b.mod].map((v) => v.toString(16).padStart(2, '0')).join(' ')})`;
}

export default function KeyConfigTab({ hs }) {
  const c = hs.config;
  const { apply, busy } = hs;
  const [hover, setHover] = useState(-1);
  const fileRef = useRef(null);

  const pick = (i) => (key, writable) => {
    if (writable) apply(setButton(i, key), `Button ${i + 1} → ${BUTTON_FUNCS[key]?.label || key}`);
  };

  return (
    <div className="kc-grid">
      <Panel className="kc-buttons">
        {BUTTON_OFFSETS.map((off, i) => {
          // read and write must use the SAME slot: flash index = (offset - 0x60) / 4
          const b = c.buttons[(off - OFF.buttons) / 4] || { type: 0, code: 0, mod: 0 };
          return (
            <div className="btn-row" key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(-1)}>
              <span className="badge">{i + 1}</span>
              <RemapMenu label={curLabel(b)} disabled={busy} onPick={pick(i)} />
            </div>
          );
        })}
      </Panel>

      <div className="kc-mouse">
        <MouseView color={hs.color} markers active={hover} width={300} />
      </div>

      <Panel className="kc-settings">
        <div className="setting-row"><span className="fld-lbl">Motion Sync</span>
          <Switch on={c.motionSync} disabled={busy} onChange={(v) => apply(setToggle(OFF.motionSync, v), `Motion Sync = ${v}`)} />
        </div>
        <div className="setting-row"><span className="fld-lbl">Debounce Time</span>
          <Combo className="w160" value={String(c.debounce ?? 0)} disabled={busy}
            options={Array.from({ length: 9 }, (_, ms) => ({ value: String(ms), label: `${ms} ms` }))}
            onChange={(v) => apply(setDebounce(+v), `Debounce = ${v}ms`)} />
        </div>
        <div className="setting-row"><span className="fld-lbl">Auto Sleep</span>
          <div className="row gap8">
            <Combo className="w120" value={String(c.sleepUnits ?? 30)} disabled={busy || !c.autoSleep}
              options={SLEEP_OPTIONS.map((o) => ({ value: String(o.units), label: o.label }))}
              onChange={(v) => apply(setSleepTime(+v), 'Sleep time')} />
            <Switch on={c.autoSleep} disabled={busy} onChange={(v) => apply(setToggle(OFF.autoSleep, v), `Auto Sleep = ${v}`)} />
          </div>
        </div>
      </Panel>

      <Panel className="kc-profile">
        <Combo value={String(hs.profile)} disabled={busy}
          options={[0, 1, 2, 3].map((i) => ({ value: String(i), label: `Profile ${i + 1}` }))}
          onChange={(v) => hs.switchProfile(+v)} />
        <div className="row gap8">
          <button className="hbtn" disabled={busy} onClick={() => fileRef.current?.click()}>Import ⤓</button>
          <button className="hbtn" disabled={busy} onClick={hs.exportProfile}>Export ⤴</button>
        </div>
        <button className="hbtn" disabled={busy}
          onClick={() => { if (confirm('คืนค่าโรงงานทั้งหมด?')) hs.restore(); }}>Restore ↺</button>
        <input ref={fileRef} type="file" accept=".bin" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f && confirm(`เขียนโปรไฟล์จาก ${f.name} ลงเมาส์?`)) hs.importProfile(f); e.target.value = ''; }} />
      </Panel>
    </div>
  );
}
