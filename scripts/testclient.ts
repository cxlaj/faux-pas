// A small scriptable Socket.IO player used by the automated test and the bots.
import { io, type Socket } from "socket.io-client";
import type {
  Ack,
  ClientToServer,
  JoinResult,
  PrivateInfo,
  PublicState,
  ServerToClient,
} from "../shared/protocol.js";

export class TestClient {
  sock: Socket<ServerToClient, ClientToServer>;
  state: PublicState | null = null;
  you: PrivateInfo | null = null;
  playerId = "";
  token = "";
  code = "";
  /** every event received, in order, with the phase it arrived in */
  log: { event: string; args: unknown[]; phase: string | undefined }[] = [];
  notices: string[] = [];
  kickedReason: string | null = null;
  strokeBegins = 0;
  private waiters: (() => void)[] = [];

  constructor(
    public url: string,
    public name: string,
  ) {
    this.sock = io(url, { transports: ["websocket"], forceNew: true, reconnection: false });
    this.wire();
  }

  private wire() {
    this.sock.onAny((event: string, ...args: unknown[]) => {
      this.log.push({ event, args, phase: this.state?.phase });
      if (event === "state") this.state = args[0] as PublicState;
      if (event === "you") this.you = args[0] as PrivateInfo;
      if (event === "notice") this.notices.push((args[0] as { text: string }).text);
      if (event === "kicked") this.kickedReason = args[0] as string;
      if (event === "stroke:begin") this.strokeBegins++;
      for (const w of this.waiters.splice(0)) w();
    });
  }

  connected() {
    return new Promise<void>((resolve) => {
      if (this.sock.connected) return resolve();
      this.sock.once("connect", () => resolve());
    });
  }

  async create(): Promise<Ack<JoinResult>> {
    await this.connected();
    return new Promise((resolve) =>
      this.sock.emit("room:create", { name: this.name, avatar: { eyes: 1, mouth: 2, hat: 3 } }, (r) => {
        if (r.ok) Object.assign(this, { playerId: r.playerId, token: r.token, code: r.code });
        resolve(r);
      }),
    );
  }

  async quickPlay(): Promise<Ack<JoinResult>> {
    await this.connected();
    return new Promise((resolve) =>
      this.sock.emit("room:quickplay", { name: this.name, avatar: { eyes: 2, mouth: 1, hat: 4 } }, (r) => {
        if (r.ok) Object.assign(this, { playerId: r.playerId, token: r.token, code: r.code });
        resolve(r);
      }),
    );
  }

  async join(code: string, token?: string): Promise<Ack<JoinResult>> {
    await this.connected();
    const r6 = () => Math.floor(Math.random() * 6);
    return new Promise((resolve) =>
      this.sock.emit("room:join", { code, name: this.name, avatar: { eyes: r6(), mouth: r6(), hat: Math.floor(Math.random() * 8) }, token }, (r) => {
        if (r.ok) Object.assign(this, { playerId: r.playerId, token: r.token, code: r.code });
        resolve(r);
      }),
    );
  }

  /** Reconnect on a brand new socket using the saved token (like a page refresh). */
  async reconnect(): Promise<Ack<JoinResult>> {
    this.sock.disconnect();
    this.sock = io(this.url, { transports: ["websocket"], forceNew: true, reconnection: false });
    this.state = null;
    this.wire();
    return this.join(this.code, this.token);
  }

  waitFor(pred: (s: PublicState) => boolean, timeoutMs = 20000, label = "condition"): Promise<PublicState> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${this.name}: timed out waiting for ${label} (phase=${this.state?.phase})`)), timeoutMs);
      const check = () => {
        if (this.state && pred(this.state)) {
          clearTimeout(timer);
          resolve(this.state);
        } else this.waiters.push(check);
      };
      check();
    });
  }

  isMyTurn() {
    return this.state?.phase === "drawing" && this.state.game?.turn?.drawerId === this.playerId;
  }

  /** Draw one squiggly stroke in small batches, the way the browser client does. */
  async drawStroke(points = 40) {
    const turn = this.state!.game!.turn!;
    const wait = turn.startsAt - Date.now() + 30;
    if (wait > 0) await sleep(wait);
    let x = 0.2 + Math.random() * 0.6;
    let y = 0.2 + Math.random() * 0.6;
    this.sock.emit("draw:start", { x, y });
    let batch: number[] = [];
    for (let i = 0; i < points; i++) {
      x = Math.min(1, Math.max(0, x + (Math.random() - 0.5) * 0.05));
      y = Math.min(1, Math.max(0, y + (Math.random() - 0.5) * 0.05));
      batch.push(x, y);
      if (batch.length >= 16) {
        this.sock.emit("draw:points", batch);
        batch = [];
        await sleep(25);
      }
    }
    if (batch.length) this.sock.emit("draw:points", batch);
    this.sock.emit("draw:end");
  }

  close() {
    this.sock.disconnect();
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
