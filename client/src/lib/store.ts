import { useSyncExternalStore } from "react";
import { io, type Socket } from "socket.io-client";
import {
  AVATAR_EYES,
  AVATAR_HATS,
  AVATAR_MOUTHS,
  type Ack,
  type Avatar,
  type ChatMessage,
  type ClientToServer,
  type JoinResult,
  type PrivateInfo,
  type PublicState,
  type ServerToClient,
} from "../../../shared/protocol";
import { strokeStore } from "./strokes";
import { sfx } from "./sound";

// ───────────────────────────── types ─────────────────────────────

export interface Session {
  code: string;
  playerId: string;
  token: string;
}

export interface Profile {
  name: string;
  avatar: Avatar;
  color?: string;
}

export interface Toast {
  id: number;
  kind: "info" | "error" | "success";
  text: string;
}

export type Route = { name: "home" } | { name: "room"; code: string };

interface AppState {
  conn: "connecting" | "online" | "offline";
  route: Route;
  session: Session | null;
  joining: boolean;
  joinError: string | null;
  state: PublicState | null;
  you: PrivateInfo | null;
  chat: ChatMessage[];
  unread: number;
  toasts: Toast[];
  kicked: string | null;
  muted: boolean;
}

// ───────────────────────────── storage ─────────────────────────────

const SESSION_KEY = "fauxpas.session";
const PROFILE_KEY = "fauxpas.profile";
const MUTE_KEY = "fauxpas.muted";

function read<T>(storage: () => Storage, key: string): T | null {
  try {
    const raw = storage().getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(storage: () => Storage, key: string, value: unknown) {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, JSON.stringify(value));
  } catch {
    /* private mode etc. */
  }
}
// Session lives in sessionStorage: it survives a refresh, and every tab is its own player.
const ss = () => window.sessionStorage;
const ls = () => window.localStorage;

export function randomAvatar(): Avatar {
  const r = (n: number) => Math.floor(Math.random() * n);
  return { eyes: r(AVATAR_EYES), mouth: r(AVATAR_MOUTHS), hat: r(AVATAR_HATS) };
}

export function loadProfile(): Profile {
  const p = read<Profile>(ls, PROFILE_KEY);
  return {
    name: typeof p?.name === "string" ? p.name : "",
    avatar: p?.avatar ?? randomAvatar(),
    color: p?.color,
  };
}
export function saveProfile(p: Profile) {
  write(ls, PROFILE_KEY, p);
}

// ───────────────────────────── store ─────────────────────────────

function parseRoute(): Route {
  const m = window.location.pathname.match(/^\/r\/([A-Za-z0-9]{4,8})\/?$/);
  return m ? { name: "room", code: m[1].toUpperCase() } : { name: "home" };
}

let app: AppState = {
  conn: "connecting",
  route: parseRoute(),
  session: read<Session>(ss, SESSION_KEY),
  joining: false,
  joinError: null,
  state: null,
  you: null,
  chat: [],
  unread: 0,
  toasts: [],
  kicked: null,
  muted: read<boolean>(ls, MUTE_KEY) ?? false,
};
const listeners = new Set<() => void>();

function set(patch: Partial<AppState>) {
  app = { ...app, ...patch };
  for (const l of listeners) l();
}
export const getApp = () => app;

export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => selector(app),
  );
}

// ───────────────────────────── clock ─────────────────────────────

let clockOffset = 0;
/** Current time on the server's clock (timers are all server timestamps). */
export const serverNow = () => Date.now() + clockOffset;

async function syncClock() {
  const samples: { offset: number; rtt: number }[] = [];
  for (let i = 0; i < 4; i++) {
    const t0 = Date.now();
    const serverTime = await new Promise<number>((resolve) => socket.timeout(3000).emit("time:sync", t0, (err, t) => resolve(err ? NaN : t)));
    const t1 = Date.now();
    if (Number.isFinite(serverTime)) samples.push({ offset: serverTime - (t0 + t1) / 2, rtt: t1 - t0 });
  }
  if (samples.length) {
    samples.sort((a, b) => a.rtt - b.rtt);
    clockOffset = samples[0].offset;
  }
}

// ───────────────────────────── toasts ─────────────────────────────

let toastId = 0;
export function toast(text: string, kind: Toast["kind"] = "info") {
  const t = { id: ++toastId, kind, text };
  set({ toasts: [...app.toasts.slice(-3), t] });
  setTimeout(() => set({ toasts: app.toasts.filter((x) => x.id !== t.id) }), kind === "error" ? 4200 : 3000);
}

// ───────────────────────────── socket ─────────────────────────────

export const socket: Socket<ServerToClient, ClientToServer> = io({
  transports: ["websocket", "polling"],
  reconnectionDelay: 500,
  reconnectionDelayMax: 3000,
});

socket.on("connect", () => {
  set({ conn: "online" });
  void syncClock();
  // Rejoin automatically after a refresh or a dropped connection.
  const { route, session } = app;
  if (route.name === "room" && session && session.code === route.code) void rejoin(session);
});
socket.on("disconnect", () => set({ conn: "offline" }));
socket.io.on("reconnect_attempt", () => set({ conn: "connecting" }));

