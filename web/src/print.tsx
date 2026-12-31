/* The pieces that every newspaper page is made of. */

export function Row({ left, right }: { left: string; right: string }) {
  return <div className="row-line"><span>{left}</span><span>{right}</span></div>;
}

/** A number cut out of red paper, with the white edge the scissors left. */
export function CutOut({ text, label }: { text: string; label: string }) {
  return (
    <svg className="cutout" viewBox={`0 0 ${text.length * 100 + 40} 236`} role="img" aria-label={label}>
      <text x="20" y="206" className="edge">{text}</text><text x="20" y="206">{text}</text>
    </svg>
  );
}

/** A round rubber stamp with the word across it. */
export function Stamp({ text }: { text: string }) {
  const w = text.length * 33 + 44;
  return (
    <svg className="stamp" viewBox="-160 -120 320 240" role="img" aria-label={text}>
      <g filter="url(#worn-ink)">
        <circle r="104" /><circle r="94" strokeWidth="3" />
        {[-66, -52, 52, 66].map((y) => <path key={y} d={`M${-Math.sqrt(8400 - y * y)} ${y}H${Math.sqrt(8400 - y * y)}`} />)}
        <rect className="band" x={-w / 2} y="-38" width={w} height="76" />
        <text y="26" textAnchor="middle">{text}</text>
      </g>
    </svg>
  );
}

/** The cross and the ring that settle a suspect. */
export function Marker() {
  return (
    <svg className="marker" viewBox="0 0 400 500" preserveAspectRatio="none" aria-hidden>
      <path className="cross" pathLength="1" d="M52 62C140 170 250 290 352 412" />
      <path className="cross two" pathLength="1" d="M345 58C262 160 150 290 60 418" />
      <path className="ring" pathLength="1" d="M236 8C92 -14 -10 96 0 250C8 404 96 470 206 462C338 454 412 330 396 196C380 66 262 -16 128 22C70 42 26 98 14 160" />
    </svg>
  );
}
