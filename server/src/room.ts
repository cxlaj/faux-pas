import type { Server, Socket } from "socket.io";
import {
  GUESS_TIME_SEC,
  MAX_PLAYERS,
  MAX_STROKE_POINTS,
  MIN_PLAYERS,
  PLAYER_COLORS,
  PUBLIC_FULL_COUNTDOWN_MS,
  PUBLIC_LOBBY_COUNTDOWN_MS,
  PUBLIC_MAX_PLAYERS,
  PUBLIC_RESULTS_MS,
  ROLE_REVEAL_MS,
  SETTING_LIMITS,
  TURN_GAP_MS,
  TWO_FAKES_MIN_PLAYERS,
  VOTE_REVEAL_MS,
  type Avatar,
  type ChatMessage,
  type ClientToServer,
  type CustomCategory,
  type Phase,
  type PrivateInfo,
  type PublicState,
  type RoundResult,
  type ServerToClient,
  type Settings,
  type Stroke,
  type Turn,
  type VoteEntry,
  type VoteReveal,
  type WinReason,
  kickVotesNeeded,
} from "../../shared/protocol.js";
import { CATEGORIES, CATEGORY_IDS, CATEGORY_META } from "./words.js";
import {
  RateLimiter,
  censor,
  clampInt,
  cleanChat,
  cleanName,
  cleanText,
  containsWord,
  guessMatches,
  makeId,
  makeToken,
  pick,
  shuffle,
} from "./util.js";

export interface SocketData {
  roomCode?: string;
  playerId?: string;
}
export type IO = Server<ClientToServer, ServerToClient, {}, SocketData>;
export type Sock = Socket<ClientToServer, ServerToClient, {}, SocketData>;

export interface Player {
  id: string;
  token: string;
  name: string;
  avatar: Avatar;
  color: string;
  socketId: string | null;
  connected: boolean;
  score: number;
  wins: number;
  joinedAt: number;
  inRound: boolean;
  chatLimiter: RateLimiter;
  removeTimer: NodeJS.Timeout | null;
  /** Address they joined from, so a player voted out of a public room can't walk straight back in. */
  ip: string;
}

interface RoundState {
  round: number;
  categoryName: string;
  word: string;
  fakeIds: string[];
  participants: string[];
  order: string[];
  turnsPerPlayer: number;
  totalTurns: number;
  completedTurns: (string | null)[];
  turn: Turn | null;
  strokeTaken: boolean;
  activeStroke: Stroke | null;
  strokes: Stroke[];
  phaseEndsAt: number | null;
  votes: Map<string, string>;
  candidates: string[];
  isRunoff: boolean;
  firstVotes: VoteEntry[] | null;
  runoffVotes: VoteEntry[] | null;
  voteReveal: VoteReveal | null;
  guesserId: string | null;
  result: RoundResult | null;
}

const ACTIVE_PHASES: Phase[] = ["roleReveal", "drawing", "discussion", "voting", "voteReveal", "guess"];
const LOBBY_GRACE_MS = 30_000;
const GAME_GRACE_MS = 120_000;
const HOST_GRACE_MS = 6_000;
const NETWORK_GRACE_MS = 300;

// Test hook (npm test only): shrinks public-room waits so a full round runs in seconds.
const FAST_PUBLIC = process.env.FAUXPAS_FAST_PUBLIC === "1";
const LOBBY_COUNTDOWN_MS = FAST_PUBLIC ? 3000 : PUBLIC_LOBBY_COUNTDOWN_MS;
const FULL_COUNTDOWN_MS = FAST_PUBLIC ? 1000 : PUBLIC_FULL_COUNTDOWN_MS;
const RESULTS_PAUSE_MS = FAST_PUBLIC ? 1500 : PUBLIC_RESULTS_MS;

export const DEFAULT_SETTINGS: Settings = {
  drawTime: 15,
  turnsPerPlayer: 2,
  rounds: 5,
  discussionTime: 60,
  voteTime: 30,
  difficulty: "mixed",
  categories: [...CATEGORY_IDS],
  customCategories: [],
  fakeCount: 1,
};

export class Room {
  readonly players = new Map<string, Player>();
  hostId = "";
  phase: Phase = "lobby";
  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  game: RoundState | null = null;
  gamesPlayed = 0;
  lastActivity = Date.now();
  emptySince: number | null = null;

  private chat: ChatMessage[] = [];
  private usedWords = new Set<string>();
  private lastFakeIds: string[] = [];
  private bannedTokens = new Set<string>();
  private bannedIps = new Set<string>();
  /** Public rooms: target id -> ids of players who voted to remove them. */
  private kickVotes = new Map<string, Set<string>>();
  private timer: NodeJS.Timeout | null = null;
  private timerGen = 0;
  private hostTimer: NodeJS.Timeout | null = null;
  /** Public rooms: the lobby countdown / results pause. */
  private autoTimer: NodeJS.Timeout | null = null;
  private autoStartAt: number | null = null;
  private autoPhase: Phase | null = null;

