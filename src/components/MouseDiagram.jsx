import React from 'react';

// approximate marker positions over model.png (top-view mouse)
const MARKERS = [
  { n: 1, top: '30%', left: '34%' }, // left main
  { n: 2, top: '30%', left: '60%' }, // right main
  { n: 3, top: '20%', left: '47%' }, // wheel
  { n: 4, top: '40%', left: '15%' }, // upper side
  { n: 5, top: '51%', left: '13%' }, // lower side
  { n: 6, top: '62%', left: '47%' }, // dpi / under
];

export default function MouseDiagram({ active = -1 }) {
  return (
    <div className="mouse-wrap">
      <img src="/model.png" alt="mouse" className="mouse-img" draggable={false} />
      {MARKERS.map((m, i) => (
        <span key={m.n} className={`marker ${i === active ? 'on' : ''}`} style={{ top: m.top, left: m.left }}>{m.n}</span>
      ))}
    </div>
  );
}
