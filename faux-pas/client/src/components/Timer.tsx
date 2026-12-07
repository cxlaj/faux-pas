import { useEffect, useState } from "react";
import { serverNow } from "../lib/store";

/** Re-render every `ms` with the server's current time. */
export function useServerNow(ms = 100) {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setNow(serverNow()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

interface Props {
  endsAt: number | null;
  /** full length of this countdown, for the ring */
  totalMs: number;
  size?: number;
  color?: string;
  /** when set, the ring stays full until this moment (turn intermission) */
  startsAt?: number;
  label?: string;
}

export function Timer({ endsAt, totalMs, size = 76, color = "#ff5d4f", startsAt, label }: Props) {
  const now = useServerNow(80);
  if (!endsAt) return null;
  const waiting = startsAt !== undefined && now < startsAt;
  const remaining = Math.max(0, endsAt - Math.max(now, startsAt ?? now));
  const secs = Math.ceil(remaining / 1000);
  const frac = Math.min(1, totalMs > 0 ? remaining / totalMs : 0);
  const r = 42;
  const circ = 2 * Math.PI * r;
  const urgent = !waiting && secs <= 3 && remaining > 0;
  return (
    <div
      className={`relative grid shrink-0 place-items-center ${urgent ? "animate-shake" : ""}`}
      style={{ width: size, height: size }}
      role="timer"
      aria-label={`${secs} seconds left${label ? ` ${label}` : ""}`}
      key={urgent ? secs : "calm"}
    >
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        <circle cx="50" cy="50" r="46" fill="#fff" stroke="#1d1a2f" strokeWidth="5" />
        <circle cx="50" cy="50" r={r} fill="none" stroke="#f1e6d2" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={urgent ? "#ff5d4f" : color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={circ * (1 - frac)}
          style={{ transition: "stroke-dashoffset 90ms linear" }}
        />
      </svg>
      <span className={`relative font-display font-bold tabular-nums ${urgent ? "text-tomato" : "text-ink"}`} style={{ fontSize: size * 0.36 }}>
        {secs}
      </span>
    </div>
  );
}