  constructor(
    readonly code: string,
    private io: IO,
    /** Matchmade room: nobody is host, it starts and moves on by itself. */
    readonly isPublic = false,
  ) {
    if (isPublic) this.settings.rounds = 3;
    if (isPublic && FAST_PUBLIC) Object.assign(this.settings, { drawTime: 5, turnsPerPlayer: 1, discussionTime: 2, voteTime: 10 });
  }

  get maxPlayers() {
    return this.isPublic ? PUBLIC_MAX_PLAYERS : MAX_PLAYERS;
  }

  // ───────────────────────────── players ─────────────────────────────

  get isFull() {
    return this.players.size >= this.maxPlayers;
  }

  isBanned(token: string | undefined, ip?: string) {
    return (!!token && this.bannedTokens.has(token)) || (!!ip && this.bannedIps.has(ip));
  }

  findByToken(token: string | undefined): Player | undefined {
    if (!token) return undefined;
    for (const p of this.players.values()) if (p.token === token) return p;
    return undefined;
  }

  connectedPlayers() {
    return [...this.players.values()].filter((p) => p.connected);
  }

  private uniqueName(name: string, exceptId?: string) {
    const taken = new Set(
      [...this.players.values()].filter((p) => p.id !== exceptId).map((p) => p.name.toLowerCase()),
    );
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i < 100; i++) {
      const suffix = ` ${i}`;
      const candidate = name.slice(0, 16 - suffix.length) + suffix;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return name.slice(0, 10) + " " + makeId(2);
  }

  private freeColors(exceptId?: string) {
    const used = new Set([...this.players.values()].filter((p) => p.id !== exceptId).map((p) => p.color));
    return PLAYER_COLORS.filter((c) => !used.has(c));
  }

  addPlayer(name: string, avatar: Avatar, wantedColor?: string, ip = ""): Player {
    const free = this.freeColors();
    const color = wantedColor && free.includes(wantedColor as never) ? wantedColor : free[0];
    const player: Player = {
      id: makeId(6),
      token: makeToken(),
      name: this.uniqueName(name),
      avatar,
      color,
      socketId: null,
      connected: false,
      score: 0,
      wins: 0,
      joinedAt: Date.now(),
      inRound: false,
      chatLimiter: new RateLimiter(5, 1),
      removeTimer: null,
      ip,
    };
    this.players.set(player.id, player);
    if (!this.hostId || !this.players.has(this.hostId)) this.hostId = player.id;
    this.system(`${player.name} joined the room`);
    return player;
  }

  /** Bind a (re)connecting socket to a player and send them everything they need. */
  attach(player: Player, socket: Sock) {
    const old = player.socketId && player.socketId !== socket.id ? this.io.sockets.sockets.get(player.socketId) : null;
    if (old) {
      old.emit("kicked", "You opened this room somewhere else.");
      old.data.roomCode = undefined;
      old.data.playerId = undefined;
      old.leave(this.code);
    }
    const wasConnected = player.connected;
    player.socketId = socket.id;
    player.connected = true;
    if (player.removeTimer) clearTimeout(player.removeTimer);
    player.removeTimer = null;
    socket.data.roomCode = this.code;
    socket.data.playerId = player.id;
    socket.join(this.code);
    this.emptySince = null;
    this.touch();

    if (!wasConnected && player.id === this.hostId && this.hostTimer) {
      clearTimeout(this.hostTimer);
      this.hostTimer = null;
    }

    socket.emit("chat:history", this.chat);
    socket.emit("strokes:sync", this.strokesForSync());
    socket.emit("you", this.privateInfo(player));
    this.broadcast();
  }

  handleDisconnect(playerId: string, socketId: string) {
    const player = this.players.get(playerId);
    if (!player || player.socketId !== socketId) return;
    player.connected = false;
    player.socketId = null;
    this.touch();

    const grace = this.phase === "lobby" ? LOBBY_GRACE_MS : GAME_GRACE_MS;
    player.removeTimer = setTimeout(() => {
      if (!player.connected && this.players.has(player.id)) this.removePlayer(player.id, `${player.name} left`);
    }, grace);

    if (playerId === this.hostId) {
      if (this.hostTimer) clearTimeout(this.hostTimer);
      this.hostTimer = setTimeout(() => {
        this.hostTimer = null;
        const host = this.players.get(this.hostId);
        if (!host || !host.connected) this.migrateHost();
      }, HOST_GRACE_MS);
    }

    if (this.connectedPlayers().length === 0) this.emptySince = Date.now();

    // Don't make everyone wait on someone who just dropped.
    const g = this.game;
    if (g && this.phase === "drawing" && g.turn?.drawerId === playerId) {
      this.finishTurn();
      return;
    }
    if (this.phase === "voting") this.checkVotingComplete();
    this.broadcast();
  }

  leave(playerId: string, socket: Sock) {
    const player = this.players.get(playerId);
    socket.leave(this.code);
    socket.data.roomCode = undefined;
    socket.data.playerId = undefined;
    if (player) this.removePlayer(playerId, `${player.name} left`);
  }

  kick(byId: string, targetId: string) {
    if (this.isPublic || byId !== this.hostId || byId === targetId) return;
    const target = this.players.get(targetId);
    if (!target) return;
    this.eject(target, "The host removed you from the room.", `${target.name} was removed by the host`);
  }

