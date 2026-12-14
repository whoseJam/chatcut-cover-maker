export function candidates(duration: number) {
  return [...new Set([0.08, 0.27, 0.45, 0.63, 0.86].map((f) => Math.floor(f * duration)))].filter(
    (frame) => frame >= 0 && frame < duration,
  );
}
