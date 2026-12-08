// End-to-end multiplayer test: starts the real server and plays several full
// rounds with simulated players, checking rules, anti-cheat and the word secrecy.
// Run with: npm test
import { TestClient, sleep } from "./testclient.js";
import type { PublicState } from "../shared/protocol.js";

const PORT = 3999;
process.env.PORT = String(PORT);
process.env.FAUXPAS_FAST_PUBLIC = "1";
await import("../server/src/index.js");
const URL = `http://localhost:${PORT}`;

let failures = 0;
let passes = 0;
function check(cond: unknown, msg: string) {
  if (cond) {
    passes++;
    console.log(`  ✓ ${msg}`);
  } else {
    failures++;
    console.log(`  ✗ FAIL: ${msg}`);
  }
}
const section = (s: string) => console.log(`\n▶ ${s}`);

/** True if any string anywhere inside `value` contains `word` as a whole word. */
function mentions(value: unknown, word: string): boolean {
  const re = new RegExp(`(^|[^a-z0-9])${word.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`);
  const walk = (v: unknown): boolean => {
    if (typeof v === "string") return re.test(v.toLowerCase());
    if (Array.isArray(v)) return v.some(walk);
    if (v && typeof v === "object") return Object.values(v).some(walk);
    return false;
  };
  return walk(value);
}

async function playDrawingPhase(all: TestClient[], opts: { skipPlayerId?: string } = {}) {
  const host = all[0];
  await host.waitFor((s) => s.phase === "drawing", 15000, "drawing");
  let lastIndex = -1;
  while (host.state!.phase === "drawing") {
    const s = await host.waitFor(
      (st) => st.phase !== "drawing" || (st.game!.turn !== null && st.game!.turn.index !== lastIndex),
      20000,
      "next turn",
    );
    if (s.phase !== "drawing") break;
    const turn = s.game!.turn!;
    lastIndex = turn.index;
    const drawer = all.find((c) => c.playerId === turn.drawerId)!;
    await drawer.waitFor((st) => st.game?.turn?.index === turn.index, 5000, "drawer sees turn");
    if (turn.drawerId === opts.skipPlayerId) continue; // let the timer run out
    await drawer.drawStroke();
  }
}

function fakeOf(all: TestClient[]) {
  return all.filter((c) => c.you?.role === "fake");
}