  private eject(target: Player, reason: string, message: string) {
    this.bannedTokens.add(target.token);
    if (this.isPublic && target.ip) this.bannedIps.add(target.ip);
    const sock = target.socketId ? this.io.sockets.sockets.get(target.socketId) : null;
    if (sock) {
      sock.emit("kicked", reason);
      sock.leave(this.code);
      sock.data.roomCode = undefined;
      sock.data.playerId = undefined;
    }
    this.removePlayer(target.id, message);
  }

  private kickNeeded(targetId: string) {
    return kickVotesNeeded(this.connectedPlayers().filter((p) => p.id !== targetId).length);
  }

  /** Public rooms have no host, so players remove trolls by majority vote. */
  voteKick(voterId: string, targetId: string) {
    if (!this.isPublic || voterId === targetId) return;
    const target = this.players.get(targetId);
    if (!target || !this.players.has(voterId)) return;
    const votes = this.kickVotes.get(targetId) ?? new Set<string>();
    if (votes.has(voterId)) return;
    votes.add(voterId);
    this.kickVotes.set(targetId, votes);
    this.system(`Someone voted to remove ${target.name} (${votes.size}/${this.kickNeeded(targetId)})`);
    if (!this.applyKickVotes()) this.broadcast();
  }

  /** Remove anyone who has reached the vote threshold. Returns true if someone was removed. */
  private applyKickVotes(): boolean {
    for (const [targetId, votes] of this.kickVotes) {
      const target = this.players.get(targetId);
      if (!target) {
        this.kickVotes.delete(targetId);
        continue;
      }
      if (votes.size >= this.kickNeeded(targetId)) {
        this.kickVotes.delete(targetId);
        this.eject(target, "The other players voted to remove you from this game.", `${target.name} was removed by a vote`);
        return true;
      }
    }
    return false;
  }

  private removePlayer(playerId: string, message: string) {
    const player = this.players.get(playerId);
    if (!player) return;
    if (player.removeTimer) clearTimeout(player.removeTimer);
    this.players.delete(playerId);
    this.kickVotes.delete(playerId);
    for (const votes of this.kickVotes.values()) votes.delete(playerId);
    this.system(message);
    if (playerId === this.hostId) this.migrateHost();
    if (this.players.size === 0) {
      this.clearTimer();
      this.emptySince = Date.now();
      return;
    }
    this.onPlayerGone(playerId);
    this.broadcast();
  }

