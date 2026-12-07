import { randomBytes, randomInt } from "node:crypto";
import {
  AVATAR_EYES,
  AVATAR_HATS,
  AVATAR_MOUTHS,
  MAX_CHAT_LENGTH,
  MAX_NAME_LENGTH,
  type Avatar,
} from "../../shared/protocol.js";

/** Room codes avoid look-alike characters (0/O, 1/I/L). */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function makeRoomCode(length = 5): string {
  let s = "";
  for (let i = 0; i < length; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export const makeId = (bytes = 6) => randomBytes(bytes).toString("base64url");
export const makeToken = () => randomBytes(24).toString("base64url");

export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pick = <T>(arr: T[]): T => arr[randomInt(arr.length)];

export const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : fallback;
  return Math.min(max, Math.max(min, n));
};

// Strip control / zero-width / bidi characters and collapse whitespace.
// eslint-disable-next-line no-control-regex
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g;

export function cleanText(input: unknown, maxLength: number): string {
  if (typeof input !== "string") return "";
  return input.replace(UNSAFE_CHARS, "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

// A short, deliberately conservative list. Matches whole words (with common
// letter swaps) so ordinary words like "class" or "Scunthorpe" stay intact.
const BLOCKED = [
  "fuck", "fucking", "fucker", "motherfucker", "shit", "bullshit", "bitch", "cunt", "dick",
  "cock", "pussy", "asshole", "bastard", "whore", "slut", "nigger", "nigga", "faggot", "fag",
  "retard", "kys", "rape", "rapist", "porn", "penis", "vagina", "twat", "wanker", "chink",
  "spic", "kike", "tranny",
];
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", $: "s", "!": "i" };
const blockedSet = new Set(BLOCKED);

function deLeet(word: string) {
  return word
    .toLowerCase()
    .split("")
    .map((c) => LEET[c] ?? c)
    .join("")
    .replace(/(.)\1{2,}/g, "$1$1"); // "fuuuuck" -> "fuuck"
}

// Roots that are offensive in any form ("shitty", "fucked", ...).
const BLOCKED_PREFIXES = ["fuck", "shit", "bitch", "cunt", "nigg", "fagg", "whore", "slut", "motherf"];

function isBlocked(word: string) {
  const w = deLeet(word).replace(/[^a-z]/g, "");
  if (!w) return false;
  // collapse doubled letters too ("fuuck" -> "fuck")
  const collapsed = w.replace(/(.)\1+/g, "$1");
  if (blockedSet.has(w) || blockedSet.has(collapsed)) return true;
  return BLOCKED_PREFIXES.some((p) => w.startsWith(p) || collapsed.startsWith(p));
}

/** Replace blocked words with asterisks. */
export function censor(text: string): string {
  return text.replace(/[\p{L}\p{N}@$!]+/gu, (word) => (isBlocked(word) ? "*".repeat(word.length) : word));
}

export function cleanName(input: unknown): string {
  const name = cleanText(input, MAX_NAME_LENGTH);
  if (!name) return "";
  return censor(name);
}

export function cleanChat(input: unknown): string {
  return censor(cleanText(input, MAX_CHAT_LENGTH));
}

export function cleanAvatar(input: unknown): Avatar {
  const a = (input && typeof input === "object" ? input : {}) as Partial<Avatar>;
  return {
    eyes: clampInt(a.eyes, 0, AVATAR_EYES - 1, 0),
    mouth: clampInt(a.mouth, 0, AVATAR_MOUTHS - 1, 0),
    hat: clampInt(a.hat, 0, AVATAR_HATS - 1, 0),
  };
}

/** Lower-case, strip accents and punctuation, drop leading articles. */
export function normalizeWord(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(the|a|an)\b/g, " ")
    .replace(/\s+/g, "")
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

/** Lenient match: ignores case, spaces, punctuation, plurals and one typo on longer words. */
export function guessMatches(guess: string, word: string): boolean {
  const g = normalizeWord(guess);
  const w = normalizeWord(word);
  if (!g || !w) return false;
  if (g === w) return true;
  const singular = (s: string) => s.replace(/(es|s)$/, "");
  if (singular(g) === singular(w)) return true;
  if (w.length >= 5 && levenshtein(g, w) <= 1) return true;
  if (w.length >= 9 && levenshtein(g, w) <= 2) return true;
  return false;
}

/** True when `text` contains `word` as a phrase (used to stop artists blurting the word in chat). */
export function containsWord(text: string, word: string): boolean {
  const t = ` ${text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  const w = word.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!w) return false;
  if (t.includes(` ${w} `) || t.includes(` ${w}s `)) return true;
  // also catch a multi-word answer typed without spaces ("hotdog")
  if (!w.includes(" ")) return false;
  return t.includes(` ${w.replace(/ /g, "")} `);
}

/** Token bucket: `capacity` actions, refilling at `perSecond`. */
export class RateLimiter {
  private tokens: number;
  private last = Date.now();
  constructor(
    private capacity: number,
    private perSecond: number,
  ) {
    this.tokens = capacity;
  }
  take(cost = 1): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}
