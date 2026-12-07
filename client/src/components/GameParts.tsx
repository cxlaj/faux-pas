import { useEffect, useRef, useState } from "react";
import { GUESS_TIME_SEC, TWO_FAKES_MIN_PLAYERS, type PublicGame, type PublicPlayer, type PublicState } from "../../../shared/protocol";
import { serverNow, socket, useApp } from "../lib/store";
import { sfx, vibrate } from "../lib/sound";
import { Avatar } from "./Avatar";
import { Timer } from "./Timer";
import { Icon } from "./ui";

// ───────────────────────────── role card ─────────────────────────────

export function RoleCard({ compact = false }: { compact?: boolean }) {
  const you = useApp((s) => s.you);
  const [hidden, setHidden] = useState(false);
  if (!you?.role) return null;
  const isFake = you.role === "fake";
  const isSpectator = you.role === "spectator";
  const bg = isFake ? "bg-tomato text-white" : isSpectator ? "bg-sky text-white" : "bg-sun";
  const roleLabel = isFake ? "You're the Faker" : isSpectator ? "Spectating" : "You're an Artist";
  const wordText = isFake ? "???" : isSpectator ? "Next round!" : you.word;

  if (compact) {
    return (
      <button
        className={`card flex w-full items-center gap-3 px-3 py-2 text-left ${bg}`}
        onClick={() => setHidden((h) => !h)}
        aria-label={hidden ? "Show your card" : "Hide your card"}
      >
        <span className="text-2xl" aria-hidden="true">
          {isFake ? "🤫" : isSpectator ? "👀" : "🎨"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[11px] font-black uppercase tracking-wider opacity-80">
            {roleLabel} · {you.category}
          </span>
          <span className="block truncate font-display text-xl font-bold leading-tight">{hidden ? "Tap to peek" : wordText}</span>
        </span>
        <Icon name={hidden ? "eye" : "eyeOff"} size={20} />
      </button>
    );
  }

  return (
    <div className={`card relative overflow-hidden p-4 ${bg}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-black uppercase tracking-widest opacity-85">{roleLabel}</span>
        <button className="rounded-lg p-1 hover:bg-white/25" onClick={() => setHidden((h) => !h)} aria-label={hidden ? "Show your card" : "Hide your card"} title={hidden ? "Show" : "Hide"}>
          <Icon name={hidden ? "eye" : "eyeOff"} size={18} />
        </button>
      </div>
      <div className="mt-2 text-sm font-extrabold opacity-85">Category</div>
      <div className="font-display text-xl font-bold leading-tight">{you.category}</div>
      <div className="mt-2 text-sm font-extrabold opacity-85">{isFake ? "Secret word" : isSpectator ? "" : "Secret word"}</div>
      <div className={`font-display text-3xl font-bold leading-tight transition-[filter] ${hidden ? "select-none blur-md" : ""}`}>{wordText}</div>
      {isFake && <p className="mt-2 text-sm font-bold opacity-90">Watch closely and blend in. Nobody can know you're guessing!</p>}
      {isSpectator && <p className="mt-2 text-sm font-bold opacity-90">You joined mid-round. You'll get a card next round.</p>}
      {!isFake && !isSpectator && <p className="mt-2 text-sm font-bold opacity-75">Prove you know it, without giving it away.</p>}
    </div>
  );
}

// ───────────────────────────── players ─────────────────────────────

export function PlayerChip({
  player,
  game,
  phase,
  isHost,
  isMe,
  layout = "column",
}: {
  player: PublicPlayer;
  game: PublicGame | null;
  phase: PublicState["phase"];
  isHost: boolean;
  isMe: boolean;
  layout?: "column" | "row";
}) {
  const drawing = phase === "drawing" && game?.turn?.drawerId === player.id;
  const voted = phase === "voting" && game?.votedIds.includes(player.id);
  const doneTurns = game?.completedTurns.filter((id) => id === player.id).length ?? 0;
  const turnSlots = game && player.inRound ? game.turnsPerPlayer : 0;
  // turn slots of this player that are already over (drawn or skipped)
  const usedSlots = game ? game.completedTurns.filter((_, i) => game.order[i % game.order.length] === player.id).length : 0;

  return (
    <div
      className={`relative flex items-center gap-2 rounded-2xl border-[3px] border-ink bg-white transition-all duration-300 ${
        layout === "column" ? "w-full flex-col p-2 pt-3 text-center" : "w-[92px] shrink-0 flex-col px-1.5 pb-1.5 pt-2.5 text-center"
      } ${drawing ? "z-10 scale-105 animate-pulse-ring" : ""} ${player.connected ? "" : "opacity-45 grayscale"} ${isMe ? "bg-cream" : ""}`}
      style={{ ["--ring" as string]: player.color, borderColor: drawing ? player.color : undefined }}
    >
      {isHost && (
        <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-base leading-none" title="Host" aria-label="Host">
          👑
        </span>
      )}
      <div className="relative">
        <Avatar avatar={player.avatar} color={player.color} size={layout === "column" ? 50 : 42} className={drawing ? "animate-wiggle" : ""} />
        {drawing && (
          <span className="absolute -bottom-1 -right-2 grid h-6 w-6 place-items-center rounded-full border-2 border-ink bg-sun">
            <Icon name="pencil" size={13} strokeWidth={3} />
          </span>
        )}
        {voted && (
          <span className="absolute -bottom-1 -right-2 grid h-6 w-6 place-items-center rounded-full border-2 border-ink bg-mint animate-pop-in">
            <Icon name="check" size={13} strokeWidth={3.4} />
          </span>
        )}
      </div>
      <div className="w-full min-w-0">
        <div className="truncate text-[13px] font-black leading-tight" style={{ color: player.color }} title={player.name}>
          {player.name}
          {isMe ? " (you)" : ""}
        </div>
        <div className="text-[11px] font-extrabold text-ink-soft">{player.score} pts</div>
      </div>
      {turnSlots > 0 && (
        <div className="flex gap-1" aria-label={`${doneTurns} of ${turnSlots} turns drawn`}>
          {Array.from({ length: turnSlots }).map((_, i) => (
            <span
              key={i}
              className="h-2 w-2 rounded-full border-[1.5px] border-ink"
              style={{ background: i < doneTurns ? player.color : i < usedSlots ? "#d9cdb8" : "transparent" }}
            />
          ))}
        </div>
      )}
      {!player.inRound && game && <div className="text-[10px] font-black uppercase text-ink-soft">watching</div>}
    </div>
  );
}

/** A segmented bar showing every stroke slot in the round. */
export function TurnTrack({ game, players }: { game: PublicGame; players: PublicPlayer[] }) {
  const color = (id: string) => players.find((p) => p.id === id)?.color ?? "#ccc";
  return (
    <div className="flex items-center gap-2">
      <span className="shrink-0 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">Turns</span>
      <div className="flex flex-1 gap-1">
        {Array.from({ length: game.totalTurns }).map((_, i) => {
          const done = i < game.completedTurns.length;
          const drawer = game.order[i % game.order.length];
          const current = game.turn?.index === i;
          const skipped = done && game.completedTurns[i] === null;
          return (
            <span
              key={i}
              className={`h-3 flex-1 rounded-full border-2 border-ink transition-all ${current ? "animate-pulse" : ""}`}
              style={{
                background: skipped ? "repeating-linear-gradient(45deg,#e8dcc6 0 3px,#fff 3px 6px)" : done || current ? color(drawer) : "#fff",
                opacity: current ? 0.85 : 1,
              }}
              title={skipped ? "Skipped" : undefined}
            />
          );
        })}
      </div>
    </div>
  );
}

// ───────────────────────────── voting ─────────────────────────────

export function VotePanel() {
  const state = useApp((s) => s.state)!;
  const myId = useApp((s) => s.session?.playerId);
  const game = state.game!;
  const [myVote, setMyVote] = useState<string | null>(null);
  const roundKey = `${game.round}-${game.isRunoff}`;
  useEffect(() => setMyVote(null), [roundKey]);

  const amVoter = state.players.find((p) => p.id === myId)?.inRound;
  const candidates = state.players.filter((p) => game.candidates.includes(p.id) && p.id !== myId);
  const voters = state.players.filter((p) => p.inRound);

  return (
    <div className="card p-4 animate-pop-in">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-display text-xl font-bold leading-tight">{game.isRunoff ? "Runoff vote!" : "Who's the faker?"}</h3>
          <p className="text-sm font-bold text-ink-soft">
            {game.isRunoff ? "It was a tie. Pick between these players." : "Votes stay secret until everyone's in."}
          </p>
        </div>
        <span className="chip shrink-0 bg-cream">
          {game.votedIds.length}/{voters.length} voted
        </span>
      </div>
      {amVoter ? (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
          {candidates.map((p) => {
            const selected = myVote === p.id;
            return (
              <button
                key={p.id}
                onClick={() => {
                  setMyVote(p.id);
                  sfx.select();
                  vibrate(15);
                  socket.emit("vote:cast", p.id);
                }}
                className={`relative flex items-center gap-2 rounded-2xl border-[3px] border-ink p-2 text-left transition-all hover:-translate-y-0.5 ${
                  selected ? "bg-tomato text-white shadow-[0_4px_0_var(--color-ink)]" : "bg-white shadow-[0_3px_0_var(--color-ink)]"
                }`}
                aria-pressed={selected}
              >
                <Avatar avatar={p.avatar} color={p.color} size={38} mood={selected ? "shock" : "normal"} />
                <span className="min-w-0 flex-1 truncate font-black">{p.name}</span>
                {selected && <Icon name="check" size={18} strokeWidth={3.4} />}
              </button>
            );
          })}
        </div>
      ) : (
        <p className="mt-3 rounded-2xl bg-cream p-3 text-center font-bold">You're watching this round. Voting is for the players.</p>
      )}
      {amVoter && (
        <p className="mt-3 text-center text-sm font-bold text-ink-soft">
          {myVote ? "Locked in! You can change your vote until time runs out." : "Tap a player to vote."}
        </p>
      )}
    </div>
  );
}

export function VoteRevealOverlay() {
  const state = useApp((s) => s.state)!;
  const game = state.game!;
  const reveal = game.voteReveal!;
  const byId = (id: string) => state.players.find((p) => p.id === id);
  const rows = Object.entries(reveal.tally)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  const totalVotes = reveal.votes.length;
  const [showVerdict, setShowVerdict] = useState(false);
  useEffect(() => {
    sfx.drumroll();
    const t = setTimeout(() => setShowVerdict(true), 450 + totalVotes * 220 + 400);
    return () => clearTimeout(t);
  }, [totalVotes]);

  const accused = reveal.accusedId ? byId(reveal.accusedId) : null;
  let delay = 0;
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-[3px] animate-fade-in">
      <div className="card-lg w-full max-w-lg p-5 sm:p-6 animate-pop-in">
        <h2 className="text-center font-display text-3xl font-bold">{reveal.isRunoff ? "Runoff results" : "The votes are in!"}</h2>
        <div className="mt-4 flex flex-col gap-2.5">
          {rows.length === 0 && <p className="py-4 text-center font-bold text-ink-soft">Nobody voted…</p>}
          {rows.map(([targetId, count]) => {
            const target = byId(targetId);
            const voters = reveal.votes.filter((v) => v.targetId === targetId);
            const isAccused = showVerdict && targetId === reveal.accusedId;
            return (
              <div
                key={targetId}
                className={`flex items-center gap-3 rounded-2xl border-[3px] border-ink p-2 transition-colors duration-300 ${isAccused ? "bg-tomato text-white" : "bg-cream"}`}
              >
                {target && <Avatar avatar={target.avatar} color={target.color} size={46} mood={isAccused ? "shock" : "normal"} />}
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-lg font-bold">{target?.name ?? "Someone"}</div>
                  <div className="flex flex-wrap gap-1">
                    {voters.map((v) => {
                      const voter = byId(v.voterId);
                      delay += 220;
                      return voter ? (
                        <span key={v.voterId} className="animate-pop-in" style={{ animationDelay: `${300 + delay}ms` }} title={voter.name}>
                          <Avatar avatar={voter.avatar} color={voter.color} size={24} />
                        </span>
                      ) : null;
                    })}
                  </div>
                </div>
                <span className="font-display text-3xl font-bold tabular-nums">{count}</span>
              </div>
            );
          })}
        </div>
        <div className="mt-5 min-h-14 text-center">
          {showVerdict &&
            (accused ? (
              <div className="inline-block animate-stamp rounded-2xl border-[4px] border-ink bg-sun px-5 py-2 font-display text-2xl font-bold shadow-pop">
                {accused.name} is accused!
              </div>
            ) : (
              <div className="inline-block animate-stamp rounded-2xl border-[4px] border-ink bg-sky px-5 py-2 font-display text-2xl font-bold text-white shadow-pop">
                {reveal.tiedIds.length > 1 && !reveal.isRunoff ? "It's a tie! Runoff vote…" : "Nobody was caught!"}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

// ───────────────────────────── guess ─────────────────────────────

export function GuessPanel() {
  const state = useApp((s) => s.state)!;
  const myId = useApp((s) => s.session?.playerId);
  const you = useApp((s) => s.you);
  const game = state.game!;
  const guesser = state.players.find((p) => p.id === game.guesserId);
  const mine = game.guesserId === myId;
  const [guess, setGuess] = useState("");
  const [sent, setSent] = useState(false);
  const submit = () => {
    if (!guess.trim() || sent) return;
    setSent(true);
    sfx.pop();
    socket.emit("guess:submit", guess.trim());
  };
  return (
    <div className={`card p-4 animate-pop-in ${mine ? "bg-tomato text-white" : "bg-sun"}`}>
      <div className="flex items-center gap-3">
        {guesser && <Avatar avatar={guesser.avatar} color={guesser.color} size={56} mood="shock" />}
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-2xl font-bold leading-tight">
            {mine ? "You've been caught!" : `${guesser?.name ?? "They"} is the faker!`}
          </h3>
          <p className="font-bold opacity-90">
            {mine ? `Name the secret word to steal the win. The category is ${you?.category}.` : "Now they get one guess at the secret word…"}
          </p>
        </div>
        <Timer endsAt={game.phaseEndsAt} totalMs={GUESS_TIME_SEC * 1000} size={60} color={mine ? "#ffc83d" : "#ff5d4f"} />
      </div>
      {mine && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <input className="input min-w-0 text-ink" value={guess} onChange={(e) => setGuess(e.target.value)} maxLength={48} placeholder="Your guess…" autoFocus disabled={sent} enterKeyHint="send" />
          <button className="btn btn-sun shrink-0" disabled={!guess.trim() || sent}>
            {sent ? "Sent!" : "Guess"}
          </button>
        </form>
      )}
    </div>
  );
}

// ───────────────────────────── role reveal ─────────────────────────────

export function RoleRevealOverlay() {
  const state = useApp((s) => s.state)!;
  const you = useApp((s) => s.you);
  const myId = useApp((s) => s.session?.playerId);
  const isHost = state.hostId === myId;
  const game = state.game!;
  if (!you?.role) return null;
  const isFake = you.role === "fake";
  const spectator = you.role === "spectator";
  const myPos = game.order.indexOf(myId ?? "") + 1;
  const first = state.players.find((p) => p.id === game.order[0]);
  const multiFake = state.settings.fakeCount === 2 && game.order.length >= TWO_FAKES_MIN_PLAYERS;

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-ink/60 p-4 backdrop-blur-[3px] animate-fade-in">
      <div className="font-display text-xl font-bold text-white">
        Round {game.round} of {game.totalRounds}
      </div>
      <div
        className={`card-lg w-full max-w-sm p-6 text-center animate-flip-in ${isFake ? "bg-tomato text-white" : spectator ? "bg-sky text-white" : "bg-sun"}`}
      >
        <div className="text-5xl" aria-hidden="true">
          {isFake ? "🤫" : spectator ? "👀" : "🎨"}
        </div>
        <div className="mt-2 font-display text-3xl font-bold">{isFake ? "You're the Faker!" : spectator ? "You're spectating" : "You're an Artist"}</div>
        <div className="mx-auto mt-4 rounded-2xl border-[3px] border-ink bg-white px-4 py-3 text-ink">
          <div className="label">Category</div>
          <div className="font-display text-2xl font-bold">{you.category}</div>
          {!spectator && (
            <>
              <div className="label mt-2">Secret word</div>
              <div className="font-display text-4xl font-bold leading-tight">{isFake ? "???" : you.word}</div>
            </>
          )}
        </div>
        <p className="mt-4 font-bold">
          {isFake
            ? "You don't know the word. Watch everyone's lines, blend in, and don't get caught!"
            : spectator
              ? "You joined mid-round. You'll get a card next round."
              : "Draw something that proves you know the word, but don't make it easy for the faker!"}
        </p>
        {multiFake && !spectator && <p className="mt-2 text-sm font-black opacity-80">There are 2 fakers this round!</p>}
      </div>
      <div className="flex items-center gap-2 rounded-full border-[3px] border-ink bg-white px-4 py-2 font-extrabold">
        {myPos > 0 ? (
          <>
            You draw <span className="font-display text-lg">#{myPos}</span>
            {first && myPos !== 1 && <span className="text-ink-soft">· {first.name} goes first</span>}
            {myPos === 1 && <span className="text-tomato">· you go first!</span>}
          </>
        ) : (
          <>{first?.name} goes first</>
        )}
      </div>
      {isHost && (
        <button className="btn btn-white btn-sm" onClick={() => socket.emit("host:skip")}>
          Skip <Icon name="forward" size={16} />
        </button>
      )}
    </div>
  );
}

// ───────────────────────────── sounds ─────────────────────────────

/** Plays sound effects in response to game state changes. */
export function useGameSounds() {
  const state = useApp((s) => s.state);
  const you = useApp((s) => s.you);
  const myId = useApp((s) => s.session?.playerId);
  const prev = useRef<{ phase?: string; turnIndex?: number; round?: number }>({});

  const phase = state?.phase;
  const turn = state?.game?.turn;
  const round = state?.game?.round;

  useEffect(() => {
    const p = prev.current;
    if (phase && phase !== p.phase) {
      if (phase === "roleReveal") sfx.reveal();
      if (phase === "discussion") sfx.bell();
      if (phase === "voting") sfx.vote();
      if (phase === "guess") sfx.reveal();
      if (phase === "results" && state?.game?.result) {
        const r = state.game.result;
        const iAmFake = r.fakeIds.includes(myId ?? "");
        const won = you?.role === "spectator" || (r.winner === "fakes") === iAmFake;
        if (won) sfx.win();
        else sfx.lose();
      }
    }
    if (phase === "drawing" && turn && turn.index !== p.turnIndex) {
      if (p.turnIndex !== undefined && p.phase === "drawing") sfx.turnEnd();
      const mine = turn.drawerId === myId;
      const delay = Math.max(0, turn.startsAt - serverNow() - 250);
      setTimeout(() => {
        if (mine) {
          sfx.myTurn();
          vibrate([40, 60, 40]);
        } else sfx.turnStart();
      }, delay);
    }
    if (p.phase === "drawing" && phase !== "drawing") sfx.turnEnd();
    prev.current = { phase, turnIndex: turn?.index, round };
  }, [phase, turn?.index, round]);

  // Ticking in the last 3 seconds of your own turn.
  useEffect(() => {
    if (phase !== "drawing" || !turn || turn.drawerId !== myId) return;
    const ticked = new Set<number>();
    const id = setInterval(() => {
      const left = Math.ceil((turn.endsAt - serverNow()) / 1000);
      if (left <= 3 && left >= 1 && !ticked.has(left)) {
        ticked.add(left);
        sfx.tick();
      }
    }, 100);
    return () => clearInterval(id);
  }, [phase, turn?.index, turn?.drawerId, myId]);
}
