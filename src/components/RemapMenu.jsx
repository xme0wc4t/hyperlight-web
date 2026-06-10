import React, { useState, useRef, useEffect } from 'react';
import { REMAP_TREE } from '../schema.js';

// categorized remap dropdown (flow layout, no absolute coords)
export default function RemapMenu({ label, disabled, onPick }) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e) => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setSub(null); } };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const pick = (key, writable) => { setOpen(false); setSub(null); onPick(key, writable); };

  return (
    <div className="remap" ref={ref}>
      <button className="combo-frame remap-btn" disabled={disabled} onClick={() => setOpen((o) => !o)}>
        <span className="remap-label">{label}</span><span className="combo-chev">⌄</span>
      </button>
      {open && (
        <div className="remap-menu">
          {REMAP_TREE.map((node, i) => node.kind === 'item' ? (
            <div key={i} className="remap-item" onClick={() => pick(node.key, true)}>{node.label}</div>
          ) : (
            <div key={i} className="remap-sub" onMouseEnter={() => setSub(i)} onClick={() => setSub(sub === i ? null : i)}>
              <span>{node.label}</span><span className="arrow">›</span>
              {sub === i && (
                <div className="remap-flyout">
                  {node.writable === false && <div className="remap-note">ยังไม่เปิดเขียน</div>}
                  {node.items.map((it) => (
                    <div key={it.key} className={`remap-item ${node.writable === false ? 'dim' : ''}`}
                      onClick={(e) => { e.stopPropagation(); pick(it.key, node.writable !== false); }}>{it.label}</div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
