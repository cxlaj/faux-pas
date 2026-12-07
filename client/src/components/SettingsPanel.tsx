import { useEffect, useRef, useState } from "react";
import { SETTING_LIMITS, TWO_FAKES_MIN_PLAYERS, type Difficulty, type Settings } from "../../../shared/protocol";
import { socket, toast, useApp } from "../lib/store";
import { sfx } from "../lib/sound";
import { Icon, Modal } from "./ui";

function send(patch: Partial<Settings>) {
  socket.emit("host:settings", patch);
}

/** Local value while dragging, sent to the server once the user pauses. */
function useDebounced<T>(remote: T, commit: (v: T) => void, ms = 250): [T, (v: T) => void] {
  const [local, setLocal] = useState(remote);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  useEffect(() => {
    if (!dirty.current) setLocal(remote);
  }, [remote]);
  const update = (v: T) => {
    setLocal(v);
    dirty.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      dirty.current = false;
      commit(v);
    }, ms);
  };
  return [local, update];
}

function fmtSeconds(s: number) {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m}m ${r}s` : `${m} min`;
}

function SliderRow({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  format,
  disabled,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format: (n: number) => string;
  disabled: boolean;
  onCommit: (n: number) => void;
}) {
  const [v, setV] = useDebounced(value, onCommit);
  const pct = ((v - min) / (max - min)) * 100;
  return (
    <label className="block">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-display text-base font-semibold">{label}</span>
        <span className="rounded-lg bg-ink px-2 py-0.5 font-display text-sm font-semibold text-white">{format(v)}</span>
      </div>
      {hint && <div className="text-xs font-bold text-ink-soft">{hint}</div>}
      <input
        type="range"
        className="mt-2 h-3 w-full cursor-pointer appearance-none rounded-full border-2 border-ink disabled:cursor-not-allowed [&::-moz-range-thumb]:h-6 [&::-moz-range-thumb]:w-6 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-[3px] [&::-moz-range-thumb]:border-ink [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:h-6 [&::-webkit-slider-thumb]:w-6 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-[3px] [&::-webkit-slider-thumb]:border-ink [&::-webkit-slider-thumb]:bg-white"
        style={{ background: `linear-gradient(90deg, var(--color-tomato) ${pct}%, white ${pct}%)` }}
        min={min}
        max={max}
        step={step}
        value={v}
        disabled={disabled}
        onChange={(e) => setV(Number(e.target.value))}
      />
    </label>
  );
}

function Segmented<T extends string | number>({
  options,
  value,
  disabled,
  onChange,
}: {
  options: { value: T; label: string; disabled?: boolean }[];
  value: T;
  disabled: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-2xl border-[3px] border-ink bg-cream p-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          disabled={disabled || o.disabled}
          onClick={() => {
            sfx.click();
            onChange(o.value);
          }}
          className={`flex-1 rounded-xl px-2 py-1.5 font-display text-sm font-semibold transition-colors ${
            value === o.value ? "bg-ink text-white" : "text-ink hover:bg-white/70"
          } ${o.disabled ? "opacity-40" : ""}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsPanel() {
  const state = useApp((s) => s.state)!;
  const isHost = useApp((s) => s.state?.hostId === s.session?.playerId);
  const [customOpen, setCustomOpen] = useState(false);
  const s = state.settings;
  const L = SETTING_LIMITS;
  const ro = !isHost;
  const enabled = new Set(s.categories);
  const toggleCategory = (id: string) => {
    if (ro) return;
    const next = enabled.has(id) ? s.categories.filter((c) => c !== id) : [...s.categories, id];
    if (next.length === 0) return toast("Keep at least one category on.", "error");
    sfx.click();
    send({ categories: next });
  };
  const playerCount = state.players.length;
  const totalWords =
    state.categories.filter((c) => enabled.has(c.id)).reduce((n, c) => n + c.count, 0) +
    s.customCategories.filter((c) => enabled.has(c.id)).reduce((n, c) => n + c.count, 0);

  return (
    <div className="card p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="font-display text-2xl font-bold">Game settings</h2>
        {ro && <span className="chip bg-cream text-xs">Host decides</span>}
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <SliderRow label="Drawing time" hint="Per stroke" value={s.drawTime} min={L.drawTime.min} max={L.drawTime.max} format={fmtSeconds} disabled={ro} onCommit={(drawTime) => send({ drawTime })} />
        <SliderRow label="Turns each" hint="Strokes per player per round" value={s.turnsPerPlayer} min={L.turnsPerPlayer.min} max={L.turnsPerPlayer.max} format={(n) => `${n}`} disabled={ro} onCommit={(turnsPerPlayer) => send({ turnsPerPlayer })} />
        <SliderRow label="Discussion" value={s.discussionTime} min={L.discussionTime.min} max={L.discussionTime.max} step={5} format={fmtSeconds} disabled={ro} onCommit={(discussionTime) => send({ discussionTime })} />
        <SliderRow label="Voting time" value={s.voteTime} min={L.voteTime.min} max={L.voteTime.max} step={5} format={fmtSeconds} disabled={ro} onCommit={(voteTime) => send({ voteTime })} />
        <SliderRow label="Rounds" value={s.rounds} min={L.rounds.min} max={L.rounds.max} format={(n) => `${n}`} disabled={ro} onCommit={(rounds) => send({ rounds })} />
        <div>
          <div className="mb-2 font-display text-base font-semibold">Fakers</div>
          <Segmented
            value={s.fakeCount}
            disabled={ro}
            onChange={(fakeCount) => send({ fakeCount })}
            options={[
              { value: 1, label: "1 faker" },
              { value: 2, label: `2 fakers (${TWO_FAKES_MIN_PLAYERS}+)` },
            ]}
          />
          {s.fakeCount === 2 && playerCount < TWO_FAKES_MIN_PLAYERS && (
            <p className="mt-1 text-xs font-bold text-ink-soft">With fewer than {TWO_FAKES_MIN_PLAYERS} players there'll be just 1.</p>
          )}
        </div>
      </div>

      <div className="mt-5">
        <div className="mb-2 font-display text-base font-semibold">Word difficulty</div>
        <Segmented<Difficulty>
          value={s.difficulty}
          disabled={ro}
          onChange={(difficulty) => send({ difficulty })}
          options={[
            { value: "easy", label: "Easy" },
            { value: "medium", label: "Medium" },
            { value: "hard", label: "Hard" },
            { value: "mixed", label: "Mixed" },
          ]}
        />
      </div>

      <div className="mt-5">
        <div className="mb-2 flex items-baseline justify-between">
          <span className="font-display text-base font-semibold">Categories</span>
          <span className="text-xs font-extrabold text-ink-soft">{totalWords} words in play</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {state.categories.map((c) => (
            <button
              key={c.id}
              type="button"
              disabled={ro}
              onClick={() => toggleCategory(c.id)}
              className={`chip transition-all ${enabled.has(c.id) ? "bg-sun shadow-[0_3px_0_var(--color-ink)]" : "bg-white opacity-55"} ${ro ? "cursor-default" : "hover:-translate-y-0.5"}`}
              aria-pressed={enabled.has(c.id)}
            >
              <span aria-hidden="true">{c.emoji}</span>
              {c.name}
            </button>
          ))}
          {s.customCategories.map((c) => (
            <span key={c.id} className="inline-flex">
              <button
                type="button"
                disabled={ro}
                onClick={() => toggleCategory(c.id)}
                className={`chip rounded-r-none transition-all ${enabled.has(c.id) ? "bg-bubble shadow-[0_3px_0_var(--color-ink)]" : "bg-white opacity-55"}`}
                aria-pressed={enabled.has(c.id)}
                title={`${c.count} custom words`}
              >
                ✍️ {c.name} <span className="text-xs opacity-70">({c.count})</span>
              </button>
              {!ro && (
                <button
                  type="button"
                  className="chip rounded-l-none border-l-0 bg-white px-2 hover:bg-tomato hover:text-white"
                  onClick={() => send({ customCategories: s.customCategories.filter((x) => x.id !== c.id) })}
                  aria-label={`Delete ${c.name}`}
                >
                  <Icon name="x" size={14} strokeWidth={3.2} />
                </button>
              )}
            </span>
          ))}
          {!ro && s.customCategories.length < L.customCategories && (
            <button type="button" className="chip border-dashed bg-white hover:bg-cream" onClick={() => setCustomOpen(true)}>
              <Icon name="plus" size={14} strokeWidth={3.2} /> Custom words
            </button>
          )}
        </div>
      </div>

      {customOpen && <CustomWordsModal onClose={() => setCustomOpen(false)} />}
    </div>
  );
}