  private migrateHost() {
    const candidates = [...this.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const next = candidates.find((p) => p.connected) ?? candidates[0];
    if (!next || next.id === this.hostId) return;
    this.hostId = next.id;
    if (!this.isPublic) this.system(`${next.name} is now the host`);
    this.broadcast();
  }

  /** Keep a running round consistent when someone leaves for good. */
  private onPlayerGone(playerId: string) {
    const g = this.game;
    if (!g || !ACTIVE_PHASES.includes(this.phase)) return;
    if (!g.participants.includes(playerId)) return;

    const remaining = g.participants.filter((id) => this.players.has(id));
    if (g.fakeIds.includes(playerId) || remaining.length < 2) {
      this.toLobby(
        g.fakeIds.includes(playerId)
          ? "The faker left, so this round was cancelled."
          : "Not enough players left, so the round was cancelled.",
      );
      return;
    }

    if (this.phase === "drawing" && g.turn?.drawerId === playerId) {
      this.finishTurn();
      return;
    }
    if (this.phase === "voting") {
      g.votes.delete(playerId);
      for (const [voter, target] of g.votes) if (target === playerId) g.votes.delete(voter);
      g.candidates = g.candidates.filter((id) => id !== playerId);
      this.checkVotingComplete();
    }
  }

  updatePlayer(playerId: string, p: { name?: unknown; avatar?: Avatar; color?: unknown }) {
    const player = this.players.get(playerId);
    if (!player || this.phase !== "lobby") return;
    if (p.name !== undefined) {
      const name = cleanName(p.name);
      if (name && name !== player.name) {
        const old = player.name;
        player.name = this.uniqueName(name, playerId);
        this.system(`${old} is now ${player.name}`);
      }
    }
    if (p.avatar) player.avatar = p.avatar;
    if (typeof p.color === "string" && this.freeColors(playerId).includes(p.color as never)) player.color = p.color;
    this.broadcast();
  }

  // ───────────────────────────── settings ─────────────────────────────

  updateSettings(byId: string, raw: Partial<Settings>) {
    if (this.isPublic || byId !== this.hostId) return;
    if (this.phase !== "lobby" && this.phase !== "results") return;
    if (!raw || typeof raw !== "object") return;
    const s = this.settings;
    const L = SETTING_LIMITS;
    if ("drawTime" in raw) s.drawTime = clampInt(raw.drawTime, L.drawTime.min, L.drawTime.max, s.drawTime);
    if ("turnsPerPlayer" in raw)
      s.turnsPerPlayer = clampInt(raw.turnsPerPlayer, L.turnsPerPlayer.min, L.turnsPerPlayer.max, s.turnsPerPlayer);
    if ("rounds" in raw) s.rounds = clampInt(raw.rounds, L.rounds.min, L.rounds.max, s.rounds);
    if ("discussionTime" in raw)
      s.discussionTime = clampInt(raw.discussionTime, L.discussionTime.min, L.discussionTime.max, s.discussionTime);
    if ("voteTime" in raw) s.voteTime = clampInt(raw.voteTime, L.voteTime.min, L.voteTime.max, s.voteTime);
    if ("difficulty" in raw && ["easy", "medium", "hard", "mixed"].includes(raw.difficulty as string))
      s.difficulty = raw.difficulty!;
    if ("fakeCount" in raw) s.fakeCount = raw.fakeCount === 2 ? 2 : 1;

    if ("customCategories" in raw && Array.isArray(raw.customCategories)) {
      const before = new Set(s.customCategories.map((c) => c.id));
      s.customCategories = this.cleanCustomCategories(raw.customCategories);
      // newly added custom categories start enabled
      for (const c of s.customCategories) if (!before.has(c.id) && !s.categories.includes(c.id)) s.categories.push(c.id);
      const valid = new Set([...CATEGORY_IDS, ...s.customCategories.map((c) => c.id)]);
      s.categories = s.categories.filter((id) => valid.has(id));
      if (s.categories.length === 0) s.categories = [...CATEGORY_IDS];
    }
    if ("categories" in raw && Array.isArray(raw.categories)) {
      const valid = new Set([...CATEGORY_IDS, ...s.customCategories.map((c) => c.id)]);
      const next = [...new Set(raw.categories.filter((id): id is string => typeof id === "string" && valid.has(id)))];
      if (next.length > 0) s.categories = next;
    }
    this.touch();
    this.broadcast();
  }

  private cleanCustomCategories(list: unknown[]): CustomCategory[] {
    const out: CustomCategory[] = [];
    for (const item of list.slice(0, SETTING_LIMITS.customCategories)) {
      if (!item || typeof item !== "object") continue;
      const c = item as Partial<CustomCategory>;
      const name = censor(cleanText(c.name, SETTING_LIMITS.customCategoryNameLength));
      if (!name || !Array.isArray(c.words)) continue;
      const seen = new Set<string>();
      const words: string[] = [];
      for (const w of c.words) {
        const word = censor(cleanText(w, SETTING_LIMITS.customWordLength));
        if (!word || seen.has(word.toLowerCase())) continue;
        seen.add(word.toLowerCase());
        words.push(word);
        if (words.length >= SETTING_LIMITS.customWordsPerCategory) break;
      }
      if (words.length === 0) continue;
      const id = typeof c.id === "string" && /^c_[A-Za-z0-9_-]{1,16}$/.test(c.id) ? c.id : `c_${makeId(5)}`;
      if (out.some((o) => o.id === id)) continue;
      out.push({ id, name, words, count: words.length });
    }
    return out;
  }

  // ───────────────────────────── round flow ─────────────────────────────

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.timerGen++;
  }

  private schedule(ms: number, fn: () => void) {
    this.clearTimer();
    const gen = this.timerGen;
    this.timer = setTimeout(() => {
      if (gen !== this.timerGen) return;
      this.timer = null;
      try {
        fn();
      } catch (err) {
        console.error(`[room ${this.code}] timer error`, err);
      }
    }, Math.max(0, ms));
  }

  startGame(byId: string) {
    if (this.isPublic || byId !== this.hostId || this.phase !== "lobby") return;
    if (this.connectedPlayers().length < MIN_PLAYERS) {
      this.notify(byId, "error", `You need at least ${MIN_PLAYERS} players to start.`);
      return;
    }
    this.newGame();
  }

  private newGame() {
    for (const p of this.players.values()) {
      p.score = 0;
      p.wins = 0;
    }
    this.gamesPlayed++;
    this.startRound(1);
  }

  next(byId: string) {
    if (this.isPublic || byId !== this.hostId || this.phase !== "results" || !this.game?.result) return;
    if (this.connectedPlayers().length < MIN_PLAYERS) {
      this.notify(byId, "error", `You need at least ${MIN_PLAYERS} connected players.`);
      return;
    }
    this.continueAfterResults();
  }

  private continueAfterResults() {
    if (this.game?.result?.isFinalRound) this.newGame();
    else this.startRound((this.game?.round ?? 0) + 1);
  }

  /**
   * Public rooms run themselves: a countdown starts once enough players are in
   * the lobby (short once it's full), and results move on after a pause.
   * Called on every broadcast, so it follows any change in players or phase.
   */
  private refreshAuto() {
    if (!this.isPublic) return;
    const now = Date.now();
    const n = this.connectedPlayers().length;
    let wait: number | null = null;
    if (this.phase === "lobby" && n >= MIN_PLAYERS)
      wait = n >= this.maxPlayers ? FULL_COUNTDOWN_MS : LOBBY_COUNTDOWN_MS;
    else if (this.phase === "results") wait = RESULTS_PAUSE_MS;

    if (wait === null) return this.cancelAuto();
    if (this.autoPhase === this.phase && this.autoStartAt !== null && this.autoStartAt - now <= wait) return;
    this.cancelAuto();
    this.autoPhase = this.phase;
    this.autoStartAt = now + wait;
    this.autoTimer = setTimeout(() => this.autoFire(), wait);
  }

