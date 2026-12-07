// Fill a room with bots for solo testing.
//   npm run bots -- ROOMCODE [count] [serverUrl]
// e.g. npm run bots -- ABCDE 3
//      npm run bots -- ABCDE 4 https://your-game.onrender.com
import { TestClient, sleep } from "./testclient.js";

const [code, countArg, urlArg] = process.argv.slice(2);
if (!code) {
  console.log("Usage: npm run bots -- ROOMCODE [count=3] [serverUrl=http://localhost:3001]");
  process.exit(1);
}
const count = Math.min(11, Math.max(1, Number(countArg) || 3));
const url = urlArg ?? "http://localhost:3001";

const NAMES = ["Doodlebot", "Sketchy", "Pixel", "Scribbles", "Inky", "Crayon", "Smudge", "Mona", "Vincent", "Frida", "Banksy-ish"];
const CHAT = ["hmm 🤔", "that line was sus", "I know what it is!", "trust me I'm an artist", "who drew the squiggle?", "not me!", "lol", "ok that's obvious now"];

function shapePoints(): number[] {
  const kind = Math.floor(Math.random() * 4);
  const cx = 0.25 + Math.random() * 0.5;
  const cy = 0.25 + Math.random() * 0.5;
  const pts: number[] = [];
  const n = 40;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let x = cx;
    let y = cy;
    if (kind === 0) {
      // circle-ish
      x += Math.cos(t * Math.PI * 2) * 0.12;
      y += Math.sin(t * Math.PI * 2) * 0.12;
    } else if (kind === 1) {
      // zigzag
      x += (t - 0.5) * 0.4;
      y += (i % 8 < 4 ? 1 : -1) * 0.04;
    } else if (kind === 2) {
      // arc
      x += Math.cos(Math.PI + t * Math.PI) * 0.18;
      y += Math.sin(Math.PI + t * Math.PI) * 0.12;
    } else {
      // wobbly line
      x += (t - 0.5) * 0.45;
      y += Math.sin(t * 9) * 0.05;
    }
    pts.push(Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)));
  }
  return pts;
}

async function runBot(i: number) {
  const bot = new TestClient(url, NAMES[i % NAMES.length]);
  const r = await bot.join(code);
  if (!r.ok) {
    console.log(`${bot.name}: couldn't join (${r.error})`);
    bot.close();
    return;
  }
  console.log(`${bot.name} joined ${code}`);
  let lastTurn = "";
  let lastVote = "";
  let lastGuess = "";
  let lastChat = "";

  bot.sock.on("state", async (s) => {
    const g = s.game;
    if (!g) return;
    const key = `${g.round}:${s.phase}`;

    if (s.phase === "drawing" && g.turn?.drawerId === bot.playerId && lastTurn !== `${g.round}:${g.turn.index}`) {
      lastTurn = `${g.round}:${g.turn.index}`;
      await sleep(Math.max(0, g.turn.startsAt - Date.now()) + 400 + Math.random() * 1200);
      const pts = shapePoints();
      bot.sock.emit("draw:start", { x: pts[0], y: pts[1] });
      for (let k = 2; k < pts.length; k += 8) {
        bot.sock.emit("draw:points", pts.slice(k, k + 8));
        await sleep(45);
      }
      bot.sock.emit("draw:end");
    }

    if (s.phase === "discussion" && lastChat !== key && Math.random() < 0.6) {
      lastChat = key;
      await sleep(1500 + Math.random() * 5000);
      bot.sock.emit("chat:send", CHAT[Math.floor(Math.random() * CHAT.length)]);
    }

    if (s.phase === "voting" && lastVote !== `${key}:${g.isRunoff}`) {
      lastVote = `${key}:${g.isRunoff}`;
      const options = g.candidates.filter((id) => id !== bot.playerId);
      await sleep(1000 + Math.random() * 3000);
      if (options.length) bot.sock.emit("vote:cast", options[Math.floor(Math.random() * options.length)]);
    }

    if (s.phase === "guess" && g.guesserId === bot.playerId && lastGuess !== key) {
      lastGuess = key;
      await sleep(3000);
      bot.sock.emit("guess:submit", ["pizza", "cat", "batman", "beach", "robot"][Math.floor(Math.random() * 5)]);
    }
  });
  bot.sock.on("kicked", () => {
    console.log(`${bot.name} was removed`);
    bot.close();
  });
}

for (let i = 0; i < count; i++) {
  await runBot(i);
  await sleep(250);
}
console.log("Bots are playing. Press Ctrl+C to stop them.");
