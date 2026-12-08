# Faux Pas 🎨🤫

A real-time multiplayer drawing party game for **3–12 players**, on phones and computers.
Everyone gets the same secret word, except **the faker**, who only knows the category.
Each player adds **one line per turn** to a shared drawing. Then you discuss, vote, and try to catch the faker.
If you catch them, they still get one guess at the word to steal the win.

- No accounts: pick a name and an avatar, create a room, send the link.
- Private rooms with a 5-letter code and an invite link (`https://your-site/r/ABCDE`).
- A **Play** button that matches you into a public game with other players (up to 8 per room). Public games have no host: they start by themselves 25 seconds after 3 players are in (5 seconds once the room is full), play 3 rounds, and move on to the next round after a 15-second results screen. Players who arrive mid-round watch and join from the next round.
- Vote-kick in public games: the flag button at the top lets players vote to remove someone. A majority of the other players (at least 2) removes them, and they can't rejoin that room from the same network.
- 600+ built-in words in 12 categories, with easy/medium/hard tags, plus custom word lists.
- Server-authoritative: turns, timers, strokes, votes and scores are all decided on the server. The secret word is never sent to the faker's browser before the reveal.

---

## 1. Put it online (free, about 15 minutes)

You need a host that keeps **WebSocket** connections open. [Render](https://render.com) does that on its free plan, and this project includes a `render.yaml` file that configures everything for you.

### Step 1: put the code on GitHub

1. Create a free account at <https://github.com> if you don't have one.
2. Click the **+** in the top-right corner, then **New repository**.
   Name it `faux-pas`, keep it **Public** or **Private** (either works), and click **Create repository**.
3. On the next page click **uploading an existing file**.
4. Open the `faux-pas` folder on your computer and drag **everything inside it** into the browser window,
   **except** the `node_modules` and `dist` folders (they're big and get rebuilt automatically).
   Make sure `package.json`, `package-lock.json`, `render.yaml` and the `client`, `server`, `shared` and `scripts` folders are included.
   Hidden files such as `.gitignore` are optional.
5. Click **Commit changes**.

### Step 2: deploy on Render

1. Go to <https://render.com> and sign up with your GitHub account.
2. Click **New +** (top-right), then **Blueprint**.
3. Pick your `faux-pas` repository (click **Configure GitHub** if it isn't listed and give Render access to it).
4. Render reads `render.yaml` and shows one service called **faux-pas** on the **Free** plan. Click **Apply** / **Deploy Blueprint**.
5. Wait for the build to finish (2–4 minutes). The log ends with `Faux Pas server listening…`.
6. Your game's address is shown at the top of the service page, something like
   `https://faux-pas-xxxx.onrender.com`. Open it, create a room and send the invite link to your friends. Done!

> **Prefer to click through it manually?** New + → **Web Service** → pick the repo, then set
> **Build command** `npm ci --include=dev && npm run build`, **Start command** `npm start`,
> **Instance type** Free, and add an environment variable `NODE_VERSION` = `22`.

### Good to know about the free plan

- **It sleeps after 15 minutes without visitors.** The first person to open the site after that waits about 30–60 seconds while it wakes up. After that it's fast.
- **Rooms live in memory.** Redeploying or a restart ends any games in progress (players just create a new room).
- To avoid the sleep, upgrade the service to Render's cheapest paid instance (Starter), or use another host (below).
- **Updating the game:** change files on GitHub (upload again or edit them on the website). Render redeploys automatically.

### Other hosts

Any host that runs a Node.js server with WebSockets works: **Railway**, **Fly.io**, **Koyeb**, or a VPS.
Use build command `npm ci --include=dev && npm run build` and start command `npm start`, or use the included `Dockerfile`.
The server listens on the `PORT` environment variable (default `3001`).
Don't use static-only hosts (GitHub Pages, Netlify or Vercel static sites): they can't run the game server.

---

## 2. Run it on your own computer

Install [Node.js](https://nodejs.org) 20 or newer, then in this folder:

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. To try multiplayer alone, open the room link in several browser **tabs** or **windows**. Each tab is its own player.
Phones on the same Wi-Fi can join using your computer's local IP, which Vite prints as the `Network:` address.

Production build, exactly as it runs online:

```bash
npm run build
npm start
```

Then open <http://localhost:3001>.

### Testing tools

```bash
npm test
```

Runs the automated multiplayer test. It starts a server, connects simulated players and plays several full rounds, checking:
the turn and one-stroke rules, timers and skips, voting with runoffs, scoring, reconnecting, kicking, host migration, 2-faker mode, the 12-player cap,
and that **the faker never receives the secret word (or custom word lists)** before the reveal.

```bash
npm run test:secrecy
```

Starts 300 rounds (150 in one room, 150 in fresh rooms) and checks that no faker ever receives the secret word before the reveal. The only allowed exception is a host who typed a custom word list themselves.

```bash
npm run bots -- ROOMCODE 4
```

Adds 4 bots to a room on your local server so you can play a full round by yourself. To test your online version, add its address:
`npm run bots -- ROOMCODE 4 https://faux-pas-xxxx.onrender.com`.

---

## How to play

1. **Get your card.** Everyone sees the category and secret word, except the faker (or two fakers in big groups), who only sees the category.
2. **Draw.** In a random order, each player adds **one continuous line** (15 s by default). Lifting your finger or mouse ends your turn. Everyone gets 2 turns by default. The faker never has to go first.
3. **Discuss.** Use the chat or your voice call to work out who's faking.
4. **Vote.** Votes are secret until everyone has voted, then revealed together. A tie triggers a runoff; a tied runoff lets the faker escape.
5. **The faker's last chance.** If the faker is caught, they get 30 seconds to guess the word. Spelling is forgiving (case, spaces, plurals, one typo).

**Scoring**

| What happened | Points |
| --- | --- |
| Faker escapes (an innocent was voted out, or a tie) | Each faker +2 |
| Faker caught but guesses the word | Each faker +2, the guesser +1 more |
| Faker caught and misses | Each artist +1, plus +1 for every artist who voted for a faker |

The host can change: drawing time (5–60 s), turns per player (1–4), rounds (1–10), discussion time, voting time, word difficulty, categories, custom word lists, and 1 or 2 fakers (2 needs 7+ players).

---

## Project layout

```
shared/protocol.ts     Types and constants used by both sides (events, settings, limits)
server/src/index.ts    Express + Socket.IO server, rate limits, serves the built site
server/src/room.ts     The game: lobby, turns, strokes, votes, scoring, reconnects, host migration
server/src/words.ts    Word bank (server-only, so browsers can't read it)
server/src/util.ts     Input cleaning, chat filter, guess matching, rate limiter
client/src/            React + TypeScript + Tailwind front end
  lib/store.ts         Socket connection, app state, reconnect logic, server clock sync
  lib/strokes.ts       Drawing data and smooth stroke rendering
  lib/sound.ts         Generated sound effects (Web Audio, no files)
  components/          Drawing board, avatars, timer, chat, settings, game panels
  screens/             Home, Lobby, Game, Results
scripts/e2e.ts         Automated multiplayer test (npm test)
scripts/leakcheck.ts   Secret-word stress test (npm run test:secrecy)
scripts/bots.ts        Bot players for solo testing (npm run bots)
```

### Security and fairness notes

- The server checks every action: only the current drawer can draw, only one stroke per turn, only inside the turn's time window,
  and points must be valid numbers inside the canvas. Votes are stored one per player, so duplicate votes are impossible.
- Each player's role is sent privately to them. The faker's browser gets `word: null` until the results screen. Custom word lists only go to the host.
- Chat and names are length-limited, stripped of invisible characters, and filtered for slurs and swearing. Artists can't type the secret word in chat.
- Rate limits apply per connection (events and drawing) and per IP (room creation).
- Players get their seat back after a refresh or a dropped connection. The session is kept per browser tab, so several tabs can play.
  If the host disconnects for more than a few seconds, the oldest connected player becomes host.
