import React from 'react';

// numbered marker positions (% of container)
const MARKERS = [
  ['33%', '30%'], ['67%', '30%'], ['50%', '15%'], ['20%', '42%'], ['20%', '53%'], ['86%', '46%'],
];

// lightweight vector mouse (top view) — no bitmap assets
export default function MouseSVG({ color = 'white', markers = false, active = -1, width = 180 }) {
  const body = color === 'black' ? '#26262b' : '#ededf0';
  const edge = color === 'black' ? '#3a3a42' : '#c9c9cf';
  const line = color === 'black' ? '#3f3f47' : '#bdbdc4';
  const side = color === 'black' ? '#1c1c20' : '#d7d7dc';
  return (
    <div className="mouse-svg" style={{ width }}>
      <svg viewBox="0 0 200 300" width="100%" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="mg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color === 'black' ? '#303036' : '#fbfbfc'} />
            <stop offset="1" stopColor={body} />
          </linearGradient>
        </defs>
        {/* body */}
        <path d="M100 6 C150 6 180 46 182 120 C184 190 168 252 138 282 C124 296 112 296 100 296
                 C88 296 76 296 62 282 C32 252 16 190 18 120 C20 46 50 6 100 6 Z"
              fill="url(#mg)" stroke={edge} strokeWidth="2" />
        {/* L/R split + top divider */}
        <path d="M100 10 L100 150" stroke={line} strokeWidth="2" fill="none" />
        <path d="M40 150 C70 140 130 140 160 150" stroke={line} strokeWidth="2" fill="none" />
        {/* scroll wheel */}
        <rect x="92" y="40" width="16" height="46" rx="8" fill={color === 'black' ? '#444' : '#3a3a3e'} />
        <rect x="95" y="30" width="10" height="10" rx="3" fill="#5b9bd5" opacity="0.85" />
        {/* side buttons */}
        <rect x="14" y="118" width="9" height="26" rx="4" fill={side} stroke={edge} />
        <rect x="14" y="150" width="9" height="26" rx="4" fill={side} stroke={edge} />
        {/* logo mark */}
        <path d="M92 182 l16 16 M108 182 l-16 16" stroke={line} strokeWidth="3" />
        {/* dashed lead to button 6 */}
        <path d="M150 168 L188 168" stroke={edge} strokeWidth="1.5" strokeDasharray="3 3" />
      </svg>
      {markers && MARKERS.map(([left, top], i) => (
        <span key={i} className={`m-badge ${i === active ? 'on' : ''}`} style={{ left, top }}>{i + 1}</span>
      ))}
    </div>
  );
}
