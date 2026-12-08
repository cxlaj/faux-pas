import { useState } from "react";
import { MIN_PLAYERS, type PublicPlayer } from "../../../shared/protocol";
import { Avatar } from "../components/Avatar";
import { AvatarEditor } from "../components/AvatarEditor";
import { Chat } from "../components/Chat";
import { SettingsPanel } from "../components/SettingsPanel";
import { useServerNow } from "../components/Timer";
import { TopBar } from "../components/TopBar";
import { Doodles, Icon, Modal } from "../components/ui";
import { saveProfile, socket, toast, useApp, useIsHost, useMe } from "../lib/store";
import { sfx } from "../lib/sound";

export function Lobby() {
  const state = useApp((s) => s.state)!;
  const isHost = useIsHost();
  const connected = state.players.filter((p) => p.connected).length;
  const host = state.players.find((p) => p.id === state.hostId);
  const missing = Math.max(0, MIN_PLAYERS - connected);

  return (
    <div className="relative min-h-dvh">
      <Doodles subtle />
      <TopBar />
      <main className="relative z-10 mx-auto grid max-w-6xl gap-5 px-3 pb-10 sm:px-5 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          <InviteCard code={state.code} isPublic={state.isPublic} />
          <section className="card p-5 animate-slide-up">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="font-display text-2xl font-bold">Players</h2>
              <span className="font-display text-lg font-semibold text-ink-soft">
                {state.players.length}/{state.maxPlayers}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {state.players.map((p, i) => (
                <PlayerCard key={p.id} player={p} index={i} />
              ))}
              {Array.from({ length: Math.max(1, MIN_PLAYERS - state.players.length) }).map((_, i) =>
                state.players.length + i < state.maxPlayers ? (
                  <div key={`empty-${i}`} className="flex min-h-36 flex-col items-center justify-center gap-1 rounded-2xl border-[3px] border-dashed border-ink/25 p-3 text-center text-sm font-extrabold text-ink/40">
                    <Icon name="plus" size={26} />
                    {state.isPublic ? "Finding players…" : "Waiting for a friend"}
                  </div>
                ) : null,
              )}
            </div>
          </section>

          <section className="card sticky bottom-3 z-20 flex flex-col items-center gap-3 bg-sun p-4 sm:flex-row sm:justify-between sm:p-5">
            {state.isPublic ? (
              <PublicStartBar missing={missing} autoStartAt={state.autoStartAt} />
            ) : isHost ? (
              <>
                <div className="text-center sm:text-left">
                  <div className="font-display text-xl font-bold">{missing > 0 ? `Need ${missing} more player${missing > 1 ? "s" : ""}` : "Everyone here?"}</div>
                  <div className="text-sm font-bold text-ink/70">{missing > 0 ? "Send your friends the invite link above." : "Starting a game resets the scoreboard."}</div>
                </div>
                <button
                  className="btn btn-primary w-full px-8 py-4 text-2xl sm:w-auto"
                  disabled={missing > 0}
                  onClick={() => {
                    sfx.click();
                    socket.emit("host:start");
                  }}
                >
                  <Icon name="play" size={24} />
                  Start game
                </button>
              </>
            ) : (
              <div className="flex w-full items-center justify-center gap-3 py-2 font-display text-xl font-bold">
                Waiting for {host?.name ?? "the host"} to start
                <span className="flex gap-1" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="h-2.5 w-2.5 animate-bob rounded-full bg-ink" style={{ animationDelay: `${i * 0.15}s` }} />
                  ))}
                </span>
              </div>
            )}
          </section>

          {!state.isPublic && <SettingsPanel />}
        </div>

        <aside className="lg:sticky lg:top-3 lg:h-[calc(100dvh-100px)]">
          <Chat className="h-96 lg:h-full" />
        </aside>
      </main>
    </div>
  );
}

function PublicStartBar({ missing, autoStartAt }: { missing: number; autoStartAt: number | null }) {
  const now = useServerNow(250);
  const secs = autoStartAt ? Math.max(0, Math.ceil((autoStartAt - now) / 1000)) : null;
  return (
    <div className="flex w-full flex-col items-center gap-1 py-1 text-center">
      <div className="flex items-center gap-3 font-display text-xl font-bold sm:text-2xl">
        {secs !== null ? (
          <>Game starts in <span className="inline-block min-w-[2ch] tabular-nums text-tomato-dark">{secs}</span></>
        ) : (
          <>
            Finding {missing} more player{missing === 1 ? "" : "s"}
            <span className="flex gap-1" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <span key={i} className="h-2.5 w-2.5 animate-bob rounded-full bg-ink" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </span>
          </>
        )}
      </div>
      <div className="text-sm font-bold text-ink/70">
        {secs !== null ? "More players can still jump in before it starts." : "This is a public game. It starts by itself once enough people join."}
      </div>
    </div>
  );
}