socket.on("state", (state) => {
  const prev = app.state;
  set({ state });
  if (prev && prev.phase === "lobby" && state.phase === "lobby" && state.players.length > prev.players.length) sfx.join();
});
socket.on("you", (you) => set({ you }));
socket.on("strokes:sync", (strokes) => strokeStore.sync(strokes));
socket.on("stroke:begin", (s) => strokeStore.begin(s));
socket.on("stroke:points", (p) => strokeStore.points(p.id, p.pts));
socket.on("stroke:end", (p) => strokeStore.end(p.id));
socket.on("chat:history", (chat) => set({ chat, unread: 0 }));
socket.on("chat:message", (msg) => {
  set({ chat: [...app.chat.slice(-99), msg], unread: app.unread + (msg.playerId && msg.playerId !== app.session?.playerId ? 1 : 0) });
  if (msg.playerId && msg.playerId !== app.session?.playerId) sfx.blip();
});
socket.on("notice", (n) => toast(n.text, n.kind));
socket.on("kicked", (reason) => {
  setSession(null);
  set({ kicked: reason, state: null, you: null, chat: [] });
  strokeStore.sync([]);
});
socket.on("connect_error", () => set({ conn: "offline" }));

function setSession(session: Session | null) {
  write(ss, SESSION_KEY, session);
  set({ session });
}

async function rejoin(session: Session) {
  const profile = loadProfile();
  set({ joining: true });
  const r = await emitJoin({ code: session.code, name: profile.name || "Player", avatar: profile.avatar, token: session.token });
  set({ joining: false });
  if (r.ok) {
    setSession({ code: r.code, playerId: r.playerId, token: r.token });
  } else {
    setSession(null);
    set({ joinError: r.error, state: null });
  }
}

function emitJoin(payload: Parameters<ClientToServer["room:join"]>[0]) {
  return new Promise<Ack<JoinResult>>((resolve) => {
    socket.timeout(8000).emit("room:join", payload, (err, r) => resolve(err ? { ok: false, error: "The server didn't answer. Check your connection." } : r));
  });
}

// ───────────────────────────── navigation & actions ─────────────────────────────

export function navigate(route: Route, replace = false) {
  const url = route.name === "room" ? `/r/${route.code}` : "/";
  if (window.location.pathname !== url) {
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
  }
  set({ route, joinError: null });
}
window.addEventListener("popstate", () => {
  const route = parseRoute();
  if (route.name === "home" && app.session) leaveRoom(false);
  set({ route });
});

export function createRoom(profile: Profile) {
  return openRoom("room:create", profile);
}

/** Drop into a public game with strangers (or open one if none has space). */
export function quickPlay(profile: Profile) {
  return openRoom("room:quickplay", profile);
}

async function openRoom(event: "room:create" | "room:quickplay", profile: Profile): Promise<boolean> {
  saveProfile(profile);
  set({ joining: true, joinError: null, kicked: null });
  const r = await new Promise<Ack<JoinResult>>((resolve) =>
    socket.timeout(8000).emit(event, profile, (err, res) => resolve(err ? { ok: false, error: "The server didn't answer. Check your connection." } : res)),
  );
  set({ joining: false });
  if (!r.ok) {
    toast(r.error, "error");
    return false;
  }
  setSession({ code: r.code, playerId: r.playerId, token: r.token });
  navigate({ name: "room", code: r.code });
  return true;
}

export async function joinRoom(code: string, profile: Profile): Promise<boolean> {
  saveProfile(profile);
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  set({ joining: true, joinError: null, kicked: null });
  const sameRoom = app.session?.code === clean ? app.session.token : undefined;
  const r = await emitJoin({ code: clean, name: profile.name, avatar: profile.avatar, color: profile.color, token: sameRoom });
  set({ joining: false });
  if (!r.ok) {
    set({ joinError: r.error });
    toast(r.error, "error");
    return false;
  }
  setSession({ code: r.code, playerId: r.playerId, token: r.token });
  navigate({ name: "room", code: r.code });
  return true;
}

export function leaveRoom(goHome = true) {
  socket.emit("room:leave");
  setSession(null);
  set({ state: null, you: null, chat: [], unread: 0 });
  strokeStore.sync([]);
  if (goHome) navigate({ name: "home" });
}

export function clearKicked() {
  set({ kicked: null });
  navigate({ name: "home" });
}

export function markChatRead() {
  if (app.unread) set({ unread: 0 });
}

export function setMuted(muted: boolean) {
  write(ls, MUTE_KEY, muted);
  set({ muted });
}

// ───────────────────────────── selectors ─────────────────────────────

export function useMe() {
  return useApp((s) => s.state?.players.find((p) => p.id === s.session?.playerId) ?? null);
}
export function useIsHost() {
  return useApp((s) => !!s.state && s.state.hostId === s.session?.playerId);
}
