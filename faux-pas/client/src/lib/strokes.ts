import type { Stroke } from "../../../shared/protocol";

export type StrokeEvent =
  | { type: "reset" }
  | { type: "begin"; id: string }
  | { type: "points"; id: string }
  | { type: "end"; id: string };

/**
 * Holds the shared drawing outside React so that streaming points
 * never trigger re-renders; the canvas subscribes and paints directly.
 */
class StrokeStore {
  strokes: Stroke[] = [];
  private byId = new Map<string, Stroke>();
  private listeners = new Set<(e: StrokeEvent) => void>();

  subscribe(fn: (e: StrokeEvent) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit(e: StrokeEvent) {
    for (const fn of this.listeners) fn(e);
  }

  get(id: string) {
    return this.byId.get(id);
  }

  sync(list: Stroke[]) {
    this.strokes = list.map((s) => ({ ...s, points: s.points.slice() }));
    this.byId = new Map(this.strokes.map((s) => [s.id, s]));
    this.emit({ type: "reset" });
  }

  begin(s: { id: string; playerId: string; color: string; x: number; y: number }) {
    if (this.byId.has(s.id)) return;
    const stroke: Stroke = { id: s.id, playerId: s.playerId, color: s.color, points: [s.x, s.y], done: false };
    this.strokes.push(stroke);
    this.byId.set(s.id, stroke);
    this.emit({ type: "begin", id: s.id });
  }

  points(id: string, pts: number[]) {
    const s = this.byId.get(id);
    if (!s || s.done) return;
    for (const v of pts) s.points.push(v);
    this.emit({ type: "points", id });
  }

  end(id: string) {
    const s = this.byId.get(id);
    if (!s || s.done) return;
    s.done = true;
    this.emit({ type: "end", id });
  }
}

export const strokeStore = new StrokeStore();

/** Stroke width as a fraction of the canvas width. */
export const STROKE_WIDTH = 0.0105;

/** Paint one stroke with smooth quadratic curves through the midpoints. */
export function paintStroke(ctx: CanvasRenderingContext2D, s: Stroke, w: number, h: number) {
  const p = s.points;
  if (p.length < 2) return;
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = Math.max(2, STROKE_WIDTH * w);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (p.length < 4) {
    ctx.beginPath();
    ctx.arc(p[0] * w, p[1] * h, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(p[0] * w, p[1] * h);
  if (p.length === 4) {
    ctx.lineTo(p[2] * w, p[3] * h);
  } else {
    for (let i = 2; i < p.length - 2; i += 2) {
      const cx = p[i] * w;
      const cy = p[i + 1] * h;
      const mx = ((p[i] + p[i + 2]) / 2) * w;
      const my = ((p[i + 1] + p[i + 3]) / 2) * h;
      ctx.quadraticCurveTo(cx, cy, mx, my);
    }
    ctx.lineTo(p[p.length - 2] * w, p[p.length - 1] * h);
  }
  ctx.stroke();
}
