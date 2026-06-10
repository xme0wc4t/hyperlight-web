import React from 'react';

// flow-layout primitives (no absolute x/y positioning)

export const Panel = ({ className = '', children, ...p }) => (
  <section className={`panel ${className}`} {...p}>{children}</section>
);

export function Combo({ value, options, onChange, disabled, center = true, className = '' }) {
  return (
    <div className={`combo-frame ${className}`}>
      <select className={`combo ${center ? 'c' : ''}`} value={value} disabled={disabled}
        onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <span className="combo-chev">⌄</span>
    </div>
  );
}

export function Switch({ on, onChange, disabled }) {
  return (
    <button className={`switch ${on ? 'on' : ''}`} disabled={disabled}
      onClick={() => onChange(!on)} aria-pressed={on}><span className="knob" /></button>
  );
}

export function Radio({ on, label, onChange, disabled }) {
  return (
    <label className="radio-wrap" onClick={() => !disabled && onChange()}>
      <span className={`radio-dot ${on ? 'on' : ''}`} />
      <span className="radio-lbl">{label}</span>
    </label>
  );
}