async function main() {
  // ───────────── lobby ─────────────
  section("Lobby: create, join, validation");
  const host = new TestClient(URL, "Hana");
  const created = await host.create();
  check(created.ok && /^[A-Z0-9]{5}$/.test(host.code), `room created with code ${host.code}`);
  const others = ["Ben", "Cleo", "Dev"].map((n) => new TestClient(URL, n));
  for (const c of others) check((await c.join(host.code.toLowerCase())).ok, `${c.name} joined (lower-case code works)`);
  const all = [host, ...others];
  await host.waitFor((s) => s.players.length === 4, 5000, "4 players");
  check(new Set(host.state!.players.map((p) => p.color)).size === 4, "every player has a unique colour");

  const dupe = new TestClient(URL, "hana");
  await dupe.join(host.code);
  await host.waitFor((s) => s.players.length === 5, 5000, "dupe joined");
  check(host.state!.players.some((p) => p.name === "hana 2"), "duplicate names get a suffix");
  dupe.sock.emit("room:leave");
  await host.waitFor((s) => s.players.length === 4, 5000, "dupe left");
  dupe.close();

  const bad = new TestClient(URL, "Zed");
  const badJoin = await bad.join("NOPE1");
  check(!badJoin.ok, "joining a missing room is refused");
  const noName = new TestClient(URL, "   ");
  check(!(await noName.join(host.code)).ok, "blank names are refused");
  bad.close();
  noName.close();

  section("Settings: host only, clamped");
  others[0].sock.emit("host:settings", { drawTime: 60 });
  host.sock.emit("host:settings", { drawTime: 999, voteTime: 1 });
  await host.waitFor((s) => s.settings.drawTime === 60, 3000, "clamped drawTime");
  check(host.state!.settings.voteTime === 10, "settings are clamped to their limits");
  host.sock.emit("host:settings", {
    drawTime: 5,
    turnsPerPlayer: 1,
    rounds: 4,
    discussionTime: 10,
    voteTime: 10,
    customCategories: [{ id: "x", name: "Inside jokes", words: ["Grandma's wig", "the blue van", "grandma's wig", ""], count: 4 }],
  });
  await host.waitFor((s) => s.settings.drawTime === 5 && s.settings.rounds === 4, 3000, "settings applied");
  const custom = host.state!.settings.customCategories;
  check(custom.length === 1 && custom[0].words.length === 2, "custom words are de-duplicated and cleaned");
  check(host.state!.settings.categories.includes(custom[0].id), "a new custom category starts enabled");
  await others[0].waitFor((s) => s.settings.customCategories.length === 1, 3000, "custom category visible");
  const theirs = others[0].state!.settings.customCategories[0];
  check(theirs.words.length === 0 && theirs.count === 2, "only the host receives custom word lists (others just see the count)");
  others[1].sock.emit("host:start");
  await sleep(300);
  check(host.state!.phase === "lobby", "non-hosts cannot start the game");

  // ───────────── round 1: fake caught, guesses wrong ─────────────
  section("Round 1: fake is caught and guesses wrong");
  host.sock.emit("host:start");
  await Promise.all(all.map((c) => c.waitFor((s) => s.phase === "roleReveal", 5000, "roleReveal")));
  await sleep(200);
  let fakes = fakeOf(all);
  let artists = all.filter((c) => c.you?.role === "artist");
  check(fakes.length === 1 && artists.length === 3, "exactly one fake and three artists");
  const word1 = artists[0].you!.word!;
  check(artists.every((a) => a.you!.word === word1 && a.you!.category), `artists all got the word ("${word1}")`);
  check(fakes[0].you!.word === null && !!fakes[0].you!.category, "the fake got the category but no word");
  check(!fakes.map((f) => f.playerId).includes(host.state!.game!.order[0]), "the fake never draws first");

  await host.waitFor((s) => s.phase === "drawing", 10000, "drawing");
  // Anti-cheat: someone who isn't the drawer tries to draw.
  const firstTurn = host.state!.game!.turn!;
  const intruder = all.find((c) => c.playerId !== firstTurn.drawerId)!;
  const before = all.map((c) => c.strokeBegins);
  await sleep(firstTurn.startsAt - Date.now() + 50);
  intruder.sock.emit("draw:start", { x: 0.5, y: 0.5 });
  intruder.sock.emit("draw:points", [0.6, 0.6]);
  await sleep(250);
  check(all.every((c, i) => c.strokeBegins === before[i]), "a player can't draw outside their turn");

  // The drawer draws once, then tries to sneak in a second stroke.
  const drawer = all.find((c) => c.playerId === firstTurn.drawerId)!;
  await drawer.drawStroke(30);
  await sleep(100);
  drawer.sock.emit("draw:start", { x: 0.1, y: 0.1 });
  await sleep(250);
  const watcher = all.find((c) => c !== drawer)!;
  check(watcher.strokeBegins === before[all.indexOf(watcher)] + 1, "one stroke per turn: a second stroke is rejected");
  const pointsSeen = watcher.log
    .filter((e) => e.event === "stroke:points")
    .reduce((n, e) => n + ((e.args[0] as { pts: number[] }).pts.length), 0);
  check(pointsSeen >= 58, `stroke points stream live to other players (${pointsSeen / 2} points)`);

  // Malformed input must be ignored without crashing anything.
  drawer.sock.emit("draw:points", ["x", null] as never);
  drawer.sock.emit("vote:cast", { evil: true } as never);
  drawer.sock.emit("host:settings", "garbage" as never);

  // Reconnect mid-round (like a refresh).
  const refresher = others.find((c) => !fakes.includes(c))!;
  const oldId = refresher.playerId;
  const rec = await refresher.reconnect();
  check(rec.ok && refresher.playerId === oldId, "a refreshed player gets their seat back");
  await sleep(200);
  const sync = [...refresher.log].reverse().find((e) => e.event === "strokes:sync");
  check(sync && (sync.args[0] as unknown[]).length >= 1, "the drawing so far is re-sent after reconnecting");
  check(refresher.you?.word === word1, "the reconnected artist gets their word again");

  // Chat filter: artists can't type the word; normal chat works.
  const chatter = artists.find((a) => a !== refresher) ?? artists[0];
  chatter.sock.emit("chat:send", `I think it's ${word1} lol`);
  await sleep(200);
  check(chatter.notices.some((n) => n.includes("secret word")), "artists can't type the secret word in chat");
  fakes[0].sock.emit("chat:send", "what a shitty drawing");
  await sleep(200);
  const msg = host.log.filter((e) => e.event === "chat:message").map((e) => (e.args[0] as { text: string }).text);
  check(msg.some((t) => t.includes("******")), "chat profanity is masked");

  await playDrawingPhase(all, { skipPlayerId: all.find((c) => c !== drawer && !fakes.includes(c))?.playerId });
  await host.waitFor((s) => s.phase === "discussion", 30000, "discussion");
  check(host.state!.game!.completedTurns.includes(null), "a turn that runs out of time is skipped");
  check(host.state!.game!.completedTurns.length === 4, "every player got their turn (1 each)");

  host.sock.emit("host:skip");
  await host.waitFor((s) => s.phase === "voting", 5000, "voting");
  const fake1 = fakes[0];
  for (const c of all) {
    if (c === fake1) c.sock.emit("vote:cast", artists[0].playerId);
    else {
      c.sock.emit("vote:cast", c.playerId); // voting for yourself is ignored
      c.sock.emit("vote:cast", fake1.playerId);
      c.sock.emit("vote:cast", fake1.playerId); // duplicates count once
    }
  }
  const reveal = await host.waitFor((s) => s.phase === "voteReveal", 8000, "voteReveal");
  check(reveal.game!.voteReveal!.tally[fake1.playerId] === 3, "votes are counted once per player");
  check(reveal.game!.voteReveal!.accusedId === fake1.playerId, "the most-voted player is accused");
  await host.waitFor((s) => s.phase === "guess", 10000, "guess");
  check(host.state!.game!.guesserId === fake1.playerId, "the caught fake gets a guess");
  others.find((c) => c !== fake1)!.sock.emit("guess:submit", word1); // not the fake: ignored
  await sleep(200);
  check(host.state!.phase === "guess", "only the fake can submit the guess");
  fake1.sock.emit("guess:submit", "definitely not it");
  const res1 = await host.waitFor((s) => s.phase === "results", 5000, "results");
  check(res1.game!.result!.winner === "artists" && res1.game!.result!.reason === "wrongGuess", "a wrong guess means the artists win");
  check(res1.game!.result!.word === word1, "the word is revealed in the results");
  const scores1 = Object.fromEntries(res1.players.map((p) => [p.id, p.score]));
  check(artists.every((a) => scores1[a.playerId] === 2) && scores1[fake1.playerId] === 0, "artists who voted for the fake get 2 points");

  const fakeLogBeforeResults = fake1.log.filter((e) => e.phase !== "results" && !(e.event === "state" && (e.args[0] as PublicState).phase === "results"));
  // The host typed any custom words themselves, so a host-faker seeing their own list is expected.
  const withoutOwnList = (args: unknown[]) =>
    fake1 === host
      ? args.map((a) => (a && typeof a === "object" && "settings" in a ? { ...(a as PublicState), settings: { ...(a as PublicState).settings, customCategories: [] } } : a))
      : args;
  const leaks = fakeLogBeforeResults.filter((e) => mentions(withoutOwnList(e.args), word1));
  check(leaks.length === 0, "THE FAKE NEVER RECEIVED THE SECRET WORD BEFORE THE REVEAL");
  for (const l of leaks.slice(0, 3)) {
    const json = JSON.stringify(l.args);
    const at = json.toLowerCase().indexOf(word1.toLowerCase());
    console.log(`    leak to ${fake1.name}${fake1 === host ? " (HOST)" : ""} via ${l.event} in phase ${l.phase}: …${json.slice(Math.max(0, at - 160), at + 60)}…`);
  }
  await sleep(200);
  check(fake1.you?.word === word1, "after the reveal the fake can see the word");

  // ───────────── round 2: fake caught, guesses right ─────────────
  section("Round 2: fake is caught and guesses right");
  others[0].sock.emit("host:next");
  await sleep(200);
  check(host.state!.phase === "results", "only the host can start the next round");
  host.sock.emit("host:next");
  await Promise.all(all.map((c) => c.waitFor((s) => s.phase === "roleReveal" && s.game!.round === 2, 5000, "round 2")));
  await sleep(200);
  fakes = fakeOf(all);
  artists = all.filter((c) => c.you?.role === "artist");
  const word2 = artists[0].you!.word!;
  check(word2 !== word1, `a new word is picked ("${word2}")`);
  check(fakes[0] !== fake1, "a different player is the fake this time");
  host.sock.emit("host:skip"); // skip the role reveal
  await playDrawingPhase(all);
  await host.waitFor((s) => s.phase === "discussion", 30000, "discussion");
  host.sock.emit("host:skip");
  await host.waitFor((s) => s.phase === "voting", 5000, "voting");
  for (const c of all) c.sock.emit("vote:cast", c === fakes[0] ? artists[0].playerId : fakes[0].playerId);
  await host.waitFor((s) => s.phase === "guess", 15000, "guess");
  fakes[0].sock.emit("guess:submit", `  ${word2.toUpperCase()}!! `);
  const res2 = await host.waitFor((s) => s.phase === "results", 5000, "results");
  check(res2.game!.result!.winner === "fakes" && res2.game!.result!.reason === "guessedWord", "a correct (sloppily typed) guess wins it for the fake");
  check(res2.game!.result!.pointsDelta[fakes[0].playerId] === 3, "a fake who steals the win gets 3 points");

  // ───────────── round 3: innocent voted out ─────────────
  section("Round 3: an innocent artist is voted out");
  host.sock.emit("host:next");
  await host.waitFor((s) => s.phase === "roleReveal" && s.game!.round === 3, 5000, "round 3");
  await sleep(200);
  fakes = fakeOf(all);
  artists = all.filter((c) => c.you?.role === "artist");
  await playDrawingPhase(all);
  await host.waitFor((s) => s.phase === "discussion", 30000, "discussion");
  host.sock.emit("host:skip");
  await host.waitFor((s) => s.phase === "voting", 5000, "voting");
  const scapegoat = artists[0];
  for (const c of all) c.sock.emit("vote:cast", c === scapegoat ? artists[1].playerId : scapegoat.playerId);
  const res3 = await host.waitFor((s) => s.phase === "results", 15000, "results");
  check(res3.game!.result!.winner === "fakes" && res3.game!.result!.reason === "innocentVoted", "voting out an innocent means the fake wins");

  // ───────────── round 4: tie, runoff tie ─────────────
  section("Round 4: tie goes to a runoff, runoff tie means the fake wins");
  host.sock.emit("host:next");
  await host.waitFor((s) => s.phase === "roleReveal" && s.game!.round === 4, 5000, "round 4");
  await sleep(200);
  await playDrawingPhase(all);
  await host.waitFor((s) => s.phase === "discussion", 30000, "discussion");
  host.sock.emit("host:skip");
  await host.waitFor((s) => s.phase === "voting", 5000, "voting");
  const [p0, p1, p2, p3] = all;
  // p0 & p1 get 2 votes each
  p0.sock.emit("vote:cast", p1.playerId);
  p1.sock.emit("vote:cast", p0.playerId);
  p2.sock.emit("vote:cast", p0.playerId);
  p3.sock.emit("vote:cast", p1.playerId);
  const tie = await host.waitFor((s) => s.phase === "voteReveal", 8000, "tie reveal");
  check(tie.game!.voteReveal!.tiedIds.length === 2, "a 2-2 vote is reported as a tie");
  const runoff = await host.waitFor((s) => s.phase === "voting" && s.game!.isRunoff, 12000, "runoff");
  check(runoff.game!.candidates.length === 2, "the runoff is only between the tied players");
  p2.sock.emit("vote:cast", p3.playerId); // not a candidate: ignored
  p0.sock.emit("vote:cast", p1.playerId);
  p1.sock.emit("vote:cast", p0.playerId);
  p2.sock.emit("vote:cast", p0.playerId);
  p3.sock.emit("vote:cast", p1.playerId);
  await host.waitFor((s) => s.phase === "voteReveal" && s.game!.voteReveal!.isRunoff, 8000, "runoff reveal");
  const res4 = await host.waitFor((s) => s.phase === "results", 12000, "results");
  check(res4.game!.result!.winner === "fakes" && res4.game!.result!.reason === "tie", "a tied runoff means the fake wins");
  check(res4.game!.result!.isFinalRound, "round 4 of 4 is flagged as the final round");
  const totalPoints = res4.players.reduce((n, p) => n + p.score, 0);
  check(totalPoints > 0 && res4.players.some((p) => p.wins > 0), "scores and wins add up across rounds");

  // ───────────── new game, lobby, kick, host migration ─────────────
  section("New game, kick, host migration");
  host.sock.emit("host:next");
  await host.waitFor((s) => s.phase === "roleReveal" && s.game!.round === 1, 5000, "new game");
  check(host.state!.players.every((p) => p.score === 0), "a new game resets the scoreboard");
  host.sock.emit("host:lobby");
  await host.waitFor((s) => s.phase === "lobby", 5000, "lobby");
  check(true, "the host can send everyone back to the lobby");

  const victim = others[2];
  host.sock.emit("host:kick", victim.playerId);
  await host.waitFor((s) => s.players.length === 3, 5000, "kick");
  check(victim.kickedReason !== null, "a kicked player is told they were removed");
  const rejoin = await new TestClient(URL, "Dev").join(host.code, victim.token);
  check(!rejoin.ok, "a kicked player can't rejoin with their old session");

  host.close();
  await others[0].waitFor((s) => s.hostId !== host.playerId, 10000, "host migration");
  check(others[0].state!.hostId === others[0].playerId, "the host role moves to the next player when the host leaves");

  // ───────────── two fakes ─────────────
  section("Two-fake mode with 7 players");
  const big = Array.from({ length: 7 }, (_, i) => new TestClient(URL, `P${i}`));
  await big[0].create();
  for (const c of big.slice(1)) await c.join(big[0].code);
  big[0].sock.emit("host:settings", { fakeCount: 2, drawTime: 5, turnsPerPlayer: 1 });
  await big[0].waitFor((s) => s.settings.fakeCount === 2 && s.players.length === 7, 5000, "big room");
  big[0].sock.emit("host:start");
  await big[0].waitFor((s) => s.phase === "roleReveal", 5000, "roleReveal");
  await sleep(250);
  const bigFakes = fakeOf(big);
  check(bigFakes.length === 2, "two fakes are picked when enabled with 7+ players");
  check(!bigFakes.some((f) => f.playerId === big[0].state!.game!.order[0]), "neither fake draws first");

  section("Room capacity");
  const extra = Array.from({ length: 6 }, (_, i) => new TestClient(URL, `X${i}`));
  const joins = [];
  for (const c of extra) joins.push(await c.join(big[0].code));
  check(joins.slice(0, 5).every((r) => r.ok), "up to 12 players can join (mid-game joiners spectate)");
  check(!joins[5].ok, "the 13th player is turned away");
  await sleep(200);
  check(extra[0].you?.role === "spectator" && extra[0].you.word === null, "mid-round joiners spectate and don't get the word");

  section("Custom words stay secret from the faker");
  const trio = ["Q1", "Q2", "Q3"].map((n) => new TestClient(URL, n));
  await trio[0].create();
  for (const c of trio.slice(1)) await c.join(trio[0].code);
  trio[0].sock.emit("host:settings", { customCategories: [{ id: "c_secret", name: "Secrets", words: ["purple walrus hat", "zigzag sandwich"], count: 2 }] });
  await trio[0].waitFor((s) => s.settings.customCategories.length === 1, 3000, "custom added");
  trio[0].sock.emit("host:settings", { categories: ["c_secret"] });
  await trio[0].waitFor((s) => s.settings.categories.length === 1, 3000, "only custom enabled");
  trio[0].sock.emit("host:start");
  await trio[0].waitFor((s) => s.phase === "roleReveal", 5000, "roleReveal");
  await sleep(300);
  const tFake = fakeOf(trio)[0];
  const secretWord = trio.find((c) => c.you?.role === "artist")!.you!.word!;
  check(["purple walrus hat", "zigzag sandwich"].includes(secretWord), `the word came from the custom list ("${secretWord}")`);
  check(
    tFake === trio[0] ||
      (!mentions(tFake.log.map((e) => e.args), "purple walrus hat") && !mentions(tFake.log.map((e) => e.args), "zigzag sandwich")),
    "a non-host faker never receives any custom words" + (tFake === trio[0] ? " (skipped: host was the faker)" : ""),
  );

  const pub = await testPublicRooms();
  for (const c of [...all, ...big, ...extra, ...trio, ...pub]) c.close();
}

