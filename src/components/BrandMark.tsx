export function BrandMark({ large = false }: { large?: boolean }) {
  return (
    <div className={`relative ${large ? "mb-6" : ""}`}>
      {large ? (
        <div
          className="pointer-events-none absolute -right-8 -top-16 h-56 w-56 opacity-70"
          aria-hidden
        >
          <div className="radar-ring absolute inset-6" />
          <div
            className="radar-ring absolute inset-14"
            style={{ animationDelay: "1.2s" }}
          />
          <div
            className="radar-ring absolute inset-[4.5rem]"
            style={{ animationDelay: "2.1s" }}
          />
          <svg
            className="sweep-arm absolute inset-0 h-full w-full"
            viewBox="0 0 200 200"
          >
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
          <h1 className="font-display max-w-4xl text-6xl leading-[0.9] tracking-tight text-[var(--signal)] sm:text-8xl">
            Tech Radar
          </h1>
          <p className="font-display mt-5 max-w-2xl text-2xl leading-snug tracking-tight text-[var(--paper)] sm:text-3xl">
            Stay ahead of the signal
          </p>
        </>
      ) : (
        <p className="font-display text-sm uppercase tracking-[0.22em] text-[var(--signal)]">
          Tech Radar
        </p>
      )}
    </div>
  );
}
