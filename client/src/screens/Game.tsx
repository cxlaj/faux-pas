import { useEffect, useMemo, useState } from "react";
import type { PublicPlayer, Turn } from "../../../shared/protocol";
import { Avatar } from "../components/Avatar";
import { Chat } from "../components/Chat";
import { DrawingBoard } from "../components/DrawingBoard";
import {
  GuessPanel,
  PlayerChip,
  RoleCard,
  RoleRevealOverlay,
  TurnTrack,
  VotePanel,
  VoteRevealOverlay,
  useGameSounds,
} from "../components/GameParts";
import { Timer, useServerNow } from "../components/Timer";
import { TopBar } from "../components/TopBar";
import { Icon } from "../components/ui";
import { serverNow, socket, useApp } from "../lib/store";

/** Tracks whether a turn has started / is still open, without re-rendering every frame. */
function useTurnWindow(turn: Turn | null) {
  const [, force] = useState(0);
  useEffect(() => {
    if (!turn) return;
    const timers = [turn.startsAt, turn.endsAt].map((t) => setTimeout(() => force((n) => n + 1), Math.max(0, t - serverNow()) + 5));
    return () => timers.forEach(clearTimeout);
  }, [turn?.index, turn?.startsAt, turn?.endsAt]);
  const now = serverNow();
  return { started: !!turn && now >= turn.startsAt, open: !!turn && now >= turn.startsAt && now < turn.endsAt };
}

export function Game() {
  const state = useApp((s) => s.state)!;
  const myId = useApp((s) => s.session?.playerId) ?? "";
  const game = state.game!;
  const phase = state.phase;
  useGameSounds();

  // Players in drawing order, then anyone spectating.
  const ordered = useMemo(() => {
    const inOrder = game.order.map((id) => state.players.find((p) => p.id === id)).filter(Boolean) as PublicPlayer[];
    return [...inOrder, ...state.players.filter((p) => !game.order.includes(p.id))];
  }, [game.order, state.players]);
  const half = Math.ceil(ordered.length / 2);
  const chip = (p: PublicPlayer, layout: "column" | "row") => (
    <PlayerChip key={p.id} player={p} game={game} phase={phase} isHost={p.id === state.hostId} isMe={p.id === myId} layout={layout} />
  );

  const me = state.players.find((p) => p.id === myId);
  const turn = game.turn;
  const turnWindow = useTurnWindow(phase === "drawing" ? turn : null);
  const myTurn = phase === "drawing" && turn?.drawerId === myId;
  const canDraw = myTurn && turnWindow.open;
  const drawer = turn ? state.players.find((p) => p.id === turn.drawerId) : null;

  const sidePanel =
    phase === "voting" ? <VotePanel /> : phase === "guess" ? <GuessPanel /> : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar>
        <span className="chip hidden bg-white sm:inline-flex">
          Round {game.round}/{game.totalRounds}
        </span>
        <span className="chip min-w-0 bg-sun">
          <span className="hidden sm:inline">Category:</span>
          <span className="truncate">{game.category}</span>
        </span>
      </TopBar>

      <main className="mx-auto grid w-full max-w-[1500px] flex-1 gap-4 px-3 pb-6 sm:px-5 lg:grid-cols-[minmax(0,1fr)_330px] xl:grid-cols-[132px_minmax(0,1fr)_132px_330px]">
        {/* left rail */}
        <aside className="hidden flex-col gap-3 pt-2 xl:flex">{ordered.slice(0, half).map((p) => chip(p, "column"))}</aside>

        {/* centre: status, board, turns */}
        <section className="flex min-w-0 flex-col gap-3">
          <div className="lg:hidden">
            <RoleCard compact />
          </div>

          <StatusBar myTurn={myTurn} drawerName={drawer?.name} drawerColor={drawer?.color} />

          <div className="scrollbar-thin -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 pt-3 xl:hidden">{ordered.map((p) => chip(p, "row"))}</div>

          {sidePanel && <div className="lg:hidden">{sidePanel}</div>}

          <div className="mx-auto w-full max-w-[max(300px,calc((100dvh-330px)*4/3))] lg:max-w-[max(300px,calc((100dvh-290px)*4/3))] xl:max-w-[max(320px,calc((100dvh-190px)*4/3))]">
            <DrawingBoard
              canDraw={canDraw}
              color={me?.color ?? "#000"}
              turnKey={`${game.round}:${turn?.index ?? -1}`}
              glow={myTurn ? (me?.color ?? null) : phase === "drawing" && drawer ? `${drawer.color}55` : null}
            >
              {myTurn && !turnWindow.started && <CanvasHint text="Get ready…" color={me?.color} />}
              {canDraw && <CanvasHint text="Draw ONE line!" color={me?.color} subtle />}
            </DrawingBoard>
            <div className="mt-3">
              <TurnTrack game={game} players={state.players} />
            </div>
          </div>
        </section>

        {/* right rail */}
        <aside className="hidden flex-col gap-3 pt-2 xl:flex">{ordered.slice(half).map((p) => chip(p, "column"))}</aside>

        {/* side panel */}
        <aside className="scrollbar-thin flex min-h-0 flex-col gap-4 lg:sticky lg:top-2 lg:h-[calc(100dvh-90px)] lg:overflow-y-auto lg:pb-2 lg:pr-1">
          <div className="hidden lg:block">
            <RoleCard />
          </div>
          {sidePanel && <div className="hidden lg:block">{sidePanel}</div>}
          <Chat
            className="h-80 shrink-0 lg:h-auto lg:min-h-56 lg:flex-1"
            placeholder={phase === "discussion" || phase === "voting" ? "Who's faking it?" : "Say something…"}
          />
        </aside>
      </main>

      {phase === "roleReveal" && <RoleRevealOverlay />}
      {phase === "voteReveal" && game.voteReveal && <VoteRevealOverlay />}
    </div>
  );
}

