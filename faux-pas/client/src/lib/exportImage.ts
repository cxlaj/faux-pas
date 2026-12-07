import type { PublicPlayer, RoundResult } from "../../../shared/protocol";
import { paintStroke, strokeStore } from "./strokes";

/** Renders the finished drawing with a caption and downloads it as a PNG. */
export async function downloadDrawing(result: RoundResult, players: PublicPlayer[]) {
  const W = 1600;
  const H = 1200;
  const FOOT = 170;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H + FOOT;
  const ctx = c.getContext("2d")!;
  try {
    await document.fonts.ready;
  } catch {
    /* fonts are optional */
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  for (const s of strokeStore.strokes) paintStroke(ctx, s, W, H);

  // caption band
  ctx.fillStyle = "#fff4e0";
  ctx.fillRect(0, H, W, FOOT);
  ctx.fillStyle = "#1d1a2f";
  ctx.fillRect(0, H, W, 6);

  const fakes = result.fakeIds.map((id) => players.find((p) => p.id === id)?.name ?? "?").join(" & ");
  ctx.textBaseline = "middle";
  ctx.font = "700 54px Fredoka, Nunito, sans-serif";
  ctx.fillText(`${result.word}`, 48, H + 62);
  const wordWidth = ctx.measureText(result.word).width;
  ctx.font = "800 30px Nunito, sans-serif";
  ctx.fillStyle = "#4a4560";
  ctx.fillText(`  ·  ${result.category}`, 48 + wordWidth, H + 66);
  ctx.fillText(`Faker: ${fakes}  ·  ${result.winner === "fakes" ? "The faker won" : "The artists won"}`, 48, H + 122);

  // colour legend on the right
  const drawers = players.filter((p) => strokeStore.strokes.some((s) => s.playerId === p.id || (s.playerId === "me" && s.color === p.color)));
  let x = W - 48;
  ctx.font = "800 26px Nunito, sans-serif";
  ctx.textAlign = "right";
  for (const p of drawers.slice().reverse()) {
    ctx.fillStyle = "#1d1a2f";
    ctx.fillText(p.name, x, H + 122);
    const w = ctx.measureText(p.name).width;
    ctx.beginPath();
    ctx.arc(x - w - 20, H + 122, 11, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    x -= w + 56;
    if (x < W / 2) break;
  }
  ctx.textAlign = "right";
  ctx.font = "700 34px Fredoka, Nunito, sans-serif";
  ctx.fillStyle = "#ff5d4f";
  ctx.fillText("Faux Pas", W - 48, H + 62);

  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `faux-pas-${result.word.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
