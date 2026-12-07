import { useEffect, useRef, type ReactNode } from "react";
import { MAX_STROKE_POINTS } from "../../../shared/protocol";
import { socket } from "../lib/store";
import { paintStroke, strokeStore } from "../lib/strokes";

interface Props {
  /** true only while it's this player's turn and the turn has started */
  canDraw: boolean;
  color: string;
  /** changes every turn; a player gets one stroke per key */
  turnKey: string;
  className?: string;
  glow?: string | null;
  children?: ReactNode;
}

const MIN_STEP = 0.0016; // ignore jitter smaller than this (fraction of the board)
const FLUSH_MS = 40;
const FLUSH_SIZE = 48;

export function DrawingBoard({ canDraw, color, turnKey, className = "", glow = null, children }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const liveRef = useRef<HTMLCanvasElement>(null);
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const liveDirty = useRef(true);
  const usedTurn = useRef<string | null>(null);
  const active = useRef<{
    pointerId: number;
    id: string;
    buffer: number[];
    lastX: number;
    lastY: number;
    count: number;
    lastFlush: number;
  } | null>(null);
  const canDrawRef = useRef(canDraw);
  canDrawRef.current = canDraw;

  // ── painting ──
  const paintBase = () => {
    const c = baseRef.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const { w, h, dpr } = size.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    for (const s of strokeStore.strokes) if (s.done) paintStroke(ctx, s, w, h);
  };
  const paintLive = () => {
    const c = liveRef.current;
    if (!c) return;
    const ctx = c.getContext("2d")!;
    const { w, h, dpr } = size.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (const s of strokeStore.strokes) if (!s.done) paintStroke(ctx, s, w, h);
  };

  useEffect(() => {
    const wrap = wrapRef.current!;
    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      size.current = { w: rect.width, h: rect.height, dpr };
      for (const c of [baseRef.current, liveRef.current]) {
        if (!c) continue;
        c.width = Math.max(1, Math.round(rect.width * dpr));
        c.height = Math.max(1, Math.round(rect.height * dpr));
      }
      paintBase();
      liveDirty.current = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    const unsub = strokeStore.subscribe((e) => {
      if (e.type === "reset") {
        paintBase();
        liveDirty.current = true;
      } else if (e.type === "end") {
        const s = strokeStore.get(e.id);
        const ctx = baseRef.current?.getContext("2d");
        if (s && ctx) {
          const { w, h, dpr } = size.current;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          paintStroke(ctx, s, w, h);
        }
        liveDirty.current = true;
      } else {
        liveDirty.current = true;
      }
    });

    let raf = 0;
    const loop = () => {
      if (liveDirty.current) {
        liveDirty.current = false;
        paintLive();
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      ro.disconnect();
      unsub();
      cancelAnimationFrame(raf);
    };
  }, []);

  // ── input ──
  const toUnit = (e: { clientX: number; clientY: number }) => {
    const rect = liveRef.current!.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const flush = () => {
    const a = active.current;
    if (!a || a.buffer.length === 0) return;
    socket.emit("draw:points", a.buffer);
    a.buffer = [];
    a.lastFlush = performance.now();
  };

  const finish = () => {
    const a = active.current;
    if (!a) return;
    flush();
    socket.emit("draw:end");
    strokeStore.end(a.id);
    active.current = null;
    try {
      liveRef.current?.releasePointerCapture(a.pointerId);
    } catch {
      /* already released */
    }
  };

  // If the turn ends (timer ran out) while the pen is down, stop drawing.
  useEffect(() => {
    if (!canDraw && active.current) finish();
  }, [canDraw]);

  // Flush small leftovers even if the pointer stops moving.
  useEffect(() => {
    const id = setInterval(() => {
      const a = active.current;
      if (a && a.buffer.length && performance.now() - a.lastFlush >= FLUSH_MS) flush();
    }, FLUSH_MS);
    return () => clearInterval(id);
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canDrawRef.current || active.current || usedTurn.current === turnKey) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    usedTurn.current = turnKey;
    const { x, y } = toUnit(e);
    const id = `local-${turnKey}`;
    active.current = { pointerId: e.pointerId, id, buffer: [], lastX: x, lastY: y, count: 1, lastFlush: performance.now() };
    socket.emit("draw:start", { x, y });
    strokeStore.begin({ id, playerId: "me", color, x, y });
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const a = active.current;
    if (!a || e.pointerId !== a.pointerId) return;
    e.preventDefault();
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    const added: number[] = [];
    for (const ev of events.length ? events : [e.nativeEvent]) {
      if (a.count >= MAX_STROKE_POINTS - 1) break;
      const { x, y } = toUnit(ev);
      if (Math.hypot(x - a.lastX, y - a.lastY) < MIN_STEP) continue;
      a.lastX = x;
      a.lastY = y;
      a.count++;
      added.push(x, y);
    }
    if (!added.length) return;
    // keep 4 decimals, same precision the server stores
    const rounded = added.map((v) => Math.round(v * 10000) / 10000);
    a.buffer.push(...rounded);
    strokeStore.points(a.id, rounded);
    if (a.buffer.length >= FLUSH_SIZE || performance.now() - a.lastFlush >= FLUSH_MS) flush();
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (active.current && e.pointerId === active.current.pointerId) finish();
  };

  const armed = canDraw && usedTurn.current !== turnKey;

  return (
    <div
      className={`relative overflow-hidden rounded-[22px] border-[3px] border-ink bg-white shadow-pop transition-shadow duration-300 ${className}`}
      style={glow ? { boxShadow: `0 0 0 5px ${glow}, 6px 6px 0 5px var(--color-ink)` } : undefined}
    >
      <div ref={wrapRef} className="relative aspect-[4/3] w-full">
        <canvas ref={baseRef} className="absolute inset-0 h-full w-full" />
        <canvas
          ref={liveRef}
          className={`absolute inset-0 h-full w-full touch-none select-none ${armed ? "cursor-crosshair" : "cursor-default"}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onLostPointerCapture={onPointerEnd}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Shared drawing board"
          role="img"
        />
        {children}
      </div>
    </div>
  );
}
