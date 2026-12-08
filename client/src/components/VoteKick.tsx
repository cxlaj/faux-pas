import { useState } from "react";
import { kickVotesNeeded } from "../../../shared/protocol";
import { socket, useApp } from "../lib/store";
import { sfx } from "../lib/sound";
import { Avatar } from "./Avatar";
import { Modal } from "./ui";

/** Players this tab has voted against, per room. Votes can't be taken back, so this only grows. */
const myVotes = new Map<string, Set<string>>();

/** Public rooms have no host, so players remove someone by majority vote. */
export function VoteKickModal({ onClose }: { onClose: () => void }) {
  const state = useApp((s) => s.state);
  const myId = useApp((s) => s.session?.playerId);
  const [, rerender] = useState(0);
  if (!state) return null;
  const mine = myVotes.get(state.code) ?? new Set<string>();
  const others = state.players.filter((p) => p.id !== myId);
  const connected = state.players.filter((p) => p.connected);

  const vote = (id: string) => {
    socket.emit("kick:vote", id);
    mine.add(id);
    myVotes.set(state.code, mine);
    sfx.pop();
    rerender((n) => n + 1);
  };

  return (
    <Modal onClose={onClose}>
      <h2 className="font-display text-2xl font-bold">Vote to remove a player</h2>
      <p className="mt-1 font-semibold text-ink-soft">
        Someone being rude or ruining the game? If most of the other players agree, they're removed. Votes are anonymous and can't be undone.
      </p>
      <ul className="mt-4 flex flex-col gap-2">
        {others.length === 0 && <li className="font-bold text-ink-soft">Nobody else is here yet.</li>}
        {others.map((p) => {
          const votes = state.kickVotes[p.id] ?? 0;
          const needed = kickVotesNeeded(connected.filter((c) => c.id !== p.id).length);
          const voted = mine.has(p.id);
          return (
            <li key={p.id} className="flex items-center gap-3 rounded-2xl border-[3px] border-ink bg-white p-2 pr-3">
              <Avatar avatar={p.avatar} color={p.color} size={40} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-lg font-bold leading-tight">{p.name}</div>
                <div className="text-xs font-extrabold text-ink-soft">
                  {votes}/{needed} votes
                </div>
              </div>
              <button className={`btn btn-sm ${voted ? "btn-white" : "btn-primary"}`} disabled={voted} onClick={() => vote(p.id)}>
                {voted ? "Voted" : "Vote"}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex justify-end">
        <button className="btn btn-white" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
