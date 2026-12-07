import { useEffect } from "react";
import { Avatar } from "./components/Avatar";
import { ConnectionBanner, Modal, Spinner, Toasts } from "./components/ui";
import { clearKicked, useApp } from "./lib/store";
import { Game } from "./screens/Game";
import { Home } from "./screens/Home";
import { Lobby } from "./screens/Lobby";
import { Results } from "./screens/Results";

export function App() {
  return (
    <>
      <Screen />
      <Toasts />
      <ConnectionBanner />
      <KickedModal />
    </>
  );
}

function Screen() {
  const route = useApp((s) => s.route);
  const session = useApp((s) => s.session);
  const state = useApp((s) => s.state);
  const phase = useApp((s) => s.state?.phase);
  const joining = useApp((s) => s.joining);

  // Each screen starts at the top (lobby → game → results).
  const screen = route.name === "home" ? "home" : phase === "lobby" || phase === "results" ? phase : phase ? "game" : "wait";
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [screen, route.name === "room" ? route.code : ""]);

  if (route.name === "home") return <Home />;

  const inThisRoom = session?.code === route.code;
  if (!inThisRoom) return <Home inviteCode={route.code} />;
  if (!state || state.code !== route.code) return <Spinner label={joining ? "Joining room…" : "Connecting…"} />;

  // key on the phase family so screens animate in fresh
  if (phase === "lobby") return <Lobby key="lobby" />;
  if (phase === "results") return <Results key={`results-${state.game?.round}`} />;
  return <Game key="game" />;
}

function KickedModal() {
  const kicked = useApp((s) => s.kicked);
  if (!kicked) return null;
  return (
    <Modal>
      <div className="flex flex-col items-center text-center">
        <Avatar avatar={{ eyes: 2, mouth: 2, hat: 0 }} color="#4ea8ff" size={80} />
        <h2 className="mt-3 font-display text-2xl font-bold">You left the room</h2>
        <p className="mt-1 font-semibold text-ink-soft">{kicked}</p>
        <button className="btn btn-primary mt-6" onClick={clearKicked}>
          Back to the menu
        </button>
      </div>
    </Modal>
  );
}
