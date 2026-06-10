import React from 'react';

// marker positions tuned for the real mouse-top asset (MouseButton1)
const MARKERS = [
  ['35%', '31%'], ['66%', '31%'], ['50%', '17%'], ['25%', '49%'], ['26%', '62%'], ['82%', '46%'],
];

// real mouse image (white/black) — the only bitmap we keep; chrome stays CSS
export default function MouseView({ color = 'white', markers = false, active = -1, width = 260, variant = 'top' }) {
  const src = variant === 'top'
    ? (color === 'black' ? '/assets/mouse-top-black.png' : '/assets/mouse-top.png')
    : (color === 'black' ? '/assets/mouse-main-black.png' : '/assets/mouse-main.png');
  return (
    <div className="mouse-view" style={{ width }}>
      <img src={src} alt="mouse" style={{ width: '100%', display: 'block' }} draggable={false} />
      {markers && MARKERS.map(([left, top], i) => (
        <span key={i} className={`m-badge ${i === active ? 'on' : ''}`} style={{ left, top }}>{i + 1}</span>
      ))}
    </div>
  );
}
