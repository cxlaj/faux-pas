import express from "express";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "socket.io";
import type { ClientToServer, ServerToClient } from "../../shared/protocol.js";
import { Room, type IO, type SocketData, type Sock } from "./room.js";
import { RateLimiter, cleanAvatar, cleanName, makeRoomCode } from "./util.js";
import { TOTAL_WORDS } from "./words.js";

const PORT = Number(process.env.PORT) || 3001;
const isProd = process.env.NODE_ENV === "production";
const MAX_ROOMS = 1000;
const ROOMS_PER_IP_PER_MIN = Number(process.env.ROOMS_PER_IP_PER_MIN) || 6;
const EMPTY_ROOM_TTL_MS = 10 * 60_000;
const IDLE_ROOM_TTL_MS = 6 * 60 * 60_000;

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  next();
});

const httpServer = createServer(app);
const io: IO = new Server<ClientToServer, ServerToClient, {}, SocketData>(httpServer, {
  maxHttpBufferSize: 64 * 1024,
  pingInterval: 10_000,
  pingTimeout: 8_000,
  // In development the Vite dev server proxies /socket.io, so same-origin is enough everywhere.
  cors: isProd ? undefined : { origin: true },
});

const rooms = new Map<string, Room>();

app.get("/healthz", (_req, res) => {
  res.json({ ok: true, rooms: rooms.size, words: TOTAL_WORDS });
});

// Serve the built React app in production (and whenever a build exists).
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDir = [path.resolve(here, "../client"), path.resolve(here, "../../dist/client")].find((d) =>
  existsSync(path.join(d, "index.html")),
);
if (clientDir) {
  app.use(
    "/assets",
    express.static(path.join(clientDir, "assets"), { immutable: true, maxAge: "1y", fallthrough: false }),
  );
  app.use(express.static(clientDir, { index: false, maxAge: "1h" }));
  // Single-page app: invite links like /r/ABCDE load the same page.
  app.get(/^\/(?!socket\.io).*/, (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(clientDir, "index.html"));
  });
} else {
  app.get("/", (_req, res) => {
    res.type("text").send("Faux Pas server is running. Start the client with `npm run dev` and open http://localhost:5173");
  });
}

// ───────────────────────────── sockets ─────────────────────────────

const createLimiters = new Map<string, RateLimiter>();

function clientIp(socket: Sock) {
  const fwd = socket.handshake.headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  return first || socket.handshake.address;
}

function newRoomCode() {
  for (let i = 0; i < 50; i++) {
    const code = makeRoomCode();
    if (!rooms.has(code)) return code;
  }
  return makeRoomCode(7);
}

const isFn = (f: unknown): f is (...a: any[]) => void => typeof f === "function";

/** Per-IP limit on opening new rooms. Returns an error message, or null if allowed. */
function canOpenRoom(socket: Sock): string | null {
  const ip = clientIp(socket);
  let limiter = createLimiters.get(ip);
  if (!limiter) createLimiters.set(ip, (limiter = new RateLimiter(ROOMS_PER_IP_PER_MIN, ROOMS_PER_IP_PER_MIN / 60)));
  if (!limiter.take()) return "You're creating rooms too fast. Try again in a minute.";
  if (rooms.size >= MAX_ROOMS) return "The server is full right now. Try again soon.";
  return null;
}

/**
 * Best public room for a new player: lobbies first (fullest first, so games
 * start sooner), then rooms showing results, then rooms mid-round, where the
 * player watches and joins from the next round.
 */
function findPublicRoom(ip: string, exclude?: string): Room | null {
  let best: Room | null = null;
  let bestRank = -1;
  for (const room of rooms.values()) {
    if (!room.isPublic || room.isFull || room.code === exclude || room.isBanned(undefined, ip)) continue;
    const connected = room.connectedPlayers().length;
    if (connected === 0) continue;
    const rank = (room.phase === "lobby" ? 2000 : room.phase === "results" ? 1000 : 0) + connected;
    if (rank > bestRank) {
      best = room;
      bestRank = rank;
    }
  }
  return best;
}

