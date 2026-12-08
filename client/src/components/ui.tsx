import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { setMuted, useApp } from "../lib/store";

// ───────────────────────────── icons ─────────────────────────────

const PATHS: Record<string, ReactNode> = {
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="3" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
    </>
  ),
  share: (
    <>
      <path d="M12 3v12M7 8l5-5 5 5" />
      <path d="M5 13v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" />
    </>
  ),
  crown: <path d="M3 8l4 4 5-7 5 7 4-4-2 11H5Z" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  flag: <path d="M5 21V4M5 4h12l-2.5 4L17 12H5" />,
  check: <path d="M4 12.5l5 5L20 6.5" />,
  sound: (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4Z" />
      <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
    </>
  ),
  mute: (
    <>
      <path d="M4 9h4l5-4v14l-5-4H4Z" />
      <path d="M17 9l5 6M22 9l-5 6" />
    </>
  ),
  exit: (
    <>
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <path d="M10 8l-4 4 4 4M6 12h10" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20l1-5L16 4l4 4L9 19Z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  dice: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <circle cx="9" cy="9" r="1.2" fill="currentColor" />
      <circle cx="15" cy="15" r="1.2" fill="currentColor" />
      <circle cx="15" cy="9" r="1.2" fill="currentColor" />
      <circle cx="9" cy="15" r="1.2" fill="currentColor" />
    </>
  ),
  left: <path d="M15 5l-7 7 7 7" />,
  right: <path d="M9 5l7 7-7 7" />,
  send: <path d="M4 12l16-8-6 16-3-6.5Z" />,
  download: (
    <>
      <path d="M12 4v11M7 10l5 5 5-5" />
      <path d="M5 19h14" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.6 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6" />
      <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .8 3 2.8 3 6" />
    </>
  ),
  play: <path d="M7 4.5v15l12-7.5Z" />,
  chat: <path d="M4 5h16v11H9l-5 4Z" />,
  forward: <path d="M5 5l7 7-7 7M13 5l7 7-7 7" />,
  home: <path d="M3 11l9-7 9 7v9H3Z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  trash: (
    <>
      <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>
  ),
  wifiOff: (
    <>
      <path d="M3 3l18 18M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M14 10.3A10 10 0 0 1 19 13M2 9.5a15 15 0 0 1 4-2.5M12 6a15 15 0 0 1 10 3.5" />
      <circle cx="12" cy="20" r="1" fill="currentColor" />
    </>
  ),
};