  private cancelAuto() {
    if (this.autoTimer) clearTimeout(this.autoTimer);
    this.autoTimer = null;
    this.autoStartAt = null;
    this.autoPhase = null;
  }

  private autoFire() {
    const phase = this.autoPhase;
    this.autoTimer = null;
    this.autoStartAt = null;
    this.autoPhase = null;
    if (phase !== this.phase) return this.broadcast();
    try {
      if (this.connectedPlayers().length < MIN_PLAYERS) {
        if (this.phase === "results") this.toLobby("Waiting for more players to join…");
        else this.broadcast();
      } else if (this.phase === "lobby") this.newGame();
      else if (this.phase === "results") this.continueAfterResults();
    } catch (err) {
      console.error(`[room ${this.code}] auto start error`, err);
    }
  }

  backToLobby(byId: string) {
    if (this.isPublic || byId !== this.hostId || this.phase === "lobby") return;
    this.toLobby("The host returned everyone to the lobby.");
  }

  private toLobby(message: string) {
    this.clearTimer();
    this.phase = "lobby";
    this.game = null;
    for (const p of this.players.values()) p.inRound = false;
    this.system(message);
    this.io.to(this.code).emit("strokes:sync", []);
    this.sendPrivateToAll();
    this.broadcast();
  }

  skip(byId: string) {
    if (this.isPublic || byId !== this.hostId) return;
    if (this.phase === "discussion") this.startVoting(false);
    else if (this.phase === "roleReveal") this.startDrawing();
  }

  private pickWord(): { categoryName: string; word: string } | null {
    const s = this.settings;
    type Entry = { key: string; categoryName: string; word: string };
    const all: Entry[] = [];
    const filtered: Entry[] = [];
    for (const id of s.categories) {
      const builtIn = CATEGORIES.find((c) => c.id === id);
      if (builtIn) {
        for (const w of builtIn.words) {
          const e = { key: `${id}|${w.word}`, categoryName: builtIn.name, word: w.word };
          all.push(e);
          if (s.difficulty === "mixed" || w.difficulty === s.difficulty) filtered.push(e);
        }
        continue;
      }
      const custom = s.customCategories.find((c) => c.id === id);
      if (custom) {
        for (const word of custom.words) {
          const e = { key: `${id}|${word}`, categoryName: custom.name, word };
          all.push(e);
          filtered.push(e);
        }
      }
    }
    const pool = filtered.length ? filtered : all;
    if (pool.length === 0) return null;
    let fresh = pool.filter((e) => !this.usedWords.has(e.key));
    if (fresh.length === 0) {
      for (const e of pool) this.usedWords.delete(e.key);
      fresh = pool;
    }
    // Pick a category first so big categories don't dominate, then a word.
    const byCategory = new Map<string, Entry[]>();
    for (const e of fresh) {
      const cat = e.key.split("|")[0];
      byCategory.set(cat, [...(byCategory.get(cat) ?? []), e]);
    }
    const chosen = pick(pick([...byCategory.values()]));
    this.usedWords.add(chosen.key);
    return { categoryName: chosen.categoryName, word: chosen.word };
  }

  private startRound(round: number) {
    const participants = shuffle(this.connectedPlayers().map((p) => p.id));
    const picked = this.pickWord();
    if (!picked) {
      this.notify(this.hostId, "error", "No words available. Enable at least one category.");
      return;
    }
    for (const p of this.players.values()) p.inRound = participants.includes(p.id);

    const fakeCount =
      this.settings.fakeCount === 2 && participants.length >= TWO_FAKES_MIN_PLAYERS ? 2 : 1;
    // Avoid making the same person the fake twice in a row when possible.
    const preferred = shuffle(participants.filter((id) => !this.lastFakeIds.includes(id)));
    const others = shuffle(participants.filter((id) => this.lastFakeIds.includes(id)));
    const fakeIds = [...preferred, ...others].slice(0, fakeCount);
    this.lastFakeIds = fakeIds;

    // Random drawing order, but a fake never has to draw first.
    const order = shuffle(participants);
    if (fakeIds.includes(order[0])) {
      const swapWith = order.findIndex((id) => !fakeIds.includes(id));
      [order[0], order[swapWith]] = [order[swapWith], order[0]];
    }

    const turnsPerPlayer = this.settings.turnsPerPlayer;
    this.game = {
      round,
      categoryName: picked.categoryName,
      word: picked.word,
      fakeIds,
      participants,
      order,
      turnsPerPlayer,
      totalTurns: order.length * turnsPerPlayer,
      completedTurns: [],
      turn: null,
      strokeTaken: false,
      activeStroke: null,
      strokes: [],
      phaseEndsAt: Date.now() + ROLE_REVEAL_MS,
      votes: new Map(),
      candidates: [],
      isRunoff: false,
      firstVotes: null,
      runoffVotes: null,
      voteReveal: null,
      guesserId: null,
      result: null,
    };
    this.phase = "roleReveal";
    this.system(`Round ${round} of ${this.settings.rounds}: the category is ${picked.categoryName}`);
    this.io.to(this.code).emit("strokes:sync", []);
    this.sendPrivateToAll();
    this.broadcast();
    this.schedule(ROLE_REVEAL_MS, () => this.startDrawing());
  }

