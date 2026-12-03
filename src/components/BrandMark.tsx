export function BrandMark({ large = false }: { large?: boolean }) {
  return (
    <div className={large ? "brand brand-large" : "brand"}>
      {large ? (
        <div className="radar" aria-hidden>
          <div className="radar-ring ring-1" />
          <div className="radar-ring ring-2" />
          <div className="radar-ring ring-3" />
          <svg className="sweep-arm" viewBox="0 0 200 200">
            <defs>
              <linearGradient
                id="sweep"
                x1="100"
                y1="100"
                x2="180"
                y2="40"
                gradientUnits="userSpaceOnUse"
              >
                <stop stopColor="#d6ff4b" stopOpacity="0.55" />
                <stop offset="1" stopColor="#d6ff4b" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M100 100 L100 18 A82 82 0 0 1 168 48 Z"
              fill="url(#sweep)"
            />
          </svg>
        </div>
      ) : null}
      {large ? (
        <>
          <h1 className="brand-title">Tech Radar</h1>
          <p className="brand-tagline">Stay ahead of the signal</p>
        </>
      ) : (
        <p className="brand-wordmark">Tech Radar</p>
      )}
    </div>
  );
}
