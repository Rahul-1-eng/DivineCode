/**
 * Lightweight ambient backdrop for the home page.
 */

export default function AnimatedBackground() {
  if (process.env.NEXT_PUBLIC_AMBIENT_BACKGROUND_ENABLED === 'false') return null;

  return (
    <div className="ambient-backdrop" aria-hidden="true">
      <div className="ambient-glow ambient-glow-cyan" />
      <div className="ambient-glow ambient-glow-indigo" />
      <div className="ambient-grid" />
      <style jsx>{`
        .ambient-backdrop {
          position: fixed;
          inset: 0;
          z-index: 0;
          overflow: hidden;
          pointer-events: none;
          background:
            radial-gradient(ellipse at 50% -20%, rgba(15, 23, 42, .15), transparent 58%),
            #020617;
          isolation: isolate;
        }

        .ambient-glow {
          position: absolute;
          width: min(72vw, 880px);
          aspect-ratio: 1;
          border-radius: 50%;
          filter: blur(clamp(70px, 11vw, 150px));
          opacity: .25;
          transform: translate3d(0, 0, 0);
          will-change: transform;
        }

        .ambient-glow-cyan {
          top: -50%;
          left: -18%;
          background: radial-gradient(circle, rgba(34, 211, 238, .62), rgba(34, 211, 238, 0) 68%);
          animation: drift-cyan 28s ease-in-out infinite alternate;
        }

        .ambient-glow-indigo {
          right: -24%;
          bottom: -68%;
          background: radial-gradient(circle, rgba(99, 102, 241, .62), rgba(99, 102, 241, 0) 68%);
          animation: drift-indigo 34s ease-in-out infinite alternate;
        }

        .ambient-grid {
          position: absolute;
          inset: 0;
          opacity: .16;
          background-image:
            linear-gradient(rgba(148, 163, 184, .12) 1px, transparent 1px),
            linear-gradient(90deg, rgba(148, 163, 184, .12) 1px, transparent 1px);
          background-size: 56px 56px;
          mask-image: radial-gradient(ellipse at 50% 20%, #000 0%, transparent 76%);
        }

        @keyframes drift-cyan {
          from { transform: translate3d(0, 0, 0) scale(.92); }
          to { transform: translate3d(8vw, 10vh, 0) scale(1.08); }
        }

        @keyframes drift-indigo {
          from { transform: translate3d(0, 0, 0) scale(1.04); }
          to { transform: translate3d(-9vw, -8vh, 0) scale(.9); }
        }

        @media (max-width: 640px) {
          .ambient-glow { width: 120vw; opacity: .18; }
          .ambient-grid { background-size: 44px 44px; opacity: .12; }
        }

        @media (prefers-reduced-motion: reduce) {
          .ambient-glow { animation: none; will-change: auto; }
        }
      `}</style>
    </div>
  );
}
