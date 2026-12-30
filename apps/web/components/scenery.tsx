/** Ana sayfanın manzara çizimi: gökyüzü, güneş, dağlar, deniz, çamlar ve yolda bir karavan. */
export function Scenery() {
  const pine = (x: number, y: number, k: number, fill: string) => (
    <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
      <rect x="-5" y="-6" width="10" height="26" fill="#7a4a2b" />
      <path d="M0-110 30-62H-30zM0-82 38-28H-38zM0-52 46 4H-46z" fill={fill} />
    </g>
  );
  const cloud = (x: number, y: number, k: number, className: string) => (
    <g transform={`translate(${x} ${y}) scale(${k})`}>
      <g className={className} fill="#fff" opacity=".92">
        <ellipse cx="0" cy="0" rx="56" ry="20" />
        <ellipse cx="-16" cy="-14" rx="26" ry="20" />
        <ellipse cx="18" cy="-10" rx="22" ry="17" />
      </g>
    </g>
  );
  return (
    <svg className="scenery" viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3fb6e8" />
          <stop offset="0.65" stopColor="#a9e4f2" />
          <stop offset="1" stopColor="#ffe9b0" />
        </linearGradient>
      </defs>
      <rect width="1200" height="420" fill="url(#sky)" />
      <circle cx="1010" cy="92" r="72" fill="#ffd54a" opacity=".3" />
      <circle cx="1010" cy="92" r="48" fill="#ffc53d" />
      {cloud(860, 70, 0.9, "drift")}
      {cloud(780, 160, 0.6, "drift slow")}
      {cloud(1120, 150, 0.5, "drift")}
      <path d="M0 300 170 150l130 110 170-160 190 190 120-90 140 110 120-130 160 150v90H0z" fill="#5fb3a1" />
      <path d="m470 100 46 46-24-6-18 16-20-18-24 8zM170 150l38 32-20-4-18 12-16-12-20 6z" fill="#fff" />
      <path d="M0 300c150-50 290-40 430-8s280 20 420-18 250-20 350 10v60H0z" fill="#2e9e6b" />
      <path d="M760 330h440v40H760z" fill="#1f9bc4" />
      <path d="M800 342h60M930 352h80M1070 340h70" stroke="#bfeaf5" strokeWidth="5" strokeLinecap="round" />
      <path d="M0 340c200-30 400 10 600 6s380-30 600-4v78H0z" fill="#7cc24f" />
      <path d="M0 378h1200v30H0z" fill="#5b5147" />
      <path d="M20 393h1160" stroke="#ffe08a" strokeWidth="4" strokeDasharray="34 26" />
      {[
        [60, 352, 1.15, "#1c7a4f"],
        [115, 360, 0.8, "#2a9460"],
        [172, 350, 0.95, "#17694a"],
        [640, 356, 0.7, "#1c7a4f"],
        [682, 362, 0.5, "#2a9460"],
        [1150, 358, 1, "#17694a"],
      ].map(([x, y, k, fill]) => pine(x as number, y as number, k as number, fill as string))}
      <g className="camper">
        <g transform="translate(820 262)">
        <g className="bob">
          <path d="M0 34q0-24 24-24h170q34 0 52 34l20 36 30 12q14 5 14 22v20H0z" fill="#fff8ea" />
          <path d="M0 92h310v18H0z" fill="#f26a2e" />
          <path d="M0 110h310v8H0z" fill="#ffc53d" />
          <rect x="24" y="34" width="56" height="38" rx="8" fill="#8fd3ea" stroke="#3a4a52" strokeWidth="3" />
          <rect x="96" y="34" width="56" height="38" rx="8" fill="#8fd3ea" stroke="#3a4a52" strokeWidth="3" />
          <path d="M206 34h6q20 0 32 24l14 24h-52z" fill="#8fd3ea" stroke="#3a4a52" strokeWidth="3" />
          <path d="M36 10 52-6h100l16 16z" fill="#f26a2e" />
        </g>
        {[64, 250].map((x) => (
          <g key={x}>
            <circle cx={x} cy="128" r="23" fill="#23282b" />
            <circle cx={x} cy="128" r="10" fill="#cfd6d8" />
          </g>
        ))}
        </g>
      </g>
    </svg>
  );
}
