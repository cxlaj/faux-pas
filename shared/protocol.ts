// Types and constants shared by the server and the browser client.
// Nothing secret lives here: the secret word only ever travels in a
// per-player `you` event, and only to players who are allowed to see it.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;
export const MAX_NAME_LENGTH = 16;
export const MAX_CHAT_LENGTH = 200;
export const MAX_STROKE_POINTS = 3000;
export const GUESS_TIME_SEC = 30;
export const ROLE_REVEAL_MS = 6000;
export const VOTE_REVEAL_MS = 6500;
export const TURN_GAP_MS = 1400;
export const TWO_FAKES_MIN_PLAYERS = 7;
/** Public (matchmade) rooms are smaller so games keep moving. */
export const PUBLIC_MAX_PLAYERS = 8;
/** Public lobby countdown once enough players are in. */
export const PUBLIC_LOBBY_COUNTDOWN_MS = 25_000;
/** Public lobby countdown once the room is full. */
export const PUBLIC_FULL_COUNTDOWN_MS = 5_000;
/** Pause on the results screen before a public room moves on by itself. */
export const PUBLIC_RESULTS_MS = 15_000;

/** Votes needed to remove a player from a public room: a majority of the other connected players, and at least 2. */
export function kickVotesNeeded(othersConnected: number) {
  return Math.max(2, Math.floor(othersConnected / 2) + 1);
}

/** 12 marker colours that stay distinct from each other on a white canvas. */
export const PLAYER_COLORS = [
  "#ef4444", // red
  "#f97316", // orange
  "#eab308", // mustard
  "#22c55e", // green
  "#14b8a6", // teal
  "#0ea5e9", // sky
  "#3b5bdb", // royal blue
  "#8b5cf6", // violet
  "#d946ef", // magenta
  "#ec4899", // pink
  "#92400e", // brown
  "#334155", // slate
] as const;

export const AVATAR_EYES = 6;
export const AVATAR_MOUTHS = 6;
export const AVATAR_HATS = 8;

export interface Avatar {
  eyes: number;
  mouth: number;
  hat: number;
}

export type Difficulty = "easy" | "medium" | "hard" | "mixed";

export interface CustomCategory {
  id: string;
  name: string;
  /** Only the host receives the actual words; everyone else gets []. */
  words: string[];
  count: number;
}

export interface Settings {
  drawTime: number; // seconds per stroke, 5..60
  turnsPerPlayer: number; // 1..4
  rounds: number; // 1..10
  discussionTime: number; // seconds, 10..300
  voteTime: number; // seconds, 10..120
  difficulty: Difficulty;
  categories: string[]; // enabled built-in category ids
  customCategories: CustomCategory[];
  fakeCount: 1 | 2;
}

export const SETTING_LIMITS = {
  drawTime: { min: 5, max: 60 },
  turnsPerPlayer: { min: 1, max: 4 },
  rounds: { min: 1, max: 10 },
  discussionTime: { min: 10, max: 300 },
  voteTime: { min: 10, max: 120 },
  customCategories: 12,
  customWordsPerCategory: 200,
  customWordLength: 32,
  customCategoryNameLength: 24,
} as const;

export interface CategoryMeta {
  id: string;
  name: string;
  emoji: string;
  count: number;
}

export type Phase =
  | "lobby"
  | "roleReveal"
  | "drawing"
  | "discussion"
  | "voting"
  | "voteReveal"
  | "guess"
  | "results";

export interface PublicPlayer {
  id: string;
  name: string;
  avatar: Avatar;
  color: string;
  connected: boolean;
  score: number;
  wins: number;
  /** false for people who joined mid-round and are watching until the next one */
  inRound: boolean;
}

export interface Turn {
  index: number; // 0-based across the whole round
  drawerId: string;
  startsAt: number; // server epoch ms; drawing is accepted from here
  endsAt: number;
}

export interface VoteEntry {
  voterId: string;
  targetId: string;
}

export interface VoteReveal {
  votes: VoteEntry[];
  tally: Record<string, number>;
  /** player with the most votes, or null on a tie / no votes */
  accusedId: string | null;
  tiedIds: string[];
  isRunoff: boolean;
}