async function testPublicRooms(): Promise<TestClient[]> {
  section("Public games: Play button matchmaking");
  const pub = ["P1", "P2", "P3", "P4"].map((n) => new TestClient(URL, n));
  const [p1, p2, p3, p4] = pub;
  const r1 = await p1.quickPlay();
  check(r1.ok && p1.state?.isPublic === true, "Play opens a public room when none is waiting");
  await p2.quickPlay();
  check(p2.code === p1.code, "the next player is matched into the same room");
  await p1.waitFor((s) => s.players.length === 2, 3000, "2 in public room");
  check(p1.state!.autoStartAt === null, "no countdown with fewer than 3 players");
  check(p1.state!.hostId === "" && p1.state!.maxPlayers === 8, "public rooms have no host and hold 8 players");
  const before = p1.state!.settings.drawTime;
  p1.sock.emit("host:settings", { drawTime: 60 });
  p1.sock.emit("host:kick", p2.playerId);
  p1.sock.emit("host:start");
  await sleep(300);
  check(p1.state!.settings.drawTime === before && p1.state!.players.length === 2 && p1.state!.phase === "lobby", "host actions are ignored in public rooms");
  await p3.quickPlay();
  check(p3.code === p1.code, "a third player joins the same room");
  const counting = await p1.waitFor((s) => s.autoStartAt !== null, 3000, "countdown");
  check(counting.autoStartAt! - Date.now() > 1000, "a countdown starts once 3 players are in");
  await p1.waitFor((s) => s.phase === "roleReveal", 8000, "auto start");
  check(true, "the game starts by itself when the countdown ends");
  await p4.quickPlay();
  check(p4.code === p1.code, "a player who presses Play mid-round joins the running game");
  await sleep(200);
  check(p4.you?.role === "spectator" && p4.you.word === null, "they watch this round without the word");

  const players = [p1, p2, p3];
  await playDrawingPhase(players);
  await p1.waitFor((s) => s.phase === "voting", 15000, "public voting");
  await sleep(200);
  const fake = fakeOf(players)[0];
  for (const c of players) c.sock.emit("vote:cast", c === fake ? players.find((x) => x !== fake)!.playerId : fake.playerId);
  await p1.waitFor((s) => s.phase === "guess", 12000, "public guess");
  fake.sock.emit("guess:submit", "nope nope");
  await p1.waitFor((s) => s.phase === "results", 5000, "public results");
  check(p1.state!.autoStartAt !== null, "results show a countdown to the next round");
  const next = await p1.waitFor((s) => s.phase === "roleReveal" && s.game!.round === 2, 8000, "auto next round");
  check(next.players.find((p) => p.id === p4.playerId)?.inRound === true, "the next round starts by itself and includes the new player");

  const fill = ["P5", "P6", "P7", "P8"].map((n) => new TestClient(URL, n));
  for (const c of fill) await c.quickPlay();
  check(fill.every((c) => c.code === p1.code), "players keep filling the room up to 8");
  const p9 = new TestClient(URL, "P9");
  await p9.quickPlay();
  check(p9.code !== p1.code && p9.state?.isPublic === true, "once a room is full, Play opens a new public room");

  section("Public games: vote to remove a player");
  const [p2b, p3b] = [p2, p3];
  const troll = fill[0];
  p1.sock.emit("kick:vote", troll.playerId);
  p1.sock.emit("kick:vote", troll.playerId); // a second vote from the same player doesn't count
  p1.sock.emit("kick:vote", p1.playerId); // can't vote against yourself
  await p1.waitFor((s) => s.kickVotes[troll.playerId] === 1, 3000, "first kick vote");
  await sleep(200);
  check(p1.state!.kickVotes[troll.playerId] === 1 && !p1.state!.kickVotes[p1.playerId], "each player's vote counts once, and nobody can vote against themselves");
  p2b.sock.emit("kick:vote", troll.playerId);
  p3b.sock.emit("kick:vote", troll.playerId);
  await p1.waitFor((s) => s.kickVotes[troll.playerId] === 3, 3000, "3 kick votes");
  check(p1.state!.players.some((p) => p.id === troll.playerId), "3 of the 7 other players isn't enough to remove someone");
  p4.sock.emit("kick:vote", troll.playerId);
  await p1.waitFor((s) => !s.players.some((p) => p.id === troll.playerId), 3000, "troll removed");
  await sleep(200);
  check(troll.kickedReason?.includes("voted"), "a majority (4 of 7) removes the player, and they're told why");
  const back = await troll.join(p1.code);
  check(!back.ok, "a removed player can't rejoin with the room code");
  const again = new TestClient(URL, "Troll2"); // same address, fresh session (like a new tab)
  await again.quickPlay();
  check(again.code !== p1.code, "pressing Play again never puts them back in that room");
  const rejoin = await p2.reconnect();
  check(rejoin.ok && rejoin.code === p1.code, "players already in the room can still reconnect from the same network");

  const priv = ["K1", "K2", "K3"].map((n) => new TestClient(URL, n));
  await priv[0].create();
  for (const c of priv.slice(1)) await c.join(priv[0].code);
  priv[1].sock.emit("kick:vote", priv[2].playerId);
  priv[0].sock.emit("kick:vote", priv[2].playerId);
  await sleep(300);
  check(priv[0].state!.players.length === 3 && Object.keys(priv[0].state!.kickVotes).length === 0, "vote-kick is off in private rooms (the host can remove players)");
  return [...pub, ...fill, p9, again, ...priv];
}

const start = Date.now();
setTimeout(() => {
  console.log(`\n✗ FAIL: test hung (watchdog after 240s). ${passes} passed, ${failures + 1} failed`);
  process.exit(1);
}, 240_000).unref();
main()
  .catch((err) => {
    failures++;
    console.error("\n✗ Test crashed:", err);
  })
  .finally(() => {
    console.log(`\n${passes} passed, ${failures} failed in ${((Date.now() - start) / 1000).toFixed(1)}s`);
    process.exit(failures ? 1 : 0);
  });
