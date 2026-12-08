import { useState, type ReactNode } from "react";
import { leaveRoom, useApp } from "../lib/store";
import { Icon, Logo, Modal, MuteButton } from "./ui";
import { VoteKickModal } from "./VoteKick";

export function TopBar({ children }: { children?: ReactNode }) {
  const code = useApp((s) => s.state?.code);
  const isPublic = useApp((s) => !!s.state?.isPublic);
  const [confirm, setConfirm] = useState(false);
  const [voting, setVoting] = useState(false);
  return (
    <header className="relative z-20 flex items-center gap-2 px-3 py-2 sm:gap-3 sm:px-5 sm:py-3">
      <div className="shrink-0">
        <Logo size="sm" />
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-2">{children}</div>
      {code && (
        <span className="chip hidden bg-white font-display tracking-[0.15em] sm:inline-flex" title="Room code">
          {code}
        </span>
      )}
      {isPublic && (
        <button className="btn btn-white btn-sm !px-2.5" onClick={() => setVoting(true)} aria-label="Vote to remove a player" title="Vote to remove a player">
          <Icon name="flag" size={20} />
        </button>
      )}
      <MuteButton />
      <button className="btn btn-white btn-sm !px-2.5" onClick={() => setConfirm(true)} aria-label="Leave room" title="Leave room">
        <Icon name="exit" size={20} />
      </button>
      {voting && <VoteKickModal onClose={() => setVoting(false)} />}
      {confirm && (
        <Modal onClose={() => setConfirm(false)}>
          <h2 className="font-display text-2xl font-bold">Leave this room?</h2>
          <p className="mt-2 font-semibold text-ink-soft">You can rejoin with the invite link, but your score for this game will be lost.</p>
          <div className="mt-6 flex justify-end gap-3">
            <button className="btn btn-white" onClick={() => setConfirm(false)}>
              Stay
            </button>
            <button className="btn btn-primary" onClick={() => leaveRoom()}>
              Leave
            </button>
          </div>
        </Modal>
      )}
    </header>
  );
}
