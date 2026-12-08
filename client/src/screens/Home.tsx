import { useState } from "react";
import { PLAYER_COLORS } from "../../../shared/protocol";
import { AvatarEditor } from "../components/AvatarEditor";
import { Avatar } from "../components/Avatar";
import { Doodles, Icon, Logo, MuteButton } from "../components/ui";
import { createRoom, joinRoom, loadProfile, navigate, quickPlay, toast, useApp, type Profile } from "../lib/store";
import { sfx } from "../lib/sound";

export function Home({ inviteCode }: { inviteCode?: string }) {
  const [profile, setProfile] = useState<Profile>(() => {
    const p = loadProfile();
    return { ...p, color: p.color ?? PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)] };
  });
  const [code, setCode] = useState("");
  const joining = useApp((s) => s.joining);
  const conn = useApp((s) => s.conn);
  const joinError = useApp((s) => s.joinError);

  const ready = profile.name.trim().length > 0;
  const guard = () => {
    if (!ready) {
      sfx.error();
      toast("Pick a name first!", "error");
      return false;
    }
    sfx.click();
    return true;
  };

  const [busy, setBusy] = useState<"play" | "create" | null>(null);
  const run = async (kind: "play" | "create") => {
    if (!guard()) return;
    setBusy(kind);
    const p = { ...profile, name: profile.name.trim() };
    await (kind === "play" ? quickPlay(p) : createRoom(p));
    setBusy(null);
  };
  const onPlay = () => void run("play");
  const onCreate = () => void run("create");
  const onJoin = (c: string) => {
    if (!guard()) return;
    if (c.replace(/[^A-Za-z0-9]/g, "").length < 4) return toast("Enter the room code your friend sent you.", "error");
    void joinRoom(c, { ...profile, name: profile.name.trim() });
  };

  return (
    <div className="relative min-h-dvh overflow-x-hidden px-4 pb-16 pt-6 sm:pt-10">
      <Doodles />
      <div className="absolute right-4 top-4 z-10">
        <MuteButton />
      </div>

      <main className="relative z-10 mx-auto flex max-w-4xl flex-col items-center">
        <Logo />
        <p className="mt-3 max-w-md text-center font-display text-lg font-medium text-ink-soft sm:text-xl">
          Everyone knows the secret word. <span className="text-tomato">Except one of you.</span>
        </p>

        <div className="card-lg mt-8 grid w-full gap-6 p-5 sm:p-7 md:grid-cols-[1.1fr_1fr] animate-slide-up">
          <section>
            <h2 className="mb-4 font-display text-2xl font-bold">Make your artist</h2>
            <AvatarEditor
              name={profile.name}
              avatar={profile.avatar}
              color={profile.color!}
              onName={(name) => setProfile((p) => ({ ...p, name }))}
              onAvatar={(avatar) => setProfile((p) => ({ ...p, avatar }))}
              onColor={(color) => setProfile((p) => ({ ...p, color }))}
              autoFocus={!profile.name}
              onSubmit={() => (inviteCode ? onJoin(inviteCode) : onPlay())}
            />
          </section>

          <section className="flex flex-col justify-center gap-4 rounded-3xl bg-cream/70 p-5">
            {inviteCode ? (
              <>
                <div className="text-center">
                  <div className="label">You're invited to room</div>
                  <div className="mt-1 font-display text-5xl font-bold tracking-[0.18em]">{inviteCode}</div>
                </div>
                {joinError && <p className="rounded-2xl bg-tomato/15 px-3 py-2 text-center font-bold text-tomato-dark">{joinError}</p>}
                <button className="btn btn-primary w-full py-4 text-2xl" disabled={joining || conn !== "online"} onClick={() => onJoin(inviteCode)}>
                  <Icon name="play" size={22} />
                  {joining ? "Joining…" : "Join game"}
                </button>
                <button className="mx-auto text-sm font-extrabold text-ink-soft underline decoration-2 underline-offset-4" onClick={() => navigate({ name: "home" })}>
                  or start your own room
                </button>
              </>
            ) : (
              <>
                <div>
                  <button className="btn btn-primary w-full py-5 text-3xl" disabled={joining || conn !== "online"} onClick={onPlay}>
                    <Icon name="play" size={28} />
                    {busy === "play" ? "Finding a game…" : "Play"}
                  </button>
                  <p className="mt-2 text-center text-sm font-bold text-ink-soft">Jump into a public game with other players</p>
                </div>
                <div className="flex items-center gap-3 text-sm font-extrabold uppercase tracking-wider text-ink-soft">
                  <span className="h-[3px] flex-1 rounded bg-ink/15" />
                  or play with friends
                  <span className="h-[3px] flex-1 rounded bg-ink/15" />
                </div>
                <button className="btn btn-sun w-full" disabled={joining || conn !== "online"} onClick={onCreate}>
                  <Icon name="plus" size={20} strokeWidth={3} />
                  {busy === "create" ? "Creating…" : "Create private room"}
                </button>
                <form
                  className="flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    onJoin(code);
                  }}
                >
                  <input
                    className="input min-w-0 text-center font-display text-2xl uppercase tracking-[0.2em]"
                    placeholder="CODE"
                    value={code}
                    maxLength={8}
                    autoCapitalize="characters"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label="Room code"
                    onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  />
                  <button className="btn btn-sky shrink-0" disabled={joining || conn !== "online"} type="submit">
                    Join
                  </button>
                </form>
              </>
            )}
            {conn !== "online" && <p className="text-center text-sm font-bold text-ink-soft">Connecting to the server…</p>}
          </section>
        </div>

        <HowToPlay />
      </main>
    </div>
  );
}

const STEPS = [
  {
    title: "Get your card",
    body: "Everyone sees the category and the secret word. One player only sees the category: they're the faker.",
    color: "#ffc83d",
    avatar: { eyes: 0, mouth: 0, hat: 7 },
    tint: "#4ea8ff",
  },
  {
    title: "One line each",
    body: "Take turns adding a single stroke to the shared drawing. Prove you know the word without giving it away!",
    color: "#2fd3a0",
    avatar: { eyes: 4, mouth: 4, hat: 3 },
    tint: "#ff8fc7",
  },
  {
    title: "Catch the faker",
    body: "Discuss, then vote. Catch the faker and they get one guess at the word to steal the win.",
    color: "#ff8fc7",
    avatar: { eyes: 5, mouth: 5, hat: 1 },
    tint: "#ff5d4f",
  },
];

export function HowToPlay() {
  return (
    <section className="mt-10 w-full">
      <h2 className="mb-4 text-center font-display text-2xl font-bold">How to play</h2>
      <div className="grid gap-4 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <div key={s.title} className="card relative p-5 pt-6 animate-slide-up" style={{ animationDelay: `${150 + i * 90}ms` }}>
            <div
              className="absolute -top-4 left-4 grid h-9 w-9 place-items-center rounded-full border-[3px] border-ink font-display text-lg font-bold"
              style={{ background: s.color }}
            >
              {i + 1}
            </div>
            <Avatar avatar={s.avatar} color={s.tint} size={44} className="absolute -top-5 right-4" />
            <h3 className="font-display text-xl font-bold">{s.title}</h3>
            <p className="mt-1 font-semibold leading-snug text-ink-soft">{s.body}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 text-center text-sm font-bold text-ink-soft">3 to 12 players · phones and computers · no account needed</p>
    </section>
  );
}
