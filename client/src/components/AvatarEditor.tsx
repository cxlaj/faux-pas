import { AVATAR_EYES, AVATAR_HATS, AVATAR_MOUTHS, MAX_NAME_LENGTH, PLAYER_COLORS, type Avatar as AvatarT } from "../../../shared/protocol";
import { randomAvatar } from "../lib/store";
import { sfx } from "../lib/sound";
import { Avatar } from "./Avatar";
import { Icon } from "./ui";

interface Props {
  name: string;
  avatar: AvatarT;
  color: string;
  onName: (n: string) => void;
  onAvatar: (a: AvatarT) => void;
  onColor?: (c: string) => void;
  /** colours other players already use */
  takenColors?: string[];
  autoFocus?: boolean;
  onSubmit?: () => void;
}

const PARTS: { key: keyof AvatarT; label: string; count: number }[] = [
  { key: "hat", label: "Hat", count: AVATAR_HATS },
  { key: "eyes", label: "Eyes", count: AVATAR_EYES },
  { key: "mouth", label: "Mouth", count: AVATAR_MOUTHS },
];

export function AvatarEditor({ name, avatar, color, onName, onAvatar, onColor, takenColors = [], autoFocus, onSubmit }: Props) {
  const step = (key: keyof AvatarT, count: number, dir: number) => {
    sfx.click();
    onAvatar({ ...avatar, [key]: (avatar[key] + dir + count) % count });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <div className="relative">
          <div className="grid h-28 w-28 place-items-center rounded-3xl border-[3px] border-ink bg-cream">
            <Avatar avatar={avatar} color={color} size={88} className="animate-bob" />
          </div>
          <button
            type="button"
            className="btn btn-sun btn-sm absolute -bottom-3 -right-3 !px-2"
            onClick={() => {
              sfx.pop();
              onAvatar(randomAvatar());
              if (onColor) {
                const free = PLAYER_COLORS.filter((c) => !takenColors.includes(c));
                onColor(free[Math.floor(Math.random() * free.length)] ?? color);
              }
            }}
            aria-label="Randomise avatar"
            title="Randomise"
          >
            <Icon name="dice" size={20} />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-1.5">
          {PARTS.map((p) => (
            <div key={p.key} className="flex items-center justify-between gap-2 rounded-xl bg-cream/60 px-1 py-0.5">
              <button type="button" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-white" onClick={() => step(p.key, p.count, -1)} aria-label={`Previous ${p.label}`}>
                <Icon name="left" size={18} />
              </button>
              <span className="font-display text-sm font-semibold">{p.label}</span>
              <button type="button" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-white" onClick={() => step(p.key, p.count, 1)} aria-label={`Next ${p.label}`}>
                <Icon name="right" size={18} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {onColor && (
        <div>
          <div className="label mb-2">Your marker colour</div>
          <div className="grid grid-cols-6 gap-2 sm:grid-cols-12 sm:gap-1.5">
            {PLAYER_COLORS.map((c) => {
              const taken = takenColors.includes(c) && c !== color;
              return (
                <button
                  key={c}
                  type="button"
                  disabled={taken}
                  onClick={() => {
                    sfx.click();
                    onColor(c);
                  }}
                  className={`aspect-square rounded-full border-[3px] border-ink transition-transform ${c === color ? "scale-110 ring-4 ring-ink/20" : "hover:scale-110"} ${taken ? "opacity-20" : ""}`}
                  style={{ background: c }}
                  aria-label={`Colour ${c}${taken ? " (taken)" : ""}`}
                  title={taken ? "Taken" : undefined}
                />
              );
            })}
          </div>
        </div>
      )}

      <label className="block">
        <span className="label mb-2 block">Your name</span>
        <input
          className="input"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          placeholder="e.g. Picasso Jr."
          autoFocus={autoFocus}
          autoComplete="nickname"
          enterKeyHint="go"
          onChange={(e) => onName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onSubmit?.()}
        />
      </label>
    </div>
  );
}
