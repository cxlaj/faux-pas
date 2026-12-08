import { useMemo } from "react";
import type { PublicPlayer, RoundResult, VoteEntry } from "../../../shared/protocol";
import { Avatar } from "../components/Avatar";
import { Chat } from "../components/Chat";
import { DrawingBoard } from "../components/DrawingBoard";
import { useServerNow } from "../components/Timer";
import { TopBar } from "../components/TopBar";
import { Icon } from "../components/ui";
import { downloadDrawing } from "../lib/exportImage";
import { socket, useApp } from "../lib/store";
import { sfx } from "../lib/sound";

function reasonText(r: RoundResult, name: (id: string | null) => string) {
  const fake = name(r.accusedId);
  switch (r.reason) {
    case "innocentVoted":
      return `Everyone pointed at ${name(r.accusedId)}, who was innocent!`;
    case "tie":
      return "Nobody got caught, so the faker slipped away.";
    case "guessedWord":
      return `${fake} got caught but guessed "${r.guess}". That's right!`;
    case "wrongGuess":
      return r.guess ? `${fake} got caught and guessed "${r.guess}". Nope!` : `${fake} got caught and ran out of time to guess.`;
  }
}

export function Results() {
  const state = useApp((s) => s.state)!;
  const myId = useApp((s) => s.session?.playerId);
  const isHost = state.hostId === myId;
  const game = state.game!;
  const r = game.result!;
  const byId = (id: string | null) => state.players.find((p) => p.id === id);
  const name = (id: string | null) => byId(id)?.name ?? "Someone";
  const fakesWon = r.winner === "fakes";
  const iAmFake = r.fakeIds.includes(myId ?? "");
  const iWon = fakesWon === iAmFake;
  const host = byId(state.hostId);

  const ranked = useMemo(() => [...state.players].sort((a, b) => b.score - a.score || b.wins - a.wins), [state.players]);

  return (
    <div className="flex min-h-dvh flex-col">
      {(iWon || r.isFinalRound) && <Confetti />}
      <TopBar>
        <span className="chip bg-white">
          {r.isFinalRound ? "Final round" : `Round ${game.round}/${game.totalRounds}`}
        </span>
      </TopBar>

      <main className="mx-auto grid w-full max-w-6xl gap-5 px-3 pb-10 sm:px-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="flex min-w-0 flex-col gap-5">
          {/* verdict */}
          <div className={`card-lg relative overflow-hidden p-5 text-center animate-pop-in sm:p-6 ${fakesWon ? "bg-tomato text-white" : "bg-mint"}`}>
            <div className="text-outline font-display text-4xl font-bold sm:text-6xl" style={{ color: fakesWon ? "#ffc83d" : "#fff" }}>
              {fakesWon ? (r.fakeIds.length > 1 ? "The fakers win!" : "The faker wins!") : "The artists win!"}
            </div>
            <p className="mt-2 text-lg font-extrabold">{reasonText(r, name)}</p>
            <p className="mt-1 inline-block rounded-full bg-white/80 px-3 py-0.5 text-sm font-black text-ink">
              {iAmFake ? (iWon ? "You fooled them!" : "You got caught!") : r.fakeIds.length && byId(myId ?? "")?.inRound ? (iWon ? "Your team won!" : "Your team lost!") : "Next round you're in!"}
            </p>
          </div>

          {/* reveal */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="card flex items-center gap-4 p-4 animate-flip-in" style={{ animationDelay: "150ms" }}>
              <div className="flex -space-x-4">
                {r.fakeIds.map((id) => {
                  const p = byId(id);
                  return p ? <Avatar key={id} avatar={p.avatar} color={p.color} size={72} mood={fakesWon ? "happy" : "sad"} /> : null;
                })}
              </div>
              <div className="min-w-0">
                <div className="label">The faker{r.fakeIds.length > 1 ? "s were" : " was"}</div>
                <div className="truncate font-display text-3xl font-bold leading-tight">{r.fakeIds.map(name).join(" & ")}</div>
              </div>
            </div>
            <div className="card bg-sun p-4 animate-flip-in" style={{ animationDelay: "300ms" }}>
              <div className="label">The secret word was</div>
              <div className="font-display text-4xl font-bold leading-tight">{r.word}</div>
              <div className="font-extrabold text-ink/70">{r.category}</div>
            </div>
          </div>

          {/* the drawing */}
          <div className="animate-slide-up" style={{ animationDelay: "350ms" }}>
            <DrawingBoard canDraw={false} color="#000" turnKey="results" />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {game.order.map((id) => {
                  const p = byId(id);
                  return p ? (
                    <span key={id} className="flex items-center gap-1.5 text-sm font-extrabold">
                      <span className="h-3.5 w-3.5 rounded-full border-2 border-ink" style={{ background: p.color }} />
                      {p.name}
                      {r.fakeIds.includes(id) && <span title="Faker">🤫</span>}
                    </span>
                  ) : null;
                })}
              </div>
              <button
                className="btn btn-white btn-sm"
                onClick={() => {
                  sfx.click();
                  void downloadDrawing(r, state.players);
                }}
              >
                <Icon name="download" size={18} /> Download drawing
              </button>
            </div>
          </div>

          <Votes title={r.runoffVotes ? "First vote" : "Votes"} votes={r.votes} players={state.players} fakeIds={r.fakeIds} />
          {r.runoffVotes && <Votes title="Runoff vote" votes={r.runoffVotes} players={state.players} fakeIds={r.fakeIds} />}
        </section>

        <aside className="flex flex-col gap-5">
          <div className="card p-4 animate-slide-up" style={{ animationDelay: "200ms" }}>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="font-display text-2xl font-bold">{r.isFinalRound ? "Final scores" : "Scoreboard"}</h2>
              <span className="text-xs font-black uppercase tracking-wider text-ink-soft">pts · wins</span>
            </div>
            <ol className="flex flex-col gap-2">
              {ranked.map((p, i) => {
                const delta = r.pointsDelta[p.id] ?? 0;
                const lead = i === 0 && p.score > 0;
                return (
                  <li
                    key={p.id}
                    className={`flex items-center gap-2.5 rounded-2xl border-[3px] border-ink px-2.5 py-1.5 animate-slide-up ${lead ? "bg-sun" : p.id === myId ? "bg-cream" : "bg-white"}`}
                    style={{ animationDelay: `${300 + i * 60}ms` }}
                  >
                    <span className="w-6 text-center font-display text-lg font-bold">{lead ? "👑" : i + 1}</span>
                    <Avatar avatar={p.avatar} color={p.color} size={36} />
                    <span className="min-w-0 flex-1 truncate font-black">
                      {p.name}
                      {r.fakeIds.includes(p.id) && " 🤫"}
                    </span>
                    {delta > 0 && <span className="rounded-full border-2 border-ink bg-mint px-1.5 text-xs font-black animate-pop-in" style={{ animationDelay: `${700 + i * 60}ms` }}>+{delta}</span>}
                    <span className="w-9 text-right font-display text-xl font-bold tabular-nums">{p.score}</span>
                    <span className="w-6 text-right text-sm font-black text-ink-soft tabular-nums">{p.wins}</span>
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 text-xs font-bold text-ink-soft">Faker escapes: +2 each (+1 more for guessing the word). Artists win: +1 each, +1 more if you voted for a faker.</p>
          </div>

          <div className="card sticky bottom-3 z-10 flex flex-col gap-2.5 bg-sun p-4">
            {state.isPublic ? (
              <AutoNext autoStartAt={state.autoStartAt} finalRound={r.isFinalRound} />
            ) : isHost ? (
              <>
                <button
                  className="btn btn-primary w-full py-4 text-2xl"
                  onClick={() => {
                    sfx.click();
                    socket.emit("host:next");
                  }}
                >
                  <Icon name="play" size={22} />
                  {r.isFinalRound ? "New game" : "Next round"}
                </button>
                <button className="btn btn-white w-full" onClick={() => socket.emit("host:lobby")}>
                  <Icon name="home" size={18} /> Back to lobby
                </button>
                {r.isFinalRound && <p className="text-center text-xs font-bold text-ink/70">A new game resets the scoreboard.</p>}
              </>
            ) : (
              <p className="py-2 text-center font-display text-lg font-bold">Waiting for {host?.name ?? "the host"} to continue…</p>
            )}
          </div>

          <Chat className="h-72" />
        </aside>
      </main>
    </div>
  );
}

function Votes({ title, votes, players, fakeIds }: { title: string; votes: VoteEntry[]; players: PublicPlayer[]; fakeIds: string[] }) {
  const byId = (id: string) => players.find((p) => p.id === id);
  return (
    <div className="card p-4">
      <h3 className="mb-3 font-display text-xl font-bold">{title}</h3>
      {votes.length === 0 ? (
        <p className="font-bold text-ink-soft">Nobody voted.</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {votes.map((v) => {
            const a = byId(v.voterId);
            const b = byId(v.targetId);
            if (!a || !b) return null;
            const good = fakeIds.includes(v.targetId);
            return (
              <div key={v.voterId} className={`flex items-center gap-2 rounded-xl border-2 border-ink/15 px-2 py-1 ${good ? "bg-mint/25" : "bg-white"}`}>
                <Avatar avatar={a.avatar} color={a.color} size={28} />
                <span className="min-w-0 truncate text-sm font-black">{a.name}</span>
                <Icon name="right" size={16} className="shrink-0 text-ink-soft" />
                <Avatar avatar={b.avatar} color={b.color} size={28} />
                <span className="min-w-0 flex-1 truncate text-sm font-black">{b.name}</span>
                {good && <Icon name="check" size={16} strokeWidth={3.4} className="shrink-0 text-mint" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const CONFETTI_COLORS = ["#ff5d4f", "#ffc83d", "#2fd3a0", "#4ea8ff", "#8b5cf6", "#ff8fc7"];

function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 1.2,
        dur: 2.4 + Math.random() * 1.8,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        w: 8 + Math.random() * 8,
        h: 10 + Math.random() * 10,
        rot: Math.random() * 360,
        round: Math.random() > 0.6,
      })),
    [],
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-30 overflow-hidden" aria-hidden="true">
      {pieces.map((p, i) => (
        <span
          key={i}
          className="absolute -top-6 border-2 border-ink"
          style={{
            left: `${p.left}%`,
            width: p.w,
            height: p.round ? p.w : p.h,
            borderRadius: p.round ? "999px" : "3px",
            background: p.color,
            transform: `rotate(${p.rot}deg)`,
            animation: `confetti-fall ${p.dur}s cubic-bezier(.3,.6,.6,1) ${p.delay}s both`,
          }}
        />
      ))}
    </div>
  );
}

function AutoNext({ autoStartAt, finalRound }: { autoStartAt: number | null; finalRound: boolean }) {
  const now = useServerNow(250);
  const secs = autoStartAt ? Math.max(0, Math.ceil((autoStartAt - now) / 1000)) : null;
  return (
    <div className="py-1 text-center">
      <div className="font-display text-xl font-bold">
        {secs === null ? "Getting the next round ready…" : <>{finalRound ? "New game" : "Next round"} in <span className="tabular-nums text-tomato-dark">{secs}</span></>}
      </div>
      {finalRound && <p className="text-xs font-bold text-ink/70">A new game resets the scoreboard.</p>}
    </div>
  );
}