function CustomWordsModal({ onClose }: { onClose: () => void }) {
  const settings = useApp((s) => s.state!.settings);
  const [name, setName] = useState("");
  const [words, setWords] = useState("");
  const list = [...new Set(words.split(/[\n,]+/).map((w) => w.trim()).filter(Boolean))];
  const add = () => {
    if (!name.trim()) return toast("Give your category a name.", "error");
    if (list.length < 1) return toast("Add at least one word.", "error");
    send({
      customCategories: [
        ...settings.customCategories,
        { id: `c_${Math.random().toString(36).slice(2, 9)}`, name: name.trim(), words: list.slice(0, SETTING_LIMITS.customWordsPerCategory), count: list.length },
      ],
    });
    sfx.pop();
    toast(`Added "${name.trim()}" with ${list.length} words`, "success");
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <h2 className="font-display text-2xl font-bold">Add custom words</h2>
      <p className="mt-1 text-sm font-bold text-ink-soft">Inside jokes, your friends' pets, that one teacher… Keep them drawable!</p>
      <label className="mt-4 block">
        <span className="label mb-1 block">Category name</span>
        <input className="input" value={name} maxLength={SETTING_LIMITS.customCategoryNameLength} placeholder="e.g. Our Friend Group" onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <label className="mt-4 block">
        <span className="label mb-1 block">Words (one per line or comma-separated)</span>
        <textarea className="input min-h-36 resize-y text-base" value={words} placeholder={"Grandma's wig\nthe blue van\nmovie night"} onChange={(e) => setWords(e.target.value)} />
      </label>
      <p className="mt-1 text-xs font-bold text-ink-soft">{list.length} word{list.length === 1 ? "" : "s"} · up to {SETTING_LIMITS.customWordsPerCategory}, {SETTING_LIMITS.customWordLength} letters each</p>
      <div className="mt-5 flex justify-end gap-3">
        <button className="btn btn-white" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={add}>
          Add category
        </button>
      </div>
    </Modal>
  );
}