function CanvasHint({ text, color, subtle = false }: { text: string; color?: string; subtle?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center">
      <span
        className={`rounded-full border-[3px] border-ink px-4 py-1.5 font-display text-lg font-bold text-white ${subtle ? "opacity-80" : "animate-pop-in"}`}
        style={{ background: color ?? "#1d1a2f" }}
      >
        {text}
      </span>
    </div>
  );
}

function StatusBar({ myTurn, drawerName, drawerColor }: { myTurn: boolean; drawerName?: string; drawerColor?: string }) {
  const now = useServerNow(200);
  const state = useApp((s) => s.state)!;
  const isHost = useApp((s) => s.state?.hostId === s.session?.playerId);
  const game = state.game!;
  const phase = state.phase;
  const turn = game.turn;
  const players = state.players;

  let title: React.ReactNode = "";
  let sub: React.ReactNode = "";
  let timer: React.ReactNode = null;
  let tone = "bg-white";
  let action: React.ReactNode = null;

  if (phase === "roleReveal") {
    title = "Get ready…";
    sub = "Check your card!";
  } else if (phase === "drawing" && turn) {
    const waiting = now < turn.startsAt;
    const p = players.find((x) => x.id === turn.drawerId);
    if (myTurn) {
      title = waiting ? "Your turn is next!" : "Your turn! One line only";
      sub = "Lift your finger or mouse and your turn ends.";
      tone = "text-white";
    } else {
      title = (
        <span className="flex items-center gap-2">
          {p && <Avatar avatar={p.avatar} color={p.color} size={34} className="animate-wiggle" />}
          <span className="truncate">
            <span style={{ color: drawerColor }}>{drawerName}</span> is drawing
          </span>
        </span>
      );
      sub = waiting ? "Up next…" : "Watch their line closely.";
    }
    timer = <Timer endsAt={turn.endsAt} startsAt={turn.startsAt} totalMs={turn.endsAt - turn.startsAt} size={64} color={drawerColor} />;
  } else if (phase === "discussion") {
    title = "Who's faking it?";
    sub = "Talk it over in chat or on your call.";
    tone = "bg-sky text-white";
    timer = <Timer endsAt={game.phaseEndsAt} totalMs={state.settings.discussionTime * 1000} size={64} color="#4ea8ff" />;
    if (isHost)
      action = (
        <button className="btn btn-sun btn-sm" onClick={() => socket.emit("host:skip")}>
          Vote now <Icon name="forward" size={16} />
        </button>
      );
  } else if (phase === "voting") {
    title = game.isRunoff ? "Runoff vote!" : "Time to vote!";
    sub = `${game.votedIds.length} of ${players.filter((p) => p.inRound).length} have voted`;
    tone = "bg-tomato text-white";
    timer = <Timer endsAt={game.phaseEndsAt} totalMs={state.settings.voteTime * 1000} size={64} color="#ffc83d" />;
  } else if (phase === "voteReveal") {
    title = "The votes are in…";
    tone = "bg-sun";
  } else if (phase === "guess") {
    const g = players.find((p) => p.id === game.guesserId);
    title = `${g?.name ?? "The faker"} was caught!`;
    sub = "They get one guess at the word.";
    tone = "bg-sun";
  }

  return (
    <div
      className={`card flex min-h-[84px] items-center gap-3 px-4 py-3 ${tone}`}
      style={myTurn ? { background: drawerColor } : undefined}
    >
      <div className="min-w-0 flex-1">
        <div className="font-display text-[22px] font-bold leading-tight sm:text-[28px]">{title}</div>
        {sub && <div className="line-clamp-2 text-sm font-bold leading-snug opacity-80">{sub}</div>}
      </div>
      {action}
      {timer}
    </div>
  );
}