export type WinReason =
  | "innocentVoted" // the group voted out a real artist
  | "tie" // runoff tied again, or nobody voted
  | "guessedWord" // fake was caught but named the word
  | "wrongGuess"; // fake was caught and missed

export interface RoundResult {
  winner: "fakes" | "artists";
  reason: WinReason;
  fakeIds: string[];
  category: string;
  word: string;
  accusedId: string | null;
  guess: string | null;
  votes: VoteEntry[];
  runoffVotes: VoteEntry[] | null;
  pointsDelta: Record<string, number>;
  isFinalRound: boolean;
}

export interface PublicGame {
  round: number;
  totalRounds: number;
  category: string;
  order: string[];
  turnsPerPlayer: number;
  totalTurns: number;
  /** player id for each turn slot that has finished (null = skipped) */
  completedTurns: (string | null)[];
  turn: Turn | null;
  phaseEndsAt: number | null;
  votedIds: string[];
  candidates: string[];
  isRunoff: boolean;
  voteReveal: VoteReveal | null;
  guesserId: string | null;
  result: RoundResult | null;
}

export interface PublicState {
  code: string;
  hostId: string;
  phase: Phase;
  players: PublicPlayer[];
  settings: Settings;
  categories: CategoryMeta[];
  game: PublicGame | null;
  gamesPlayed: number;
  /** Matchmade room: no host controls, starts and continues by itself. */
  isPublic: boolean;
  maxPlayers: number;
  /** Public rooms only: when the lobby countdown or results pause ends. */
  autoStartAt: number | null;
  /** Public rooms only: target player id -> number of votes to remove them. */
  kickVotes: Record<string, number>;
}

/** Private, per-player info. The secret word is only ever present for real artists. */
export interface PrivateInfo {
  role: "artist" | "fake" | "spectator" | null;
  category: string | null;
  word: string | null;
}

export interface Stroke {
  id: string;
  playerId: string;
  color: string;
  /** flat list x0,y0,x1,y1,... normalised to 0..1 */
  points: number[];
  done: boolean;
}

export interface ChatMessage {
  id: string;
  playerId: string | null; // null = system message
  name: string;
  color: string;
  text: string;
  at: number;
}

export type Ack<T = {}> = ({ ok: true } & T) | { ok: false; error: string };

export interface JoinPayload {
  code: string;
  name: string;
  avatar: Avatar;
  color?: string;
  token?: string;
}

export interface JoinResult {
  code: string;
  playerId: string;
  token: string;
}

export interface ClientToServer {
  "time:sync": (clientTime: number, ack: (serverTime: number) => void) => void;
  "room:create": (p: Omit<JoinPayload, "code" | "token">, ack: (r: Ack<JoinResult>) => void) => void;
  "room:join": (p: JoinPayload, ack: (r: Ack<JoinResult>) => void) => void;
  /** Join a public room with free space, or open a new one. */
  "room:quickplay": (p: Omit<JoinPayload, "code" | "token">, ack: (r: Ack<JoinResult>) => void) => void;
  "room:leave": () => void;
  "player:update": (p: { name?: string; avatar?: Avatar; color?: string }) => void;
  "host:settings": (p: Partial<Settings>) => void;
  "host:kick": (playerId: string) => void;
  /** Public rooms: vote to remove another player. Votes can't be taken back. */
  "kick:vote": (playerId: string) => void;
  "host:start": () => void;
  "host:next": () => void;
  "host:lobby": () => void;
  "host:skip": () => void;
  "draw:start": (p: { x: number; y: number }) => void;
  "draw:points": (pts: number[]) => void;
  "draw:end": () => void;
  "vote:cast": (targetId: string) => void;
  "guess:submit": (guess: string) => void;
  "chat:send": (text: string) => void;
}

export interface ServerToClient {
  state: (s: PublicState) => void;
  you: (p: PrivateInfo) => void;
  "strokes:sync": (strokes: Stroke[]) => void;
  "stroke:begin": (s: { id: string; playerId: string; color: string; x: number; y: number }) => void;
  "stroke:points": (p: { id: string; pts: number[] }) => void;
  "stroke:end": (p: { id: string }) => void;
  "chat:history": (msgs: ChatMessage[]) => void;
  "chat:message": (msg: ChatMessage) => void;
  notice: (p: { kind: "info" | "error"; text: string }) => void;
  kicked: (reason: string) => void;
}