  private startDrawing() {
    if (!this.game || this.phase !== "roleReveal") return;
    this.phase = "drawing";
    this.game.phaseEndsAt = null;
    this.beginTurn(0);
  }

  private beginTurn(index: number) {
    const g = this.game!;
    if (index >= g.totalTurns) {
      this.endDrawing();
      return;
    }
    const drawerId = g.order[index % g.order.length];
    const drawer = this.players.get(drawerId);
    if (!drawer) {
      g.completedTurns.push(null);
      this.beginTurn(index + 1);
      return;
    }
    const now = Date.now();
    // Someone who is offline gets a short window to come back instead of the full timer.
    const seconds = drawer.connected ? this.settings.drawTime : Math.min(this.settings.drawTime, 4);
    g.turn = { index, drawerId, startsAt: now + TURN_GAP_MS, endsAt: now + TURN_GAP_MS + seconds * 1000 };
    g.strokeTaken = false;
    g.activeStroke = null;
    this.broadcast();
    this.schedule(g.turn.endsAt - now + NETWORK_GRACE_MS, () => this.finishTurn());
  }

  private finishTurn() {
    const g = this.game;
    if (!g || this.phase !== "drawing" || !g.turn) return;
    this.clearTimer();
    const stroke = g.activeStroke;
    if (stroke) {
      stroke.done = true;
      g.activeStroke = null;
      this.io.to(this.code).emit("stroke:end", { id: stroke.id });
    }
    g.completedTurns.push(g.strokeTaken ? g.turn.drawerId : null);
    const nextIndex = g.turn.index + 1;
    g.turn = null;
    this.beginTurn(nextIndex);
  }

  private endDrawing() {
    const g = this.game!;
    g.turn = null;
    this.phase = "discussion";
    g.phaseEndsAt = Date.now() + this.settings.discussionTime * 1000;
    this.system("Drawing's done! Who's the fake?");
    this.broadcast();
    this.schedule(this.settings.discussionTime * 1000, () => this.startVoting(false));
  }

  // ───────────────────────────── drawing input ─────────────────────────────

  private canDraw(playerId: string) {
    const g = this.game;
    if (!g || this.phase !== "drawing" || !g.turn || g.turn.drawerId !== playerId) return false;
    const now = Date.now();
    return now >= g.turn.startsAt - NETWORK_GRACE_MS && now <= g.turn.endsAt + NETWORK_GRACE_MS;
  }

  drawStart(playerId: string, socket: Sock, p: { x: unknown; y: unknown }) {
    const g = this.game;
    if (!g || !this.canDraw(playerId) || g.strokeTaken || g.activeStroke) return;
    const x = toUnit(p?.x);
    const y = toUnit(p?.y);
    if (x === null || y === null) return;
    const player = this.players.get(playerId)!;
    const stroke: Stroke = { id: makeId(5), playerId, color: player.color, points: [x, y], done: false };
    g.strokeTaken = true;
    g.activeStroke = stroke;
    g.strokes.push(stroke);
    socket.to(this.code).emit("stroke:begin", { id: stroke.id, playerId, color: stroke.color, x, y });
  }

  drawPoints(playerId: string, socket: Sock, pts: unknown) {
    const g = this.game;
    const stroke = g?.activeStroke;
    if (!g || !stroke || stroke.playerId !== playerId || !this.canDraw(playerId)) return;
    if (!Array.isArray(pts) || pts.length === 0 || pts.length > 512 || pts.length % 2 !== 0) return;
    const room = MAX_STROKE_POINTS * 2 - stroke.points.length;
    if (room <= 0) return;
    const clean: number[] = [];
    for (let i = 0; i < pts.length && clean.length < room; i++) {
      const v = toUnit(pts[i]);
      if (v === null) return; // reject the whole batch if anything is malformed
      clean.push(v);
    }
    stroke.points.push(...clean);
    socket.to(this.code).emit("stroke:points", { id: stroke.id, pts: clean });
  }

  drawEnd(playerId: string) {
    const g = this.game;
    if (!g || this.phase !== "drawing" || g.activeStroke?.playerId !== playerId) return;
    this.finishTurn();
  }

  private strokesForSync(): Stroke[] {
    return this.game ? this.game.strokes : [];
  }

  // ───────────────────────────── voting ─────────────────────────────

  private voters(): string[] {
    const g = this.game!;
    return g.participants.filter((id) => this.players.has(id));
  }

  private startVoting(isRunoff: boolean, candidates?: string[]) {
    const g = this.game;
    if (!g) return;
    if (!isRunoff && this.phase !== "discussion") return;
    this.phase = "voting";
    g.isRunoff = isRunoff;
    g.votes = new Map();
    g.candidates = candidates ?? this.voters();
    g.voteReveal = null;
    g.phaseEndsAt = Date.now() + this.settings.voteTime * 1000;
    if (isRunoff) this.system("It's a tie! Runoff vote between the tied players.");
    this.broadcast();
    this.schedule(this.settings.voteTime * 1000, () => this.tally());
  }