function InviteCard({ code, isPublic }: { code: string; isPublic: boolean }) {
  const link = `${window.location.origin}/r/${code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      sfx.pop();
      toast("Invite link copied!", "success");
    } catch {
      toast("Couldn't copy. Select the link and copy it manually.", "error");
    }
  };
  const share = async () => {
    try {
      await navigator.share({ title: "Faux Pas", text: "Come play Faux Pas with me!", url: link });
    } catch {
      /* cancelled */
    }
  };
  return (
    <section className="card-lg relative overflow-hidden bg-grape p-5 text-white animate-slide-up sm:p-6">
      <svg className="absolute -right-6 -top-6 h-40 w-40 animate-spin-slow opacity-25" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2l2.9 6.6 7.1.6-5.4 4.7 1.7 7L12 17.3 5.7 21l1.7-7L2 9.2l7.1-.6Z" fill="#fff" />
      </svg>
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="font-display text-sm font-semibold uppercase tracking-widest text-white/80">{isPublic ? "Public game · invite a friend" : "Room code"}</div>
          <div className="text-outline font-display text-5xl font-bold tracking-[0.18em] sm:text-6xl" style={{ WebkitTextStroke: "5px var(--color-ink)" }}>
            {code}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2 sm:max-w-[60%]">
          <div className="truncate rounded-xl border-[3px] border-ink bg-white px-3 py-2 font-bold text-ink" title={link}>
            {link}
          </div>
          <div className="flex gap-2">
            <button className="btn btn-sun flex-1" onClick={copy}>
              <Icon name="copy" size={20} /> Copy invite link
            </button>
            {typeof navigator.share === "function" && (
              <button className="btn btn-white !px-3" onClick={share} aria-label="Share invite link">
                <Icon name="share" size={20} />
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function PlayerCard({ player, index }: { player: PublicPlayer; index: number }) {
  const state = useApp((s) => s.state)!;
  const me = useMe();
  const isHost = useIsHost();
  const isMe = me?.id === player.id;
  const [editing, setEditing] = useState(false);
  const [kicking, setKicking] = useState(false);
  return (
    <div
      className={`relative flex min-h-36 flex-col items-center gap-1.5 rounded-2xl border-[3px] border-ink p-3 pt-4 text-center animate-pop-in ${isMe ? "bg-cream" : "bg-white"} ${player.connected ? "" : "opacity-50 grayscale"}`}
      style={{ animationDelay: `${index * 40}ms` }}
    >
      {state.hostId === player.id && (
        <span className="absolute -left-2 -top-3 z-10 -rotate-6 rounded-full border-[2.5px] border-ink bg-sun px-2 py-0.5 text-[11px] font-black uppercase tracking-wider">
          👑 Host
        </span>
      )}
      <Avatar avatar={player.avatar} color={player.color} size={64} className={player.connected ? "animate-bob" : ""} />
      <div className="w-full truncate font-display text-lg font-bold leading-tight" title={player.name}>
        {player.name}
      </div>
      <div className="flex items-center gap-1.5 text-xs font-extrabold text-ink-soft">
        <span className="h-3 w-3 rounded-full border-2 border-ink" style={{ background: player.color }} />
        {player.connected ? (isMe ? "You" : "Ready") : "Reconnecting…"}
      </div>
      {isMe && (
        <button className="btn btn-white btn-sm mt-1 !px-2 !py-1 text-sm" onClick={() => setEditing(true)}>
          <Icon name="pencil" size={14} /> Edit
        </button>
      )}
      {isHost && !isMe && (
        <button
          className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full border-2 border-ink bg-white hover:bg-tomato hover:text-white"
          onClick={() => setKicking(true)}
          aria-label={`Remove ${player.name}`}
          title="Remove player"
        >
          <Icon name="x" size={14} strokeWidth={3.2} />
        </button>
      )}
      {editing && <EditMeModal player={player} onClose={() => setEditing(false)} />}
      {kicking && (
        <Modal onClose={() => setKicking(false)}>
          <div className="flex flex-col items-center text-center">
            <Avatar avatar={player.avatar} color={player.color} size={72} mood="shock" />
            <h2 className="mt-2 font-display text-2xl font-bold">Remove {player.name}?</h2>
            <p className="mt-1 font-semibold text-ink-soft">They won't be able to rejoin this room with the same session.</p>
            <div className="mt-6 flex gap-3">
              <button className="btn btn-white" onClick={() => setKicking(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={() => {
                  socket.emit("host:kick", player.id);
                  setKicking(false);
                }}
              >
                Remove
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function EditMeModal({ player, onClose }: { player: PublicPlayer; onClose: () => void }) {
  const others = useApp((s) => s.state!.players.filter((p) => p.id !== player.id).map((p) => p.color).join(","));
  const [name, setName] = useState(player.name);
  const [avatar, setAvatar] = useState(player.avatar);
  const [color, setColor] = useState(player.color);
  const save = () => {
    if (!name.trim()) return toast("Your name can't be empty.", "error");
    socket.emit("player:update", { name: name.trim(), avatar, color });
    saveProfile({ name: name.trim(), avatar, color });
    sfx.pop();
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <h2 className="mb-4 font-display text-2xl font-bold">Edit your artist</h2>
      <AvatarEditor name={name} avatar={avatar} color={color} onName={setName} onAvatar={setAvatar} onColor={setColor} takenColors={others.split(",")} onSubmit={save} />
      <div className="mt-6 flex justify-end gap-3">
        <button className="btn btn-white" onClick={onClose}>
          Cancel
        </button>
        <button className="btn btn-primary" onClick={save}>
          Save
        </button>
      </div>
    </Modal>
  );
}
