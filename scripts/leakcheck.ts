// Fast secrecy stress test: starts many rounds and checks that the faker never
// receives the secret word (or a custom list containing it) before the reveal.
// Run with: npx tsx scripts/leakcheck.ts [rounds=150]
import { TestClient, sleep } from "./testclient.js";

process.env.PORT = "3998";
process.env.ROOMS_PER_IP_PER_MIN = "100000";
await import("../server/src/index.js");
const URL = "http://localhost:3998";
const ROUNDS = Number(process.argv[2]) || 150;

const esc = (s: string) => s.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function findMention(value: unknown, word: string, path = "$"): string | null {
  const re = new RegExp(`(^|[^a-z0-9])${esc(word)}([^a-z0-9]|$)`);
  if (typeof value === "string") return re.test(value.toLowerCase()) ? `${path} = ${JSON.stringify(value)}` : null;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findMention(value[i], word, `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      const hit = findMention(v, word, `${path}.${k}`);
      if (hit) return hit;
    }
  }
  return null;
}

let leaks = 0;
let hostFakeCustom = 0;
const players = ["Hana", "Ben", "Cleo", "Dev"].map((n) => new TestClient(URL, n));
await players[0].create();
for (const p of players.slice(1)) await p.join(players[0].code);
players[0].sock.emit("host:settings", {
  customCategories: [{ id: "c_jokes", name: "Inside jokes", words: ["Grandma's wig", "the blue van"], count: 2 }],
});
await sleep(200);

for (let r = 0; r < ROUNDS; r++) {
  for (const p of players) p.log = [];
  players[0].sock.emit("host:start");
  try {
    await players[0].waitFor((s) => s.phase === "roleReveal", 5000, "roleReveal");
  } catch (err) {
    console.log(`round ${r}: start failed. notices: ${JSON.stringify(players[0].notices.slice(-3))}; players: ${players[0].state?.players.map((p) => `${p.name}:${p.connected}`).join(",")}`);
    throw err;
  }
  await sleep(120);
  const fake = players.find((p) => p.you?.role === "fake")!;
  const word = players.find((p) => p.you?.role === "artist")!.you!.word!;
  for (const e of fake.log) {
    const hit = findMention(e.args, word);
    if (!hit) continue;
    const expected = fake === players[0] && hit.includes("customCategories");
    if (expected) {
      hostFakeCustom++;
      break;
    }
    leaks++;
    console.log(`LEAK round ${r}: word "${word}" reached faker ${fake.name}${fake === players[0] ? " (host)" : ""} via "${e.event}" at ${hit}`);
    break;
  }
  players[0].sock.emit("host:lobby");
  await players[0].waitFor((s) => s.phase === "lobby", 5000, "lobby");
  await sleep(200); // stay under the per-player rate limit, like a human host would
}

for (const p of players) p.close();

// Mode 2: a brand-new room every time, checking the faker's whole history from joining onward.
let customPicks = 0;
for (let r = 0; r < ROUNDS; r++) {
  const ps = ["Hana", "Ben", "Cleo", "Dev"].map((n) => new TestClient(URL, n));
  await ps[0].create();
  for (const p of ps.slice(1)) await p.join(ps[0].code);
  ps[0].sock.emit("host:settings", {
    customCategories: [{ id: "c_jokes", name: "Inside jokes", words: ["Grandma's wig", "the blue van"], count: 2 }],
  });
  await ps[0].waitFor((s) => s.settings.customCategories.length === 1, 3000, "custom");
  ps[0].sock.emit("host:start");
  await ps[0].waitFor((s) => s.phase === "roleReveal", 5000, "roleReveal");
  await sleep(120);
  const fake = ps.find((p) => p.you?.role === "fake")!;
  const word = ps.find((p) => p.you?.role === "artist")!.you!.word!;
  if (["Grandma's wig", "the blue van"].includes(word)) customPicks++;
  for (const e of fake.log) {
    const hit = findMention(e.args, word);
    if (!hit) continue;
    if (fake === ps[0] && hit.includes("customCategories")) {
      hostFakeCustom++;
      break;
    }
    leaks++;
    console.log(`LEAK fresh room ${r}: "${word}" reached ${fake.name} via "${e.event}" at ${hit}`);
    break;
  }
  for (const p of ps) p.close();
}
console.log(`fresh rooms: custom word picked ${customPicks}/${ROUNDS} times (expected about ${Math.round(ROUNDS / 13)})`);

console.log(`\n${ROUNDS} rounds: ${leaks} leaks. (Host-faker saw their own custom list ${hostFakeCustom}x, which is expected: they typed it.)`);
process.exit(leaks ? 1 : 0);