  vote(playerId: string, targetId: unknown) {
    const g = this.game;
    if (!g || this.phase !== "voting") return;
    if (!g.participants.includes(playerId) || typeof targetId !== "string") return;
    if (targetId === playerId || !g.candidates.includes(targetId)) return;
    g.votes.set(playerId, targetId); // a Map, so re-voting replaces, never duplicates
    this.broadcast();
    this.checkVotingComplete();
  }

  private checkVotingComplete() {
    const g = this.game;
    if (!g || this.phase !== "voting") return;
    const pending = this.voters().filter((id) => {
      const p = this.players.get(id);
      if (!p?.connected || g.votes.has(id)) return false;
      // someone with nobody to vote for (only possible in a runoff) is not waited on
      return g.candidates.some((c) => c !== id);
    });
    if (pending.length === 0) this.schedule(700, () => this.tally());
  }

  private tally() {
    const g = this.game;
    if (!g || this.phase !== "voting") return;
    const votes: VoteEntry[] = [...g.votes].map(([voterId, targetId]) => ({ voterId, targetId }));
    const tally: Record<string, number> = {};
    for (const id of g.candidates) tally[id] = 0;
    for (const v of votes) tally[v.targetId] = (tally[v.targetId] ?? 0) + 1;
    const max = Math.max(0, ...Object.values(tally));
    const top = max > 0 ? Object.keys(tally).filter((id) => tally[id] === max) : [];
    const accusedId = top.length === 1 ? top[0] : null;
    if (g.isRunoff) g.runoffVotes = votes;
    else g.firstVotes = votes;
    g.voteReveal = { votes, tally, accusedId, tiedIds: top.length > 1 ? top : [], isRunoff: g.isRunoff };
    this.phase = "voteReveal";
    g.phaseEndsAt = Date.now() + VOTE_REVEAL_MS;
    this.broadcast();

    this.schedule(VOTE_REVEAL_MS, () => {
      if (accusedId === null) {
        if (top.length > 1 && !g.isRunoff) this.startVoting(true, top);
        else this.finishRound("fakes", "tie", null, null);
      } else if (g.fakeIds.includes(accusedId)) {
        this.startGuess(accusedId);
      } else {
        this.finishRound("fakes", "innocentVoted", accusedId, null);
      }
    });
  }

  // ───────────────────────────── guess & results ─────────────────────────────

  private startGuess(fakeId: string) {
    const g = this.game!;
    this.phase = "guess";
    g.guesserId = fakeId;
    g.phaseEndsAt = Date.now() + GUESS_TIME_SEC * 1000;
    this.broadcast();
    this.schedule(GUESS_TIME_SEC * 1000, () => this.resolveGuess(null));
  }

  guess(playerId: string, text: unknown) {
    const g = this.game;
    if (!g || this.phase !== "guess" || g.guesserId !== playerId) return;
    const guess = cleanText(text, 48);
    if (!guess) return;
    this.resolveGuess(guess);
  }

  private resolveGuess(guess: string | null) {
    const g = this.game;
    if (!g || this.phase !== "guess") return;
    const correct = guess !== null && guessMatches(guess, g.word);
    this.finishRound(correct ? "fakes" : "artists", correct ? "guessedWord" : "wrongGuess", g.guesserId, guess);
  }

  private finishRound(winner: "fakes" | "artists", reason: WinReason, accusedId: string | null, guess: string | null) {
    const g = this.game!;
    this.clearTimer();
    const finalVotes = g.runoffVotes ?? g.firstVotes ?? [];
    const pointsDelta: Record<string, number> = {};
    for (const id of g.participants) {
      if (!this.players.has(id)) continue;
      const isFake = g.fakeIds.includes(id);
      let pts = 0;
      if (winner === "fakes" && isFake) pts = 2 + (reason === "guessedWord" && id === g.guesserId ? 1 : 0);
      if (winner === "artists" && !isFake) {
        const votedFake = finalVotes.some((v) => v.voterId === id && g.fakeIds.includes(v.targetId));
        pts = 1 + (votedFake ? 1 : 0);
      }
      pointsDelta[id] = pts;
      const p = this.players.get(id)!;
      p.score += pts;
      if ((winner === "fakes") === isFake) p.wins += 1;
    }
    g.result = {
      winner,
      reason,
      fakeIds: g.fakeIds,
      category: g.categoryName,
      word: g.word,
      accusedId,
      guess,
      votes: g.firstVotes ?? [],
      runoffVotes: g.runoffVotes,
      pointsDelta,
      isFinalRound: g.round >= this.settings.rounds,
    };
    g.phaseEndsAt = null;
    g.turn = null;
    this.phase = "results";
    // Broadcast first: the chat line below names the word, so it must never
    // arrive before the results state does.
    this.broadcast();
    this.system(
      winner === "fakes"
        ? `The faker${g.fakeIds.length > 1 ? "s" : ""} won! The word was "${g.word}".`
        : `The artists won! The word was "${g.word}".`,
    );
  }

