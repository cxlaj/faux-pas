import type { Avatar as AvatarT } from "../../../shared/protocol";

const INK = "#1d1a2f";

export type Mood = "normal" | "shock" | "happy" | "sad";

interface Props {
  avatar: AvatarT;
  color: string;
  size?: number;
  mood?: Mood;
  className?: string;
  title?: string;
}

/** A blobby, hand-drawn-feeling character. Everything is inline SVG. */
export function Avatar({ avatar, color, size = 56, mood = "normal", className = "", title }: Props) {
  const eyes = mood === "shock" ? 2 : mood === "happy" ? 1 : avatar.eyes;
  const mouth = mood === "shock" ? 2 : mood === "happy" ? 1 : mood === "sad" ? 6 : avatar.mouth;
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={`shrink-0 overflow-visible ${className}`}
      role="img"
      aria-label={title ?? "avatar"}
    >
      {/* body */}
      <path
        d="M50 12c24 0 40 13 40 40 0 26-15 40-40 40S10 78 10 52C10 25 26 12 50 12Z"
        fill={color}
        stroke={INK}
        strokeWidth="4.5"
        strokeLinejoin="round"
      />
      <ellipse cx="33" cy="30" rx="10" ry="6" fill="#fff" opacity="0.38" transform="rotate(-25 33 30)" />
      <ellipse cx="25" cy="64" rx="7" ry="4.5" fill="#ff7aa8" opacity="0.45" />
      <ellipse cx="75" cy="64" rx="7" ry="4.5" fill="#ff7aa8" opacity="0.45" />
      <Eyes kind={eyes} />
      <Mouth kind={mouth} />
      <Hat kind={avatar.hat} />
    </svg>
  );
}

function Eyes({ kind }: { kind: number }) {
  switch (kind) {
    case 1: // happy arcs
      return (
        <g fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round">
          <path d="M28 52q6-8 12 0" />
          <path d="M60 52q6-8 12 0" />
        </g>
      );
    case 2: // googly
      return (
        <g stroke={INK} strokeWidth="3.5">
          <circle cx="36" cy="48" r="10" fill="#fff" />
          <circle cx="66" cy="48" r="10" fill="#fff" />
          <circle cx="38" cy="50" r="4.5" fill={INK} stroke="none" />
          <circle cx="64" cy="46" r="4.5" fill={INK} stroke="none" />
        </g>
      );
    case 3: // sleepy
      return (
        <g stroke={INK} strokeWidth="4.5" strokeLinecap="round" fill={INK}>
          <path d="M27 50h15" />
          <path d="M59 50h15" />
          <path d="M30 50q4.5 6 9 0" strokeWidth="3" />
          <path d="M62 50q4.5 6 9 0" strokeWidth="3" />
        </g>
      );
    case 4: // wink
      return (
        <g>
          <circle cx="35" cy="49" r="5.5" fill={INK} />
          <circle cx="37" cy="47" r="1.8" fill="#fff" />
          <path d="M59 50q7-7 14 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />
        </g>
      );
    case 5: // shades
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M22 44h56" strokeLinecap="round" />
          <path d="M24 44h22l-2 10q-1 5-7 5h-6q-6 0-7-6Z" fill={INK} />
          <path d="M54 44h22l-1 9q-1 6-7 6h-6q-6 0-7-5Z" fill={INK} />
          <path d="M29 47l5 0" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
        </g>
      );
    default: // round dots with a shine
      return (
        <g>
          <ellipse cx="36" cy="49" rx="5.5" ry="6.5" fill={INK} />
          <ellipse cx="65" cy="49" rx="5.5" ry="6.5" fill={INK} />
          <circle cx="38" cy="46.5" r="2" fill="#fff" />
          <circle cx="67" cy="46.5" r="2" fill="#fff" />
        </g>
      );
  }
}

function Mouth({ kind }: { kind: number }) {
  switch (kind) {
    case 1: // big laugh
      return (
        <g>
          <path d="M37 64h27q-1 15-13.5 15T37 64Z" fill={INK} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
          <path d="M43 73q7-5 14 0q-2 4-7 4t-7-4Z" fill="#ff6b8b" />
        </g>
      );
    case 2: // "o"
      return <ellipse cx="50" cy="70" rx="5.5" ry="7" fill={INK} />;
    case 3: // cat mouth
      return (
        <path d="M38 67q6 7 12 0q6 7 12 0" fill="none" stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      );
    case 4: // smirk
      return <path d="M40 70q10 2 21-5" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />;
    case 5: // toothy grin
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
          <rect x="35" y="63" width="31" height="12" rx="6" fill="#fff" />
          <path d="M45.5 63v12M55.5 63v12" strokeWidth="2.5" />
        </g>
      );
    case 6: // sad
      return <path d="M40 73q10-9 20 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />;
    default: // smile
      return <path d="M38 66q12 11 24 0" fill="none" stroke={INK} strokeWidth="4.5" strokeLinecap="round" />;
  }
}

function Hat({ kind }: { kind: number }) {
  switch (kind) {
    case 1: // party cone
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M56 18L68-8L82 22Z" fill="#ffc83d" />
          <path d="M62 6l11 3M59 13l16 4" stroke="#ff5d4f" strokeWidth="3.5" />
          <circle cx="68" cy="-9" r="5" fill="#ff5d4f" />
        </g>
      );
    case 2: // beanie with pom
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M22 26q28-30 56 0Z" fill="#4ea8ff" />
          <rect x="18" y="22" width="64" height="10" rx="5" fill="#fff" />
          <circle cx="50" cy="1" r="7" fill="#fff" />
        </g>
      );
    case 3: // cap
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M24 26q2-20 26-20t26 20Z" fill="#2fd3a0" />
          <path d="M50 26h42q-2 7-14 7H50Z" fill="#2fd3a0" />
          <circle cx="50" cy="6" r="3" fill={INK} />
        </g>
      );
    case 4: // bow
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round" transform="rotate(-12 70 14)">
          <path d="M70 14L54 4v20Z" fill="#ff8fc7" />
          <path d="M70 14l16-10v20Z" fill="#ff8fc7" />
          <circle cx="70" cy="14" r="5" fill="#ff5d4f" />
        </g>
      );
    case 5: // sprout
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
          <path d="M50 13V-1" fill="none" />
          <path d="M50 2q-14-4-16-14q13 0 16 14Z" fill="#2fd3a0" />
          <path d="M50 -1q12-6 16-15q-14 2-16 15Z" fill="#7ee6b7" />
        </g>
      );
    case 6: // headphones
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M14 50q0-44 36-44t36 44" fill="none" strokeWidth="6" />
          <path d="M14 50q0-44 36-44t36 44" fill="none" stroke="#8b5cf6" strokeWidth="2.5" />
          <rect x="5" y="42" width="14" height="22" rx="6" fill="#8b5cf6" />
          <rect x="81" y="42" width="14" height="22" rx="6" fill="#8b5cf6" />
        </g>
      );
    case 7: // painter's beret
      return (
        <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
          <path d="M18 24q4-18 34-18t30 14q-2 10-30 10T18 24Z" fill="#ff5d4f" />
          <path d="M50 6l2-7" strokeLinecap="round" />
        </g>
      );
    default:
      return null;
  }
}