export function Icon({ name, size = 20, className = "", strokeWidth = 2.6 }: { name: keyof typeof PATHS | string; size?: number; className?: string; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}

// ───────────────────────────── brand ─────────────────────────────

const LOGO_COLORS = ["#ff5d4f", "#ffc83d", "#2fd3a0", "#4ea8ff", "#8b5cf6", "#ff8fc7", "#ff5d4f", "#ffc83d"];

export function Logo({ size = "lg" }: { size?: "sm" | "lg" }) {
  const letters = "Faux Pas".split("");
  const big = size === "lg";
  let colorIndex = 0;
  return (
    <div className="relative inline-flex select-none flex-col items-center" aria-label="Faux Pas">
      <div className={`flex font-display font-bold leading-none ${big ? "text-6xl sm:text-8xl" : "text-[28px]"}`}>
        {letters.map((ch, i) =>
          ch === " " ? (
            <span key={i} className={big ? "w-4 sm:w-6" : "w-2"} />
          ) : (
            <span
              key={i}
              className={`text-outline inline-block ${big ? "animate-pop-in" : ""}`}
              style={{
                color: LOGO_COLORS[colorIndex++ % LOGO_COLORS.length],
                transform: `rotate(${[-6, 4, -3, 6, -5, 3, -4][i % 7]}deg) translateY(${[0, -3, 2, -2, 1, -4, 2][i % 7]}px)`,
                animationDelay: `${i * 55}ms`,
                WebkitTextStroke: big ? undefined : "4px var(--color-ink)",
              }}
              aria-hidden="true"
            >
              {ch}
            </span>
          ),
        )}
      </div>
      {big && (
        <svg viewBox="0 0 300 24" className="-mt-1 w-[78%]" aria-hidden="true">
          <path d="M6 14c30-10 50 8 80-2s52-8 78 0 56 8 82-4 34-4 48 2" fill="none" stroke="#1d1a2f" strokeWidth="5" strokeLinecap="round" />
        </svg>
      )}
    </div>
  );
}

// ───────────────────────────── doodles ─────────────────────────────

const DOODLES: { d: string; color: string; top: string; left: string; size: number; r: number; delay: number; fill?: boolean }[] = [
  { d: "M12 2l2.9 6.6 7.1.6-5.4 4.7 1.7 7L12 17.3 5.7 21l1.7-7L2 9.2l7.1-.6Z", color: "#ffc83d", top: "8%", left: "6%", size: 46, r: -12, delay: 0, fill: true },
  { d: "M2 12c3-6 6 6 9 0s6 6 9 0", color: "#ff5d4f", top: "18%", left: "86%", size: 64, r: 8, delay: 1.2 },
  { d: "M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11Z", color: "#ff8fc7", top: "72%", left: "8%", size: 44, r: 10, delay: 2.1, fill: true },
  { d: "M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 12m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0", color: "#4ea8ff", top: "80%", left: "88%", size: 54, r: 0, delay: 0.6 },
  { d: "M3 8l4 8 4-8 4 8 4-8", color: "#2fd3a0", top: "45%", left: "93%", size: 50, r: -8, delay: 1.7 },
  { d: "M4 18c2-9 6-14 9-10s-5 9-1 10 8-9 8-14", color: "#8b5cf6", top: "40%", left: "2%", size: 52, r: 4, delay: 2.6 },
  { d: "M12 3v18M3 12h18M6 6l12 12M18 6L6 18", color: "#ffc83d", top: "90%", left: "45%", size: 34, r: 0, delay: 3.1 },
];

/** Floating hand-drawn shapes behind menu screens. */
export function Doodles({ subtle = false }: { subtle?: boolean }) {
  return (
    <div className={`pointer-events-none fixed inset-0 -z-0 overflow-hidden ${subtle ? "opacity-40" : ""}`} aria-hidden="true">
      {DOODLES.map((x, i) => (
        <svg
          key={i}
          viewBox="0 0 24 24"
          width={x.size}
          height={x.size}
          className="absolute animate-float"
          style={{ top: x.top, left: x.left, ["--r" as string]: `${x.r}deg`, animationDelay: `${x.delay}s` }}
        >
          <path
            d={x.d}
            fill={x.fill ? x.color : "none"}
            stroke={x.fill ? "#1d1a2f" : x.color}
            strokeWidth={x.fill ? 1.6 : 2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ))}
    </div>
  );
}

// ───────────────────────────── modal ─────────────────────────────

export function Modal({ children, onClose, className = "" }: { children: ReactNode; onClose?: () => void; className?: string }) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Portal to <body>: a transformed (animated) ancestor would otherwise trap `position: fixed`.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[3px] animate-fade-in"
      onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}
    >
      <div className={`card-lg max-h-[92dvh] w-full max-w-md overflow-y-auto p-6 text-left text-ink animate-pop-in ${className}`} role="dialog" aria-modal="true">
        {children}
      </div>
    </div>,
    document.body,
  );
}

// ───────────────────────────── toasts & status ─────────────────────────────

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`card animate-pop-in px-4 py-2.5 text-center font-extrabold ${
            t.kind === "error" ? "bg-tomato text-white" : t.kind === "success" ? "bg-mint" : "bg-sun"
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

export function ConnectionBanner() {
  const conn = useApp((s) => s.conn);
  const inRoom = useApp((s) => s.route.name === "room");
  if (conn === "online" || !inRoom) return null;
  return (
    <div className="fixed inset-x-0 bottom-4 z-[55] flex justify-center px-4">
      <div className="card flex items-center gap-2 bg-ink px-4 py-2 font-extrabold text-white animate-slide-up">
        <Icon name="wifiOff" size={18} />
        Connection lost, reconnecting…
      </div>
    </div>
  );
}

export function MuteButton() {
  const muted = useApp((s) => s.muted);
  return (
    <button
      className="btn btn-white btn-sm !px-2.5"
      onClick={() => setMuted(!muted)}
      aria-label={muted ? "Turn sound on" : "Turn sound off"}
      title={muted ? "Sound off" : "Sound on"}
    >
      <Icon name={muted ? "mute" : "sound"} size={20} />
    </button>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5">
      <div className="relative h-16 w-16">
        <div className="absolute inset-0 animate-spin rounded-full border-[5px] border-ink/15 border-t-tomato" />
      </div>
      <p className="font-display text-xl font-semibold">{label}</p>
    </div>
  );
}