  // ───────────────────────────── chat ─────────────────────────────

  chatSend(playerId: string, raw: unknown) {
    const player = this.players.get(playerId);
    if (!player) return;
    if (!player.chatLimiter.take()) {
      this.notify(playerId, "error", "Slow down a little!");
      return;
    }
    const text = cleanChat(raw);
    if (!text) return;
    const g = this.game;
    // Real artists may not type the secret word. Fakes are never filtered, so
    // a rejected message can't be used to test a guess.
    if (
      g &&
      ACTIVE_PHASES.includes(this.phase) &&
      g.participants.includes(playerId) &&
      !g.fakeIds.includes(playerId) &&
      containsWord(text, g.word)
    ) {
      this.notify(playerId, "error", "Shh! You can't type the secret word.");
      return;
    }
    this.pushChat({ id: makeId(5), playerId, name: player.name, color: player.color, text, at: Date.now() });
  }

  private system(text: string) {
    this.pushChat({ id: makeId(5), playerId: null, name: "", color: "", text, at: Date.now() });
  }

  private pushChat(msg: ChatMessage) {
    this.chat.push(msg);
    if (this.chat.length > 80) this.chat.splice(0, this.chat.length - 80);
    this.io.to(this.code).emit("chat:message", msg);
  }

  notify(playerId: string, kind: "info" | "error", text: string) {
    const p = this.players.get(playerId);
    if (p?.socketId) this.io.to(p.socketId).emit("notice", { kind, text });
  }

  // ───────────────────────────── state ─────────────────────────────

  private touch() {
    this.lastActivity = Date.now();
  }

  privateInfo(player: Player): PrivateInfo {
    const g = this.game;
    if (!g || this.phase === "lobby") return { role: null, category: null, word: null };
    if (!g.participants.includes(player.id)) {
      return { role: "spectator", category: g.categoryName, word: this.phase === "results" ? g.word : null };
    }
    if (g.fakeIds.includes(player.id)) {
      // The word reaches a fake only once the round is over.
      return { role: "fake", category: g.categoryName, word: this.phase === "results" ? g.word : null };
    }
    return { role: "artist", category: g.categoryName, word: g.word };
  }

  private sendPrivateToAll() {
    for (const p of this.players.values()) {
      if (p.socketId) this.io.to(p.socketId).emit("you", this.privateInfo(p));
    }
  }

  /** `withCustomWords` is only true for the host: custom word lists would let a faker narrow down the word. */
  publicState(withCustomWords = false): PublicState {
    const g = this.game;
    const players = [...this.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        connected: p.connected,
        score: p.score,
        wins: p.wins,
        inRound: p.inRound,
      }));
    return {
      code: this.code,
      // Public rooms have no host as far as players are concerned.
      hostId: this.isPublic ? "" : this.hostId,
      isPublic: this.isPublic,
      maxPlayers: this.maxPlayers,
      autoStartAt: this.autoStartAt,
      kickVotes: Object.fromEntries([...this.kickVotes].filter(([, v]) => v.size > 0).map(([id, v]) => [id, v.size])),
      phase: this.phase,
      players,
      settings: withCustomWords
        ? this.settings
        : { ...this.settings, customCategories: this.settings.customCategories.map((c) => ({ ...c, words: [] })) },
      categories: CATEGORY_META,
      gamesPlayed: this.gamesPlayed,
      game: g
        ? {
            round: g.round,
            totalRounds: this.settings.rounds,
            category: g.categoryName,
            order: g.order,
            turnsPerPlayer: g.turnsPerPlayer,
            totalTurns: g.totalTurns,
            completedTurns: g.completedTurns,
            turn: g.turn,
            phaseEndsAt: g.phaseEndsAt,
            votedIds: this.phase === "voting" ? [...g.votes.keys()] : [],
            candidates: g.candidates,
            isRunoff: g.isRunoff,
            voteReveal: this.phase === "voteReveal" || this.phase === "guess" || this.phase === "results" ? g.voteReveal : null,
            guesserId: g.guesserId,
            // `result` carries the word and the fakes, so it only exists once the round is over.
            result: this.phase === "results" ? g.result : null,
          }
        : null,
    };
  }

  broadcast() {
    this.touch();
    this.refreshAuto();
    const hostSocket = this.players.get(this.hostId)?.socketId;
    if (hostSocket) {
      this.io.to(this.code).except(hostSocket).emit("state", this.publicState(false));
      // The host only needs the lists while editing settings, never mid-round.
      this.io.to(hostSocket).emit("state", this.publicState(this.phase === "lobby" || this.phase === "results"));
    } else {
      this.io.to(this.code).emit("state", this.publicState(false));
    }
    if (this.phase === "results") this.sendPrivateToAll();
  }

  dispose() {
    this.clearTimer();
    this.cancelAuto();
    if (this.hostTimer) clearTimeout(this.hostTimer);
    for (const p of this.players.values()) if (p.removeTimer) clearTimeout(p.removeTimer);
  }
}

function toUnit(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  return Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;
}
