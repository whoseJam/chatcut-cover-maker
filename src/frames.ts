export function candidates(duration: number) {
  return [...new Set([0.08, 0.27, 0.45, 0.63, 0.86].map((f) => Math.floor(f * duration)))].filter(
    (frame) => frame >= 0 && frame < duration,
  );
}
// Prefer detailed, properly exposed frames over fades and blurred shots.
export function score(pixels: Uint8ClampedArray, width: number) {
  let edges = 0,
    clipped = 0;
  const luminance = (i: number) =>
    pixels[i] * 0.299 + pixels[i + 1] * 0.587 + pixels[i + 2] * 0.114;
  for (let i = 0; i < pixels.length; i += 4) {
    const l = luminance(i);
    if (l < 15 || l > 242) clipped++;
    if (i % (width * 4)) edges += Math.abs(l - luminance(i - 4));
    if (i >= width * 4) edges += Math.abs(l - luminance(i - width * 4));
  }
  return (edges - clipped * 35) / (pixels.length / 4);
}
export async function thumbnail(frame: number, url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 200;
  canvas.height = Math.max(1, Math.round((200 * img.height) / img.width));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("无法分析候选画面");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return {
    frame,
    src: canvas.toDataURL("image/jpeg", 0.85),
    score: score(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width),
  };
}
