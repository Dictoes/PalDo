import { useId } from 'react'

export default function PalDoMascot({ className }) {
  const instanceId = useId().replace(/:/g, '')
  const headClipId = `${instanceId}-head`
  const bodyClipId = `${instanceId}-body`

  return (
    <svg
      className={className}
      viewBox="80 10 576 650"
      aria-hidden="true"
      focusable="false"
    >
      <style>{`
        .paldo-mascot-outline { stroke: #111; stroke-width: 7; stroke-linejoin: round; stroke-linecap: round; }
        .paldo-mascot-koala { animation: paldo-mascot-bob 2.2s ease-in-out infinite; transform-box: view-box; transform-origin: 365px 630px; }
        .paldo-mascot-head { animation: paldo-mascot-tilt 3.2s ease-in-out infinite; transform-box: view-box; transform-origin: 365px 425px; }
        .paldo-mascot-lids { animation: paldo-mascot-blink 4s infinite; transform-box: fill-box; transform-origin: center; }
        .paldo-mascot-tassel { animation: paldo-mascot-swing 2.2s ease-in-out infinite; transform-box: view-box; transform-origin: 500px 118px; }
        @keyframes paldo-mascot-bob { 0%, 100% { transform: translateY(0) scale(1, 1); } 50% { transform: translateY(-10px) scale(1.01, .99); } }
        @keyframes paldo-mascot-tilt { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(3deg); } }
        @keyframes paldo-mascot-blink { 0%, 92%, 100% { transform: scaleY(0); } 95% { transform: scaleY(1); } }
        @keyframes paldo-mascot-swing { 0%, 100% { transform: rotate(-8deg); } 50% { transform: rotate(9deg); } }
        @media (prefers-reduced-motion: reduce) {
          .paldo-mascot-koala, .paldo-mascot-head, .paldo-mascot-lids, .paldo-mascot-tassel { animation: none; }
        }
      `}</style>
      <defs>
        <clipPath id={headClipId}>
          <ellipse cx="365" cy="285" rx="190" ry="165" />
          <rect x="100" y="95" width="165" height="255" />
          <rect x="465" y="95" width="165" height="255" />
        </clipPath>
        <clipPath id={bodyClipId}>
          <rect x="100" y="405" width="540" height="240" />
        </clipPath>
      </defs>
      <g className="paldo-mascot-koala">
        <g clipPath={`url(#${bodyClipId})`}>
          <image href="/paldo-assistant-base.png" x="0" y="0" width="736" height="736" />
        </g>
        <path className="paldo-mascot-outline" d="M282 442 Q365 458 448 442 L458 556 Q365 604 272 556 Z" fill="#23316b" />
        <polygon className="paldo-mascot-outline" points="328,444 402,444 365,508" fill="#fff" />
        <polygon className="paldo-mascot-outline" points="324,438 366,452 334,484" fill="#fff" />
        <polygon className="paldo-mascot-outline" points="406,438 364,452 396,484" fill="#fff" />
        <polygon className="paldo-mascot-outline" points="365,486 352,502 365,562 378,502" fill="#c0392b" />
        <path className="paldo-mascot-outline" d="M404 520h26v16q0 10-13 15-13-5-13-15z" fill="#f2b632" />
        <circle cx="318" cy="540" r="5" fill="#f2b632" />
        <g className="paldo-mascot-head">
          <g clipPath={`url(#${headClipId})`}>
            <image href="/paldo-assistant-base.png" x="0" y="0" width="736" height="736" />
          </g>
          <g className="paldo-mascot-lids" fill="#959595">
            <circle cx="288" cy="286" r="25" />
            <circle cx="436" cy="286" r="25" />
          </g>
          <path className="paldo-mascot-outline" d="M262 146v44Q365 222 468 190v-44z" fill="#17214d" />
          <polygon className="paldo-mascot-outline" points="365,36 565,104 365,172 165,104" fill="#23316b" />
          <circle className="paldo-mascot-outline" cx="365" cy="104" r="9" fill="#f2b632" style={{ strokeWidth: 4 }} />
          <path d="M365 104 500 118" stroke="#f2b632" strokeWidth="5" strokeLinecap="round" />
          <g className="paldo-mascot-tassel">
            <path d="M500 118v54" stroke="#f2b632" strokeWidth="5" strokeLinecap="round" />
            <path className="paldo-mascot-outline" d="M490 168h20l5 36h-30z" fill="#f2b632" style={{ strokeWidth: 4 }} />
          </g>
        </g>
      </g>
    </svg>
  )
}