io.on("connection", (socket: Sock) => {
  const drawLimiter = new RateLimiter(160, 90);
  const eventLimiter = new RateLimiter(30, 10);

  // Per-socket rate limiting for every incoming event. Over-limit events are
  // dropped; the player gets at most one "slow down" notice every few seconds.
  let lastWarning = 0;
  socket.use(([event], next) => {
    const limiter = event === "draw:points" ? drawLimiter : eventLimiter;
    if (limiter.take()) return next();
    if (event !== "draw:points" && Date.now() - lastWarning > 3000) {
      lastWarning = Date.now();
      socket.emit("notice", { kind: "error", text: "Whoa, slow down a little!" });
    }
  });

  const currentRoom = (): Room | null => {
    const code = socket.data.roomCode;
    return code ? (rooms.get(code) ?? null) : null;
  };
  /** Run `fn` with the caller's room and player id, swallowing bad input. */
  const withRoom =
    <A extends unknown[]>(fn: (room: Room, playerId: string, ...args: A) => void) =>
    (...args: A) => {
      const room = currentRoom();
      const playerId = socket.data.playerId;
      if (!room || !playerId || !room.players.has(playerId)) return;
      try {
        fn(room, playerId, ...args);
      } catch (err) {
        console.error("handler error", err);
      }
    };

  socket.on("time:sync", (_t, ack) => {
    if (isFn(ack)) ack(Date.now());
  });

  socket.on("room:create", (p, ack) => {
    if (!isFn(ack)) return;
    try {
      const name = cleanName(p?.name);
      if (!name) return ack({ ok: false, error: "Pick a name first." });
      const blocked = canOpenRoom(socket);
      if (blocked) return ack({ ok: false, error: blocked });
      leaveCurrent();
      const code = newRoomCode();
      const room = new Room(code, io);
      rooms.set(code, room);
      const player = room.addPlayer(name, cleanAvatar(p?.avatar), typeof p?.color === "string" ? p.color : undefined);
      room.attach(player, socket);
      ack({ ok: true, code, playerId: player.id, token: player.token });
    } catch (err) {
      console.error("create error", err);
      ack({ ok: false, error: "Couldn't create a room." });
    }
  });

  socket.on("room:quickplay", (p, ack) => {
    if (!isFn(ack)) return;
    try {
      const name = cleanName(p?.name);
      if (!name) return ack({ ok: false, error: "Pick a name first." });
      // Don't drop someone straight back into the public room they're leaving.
      const ip = clientIp(socket);
      let room = findPublicRoom(ip, socket.data.roomCode);
      if (!room) {
        const blocked = canOpenRoom(socket);
        if (blocked) return ack({ ok: false, error: blocked });
        const code = newRoomCode();
        room = new Room(code, io, true);
        rooms.set(code, room);
      }
      leaveCurrent();
      const player = room.addPlayer(name, cleanAvatar(p?.avatar), typeof p?.color === "string" ? p.color : undefined, ip);
      room.attach(player, socket);
      ack({ ok: true, code: room.code, playerId: player.id, token: player.token });
    } catch (err) {
      console.error("quickplay error", err);
      ack({ ok: false, error: "Couldn't find a game. Try again." });
    }
  });

  socket.on("room:join", (p, ack) => {
    if (!isFn(ack)) return;
    try {
      const code = typeof p?.code === "string" ? p.code.toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
      const room = rooms.get(code);
      if (!room) return ack({ ok: false, error: "That room doesn't exist (or it has closed)." });
      const token = typeof p?.token === "string" ? p.token : undefined;
      if (room.isBanned(token)) return ack({ ok: false, error: "You were removed from this room." });

      const existing = room.findByToken(token);
      if (existing) {
        if (socket.data.roomCode !== code || socket.data.playerId !== existing.id) leaveCurrent();
        room.attach(existing, socket);
        return ack({ ok: true, code, playerId: existing.id, token: existing.token });
      }
      // Players already in the room may reconnect; a new player from the address
      // of someone voted out of this public room may not.
      if (room.isPublic && room.isBanned(undefined, clientIp(socket)))
        return ack({ ok: false, error: "You were removed from this room." });
      const name = cleanName(p?.name);
      if (!name) return ack({ ok: false, error: "Pick a name first." });
      if (room.isFull) return ack({ ok: false, error: `This room is full (${room.maxPlayers} players max).` });
      leaveCurrent();
      const player = room.addPlayer(name, cleanAvatar(p?.avatar), typeof p?.color === "string" ? p.color : undefined, clientIp(socket));
      room.attach(player, socket);
      ack({ ok: true, code, playerId: player.id, token: player.token });
    } catch (err) {
      console.error("join error", err);
      ack({ ok: false, error: "Couldn't join that room." });
    }
  });

  function leaveCurrent() {
    const room = currentRoom();
    const id = socket.data.playerId;
    if (room && id) room.leave(id, socket);
    socket.data.roomCode = undefined;
    socket.data.playerId = undefined;
  }

  socket.on("room:leave", () => leaveCurrent());

  socket.on("player:update", withRoom((room, id, p) => {
    if (!p || typeof p !== "object") return;
    room.updatePlayer(id, { name: p.name, avatar: p.avatar ? cleanAvatar(p.avatar) : undefined, color: p.color });
  }));
  socket.on("host:settings", withRoom((room, id, s) => room.updateSettings(id, s)));
  socket.on("host:kick", withRoom((room, id, target) => typeof target === "string" && room.kick(id, target)));
  socket.on("kick:vote", withRoom((room, id, target) => typeof target === "string" && room.voteKick(id, target)));
  socket.on("host:start", withRoom((room, id) => room.startGame(id)));
  socket.on("host:next", withRoom((room, id) => room.next(id)));
  socket.on("host:lobby", withRoom((room, id) => room.backToLobby(id)));
  socket.on("host:skip", withRoom((room, id) => room.skip(id)));
  socket.on("draw:start", withRoom((room, id, p) => room.drawStart(id, socket, p ?? {})));
  socket.on("draw:points", withRoom((room, id, pts) => room.drawPoints(id, socket, pts)));
  socket.on("draw:end", withRoom((room, id) => room.drawEnd(id)));
  socket.on("vote:cast", withRoom((room, id, target) => room.vote(id, target)));
  socket.on("guess:submit", withRoom((room, id, guess) => room.guess(id, guess)));
  socket.on("chat:send", withRoom((room, id, text) => room.chatSend(id, text)));

  socket.on("disconnect", () => {
    const room = currentRoom();
    const id = socket.data.playerId;
    if (room && id) room.handleDisconnect(id, socket.id);
  });
});

// Clean up rooms nobody is in any more.
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const nobodyLeft = room.players.size === 0;
    const abandoned =
      room.connectedPlayers().length === 0 && room.emptySince !== null && now - room.emptySince > EMPTY_ROOM_TTL_MS;
    const idle = now - room.lastActivity > IDLE_ROOM_TTL_MS;
    if (nobodyLeft || abandoned || idle) {
      room.dispose();
      rooms.delete(code);
    }
  }
  if (createLimiters.size > 5000) createLimiters.clear();
}, 60_000).unref();

httpServer.listen(PORT, () => {
  console.log(`Faux Pas server listening on http://localhost:${PORT} (${TOTAL_WORDS} words loaded)`);
});
