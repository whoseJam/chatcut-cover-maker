// Static MG source. Never interpolate user text into executable code.
export const template = `import React from "react";
import { Img } from "remotion";

export default function Cover({ item }) {
  const p = item.props;
  const w = Number(p.width),
    h = Number(p.height),
    wide = w > h;
  const paper = p.layout === "留白",
    poster = p.layout === "画报";
  const ink = paper ? "#1e1d19" : "#fffdf6";
  const square = w === h;
  const margin = w * 0.064,
    split = paper && wide,
    a = p.accent;
  const left = margin,
    bottom = h * (wide ? 0.105 : 0.088);
  const textWidth = split ? w * 0.46 : w - margin * 2;
  const size = Math.min(h * 0.16, (textWidth / Math.max(4, Array.from(p.title).length)) * 0.97);
  const face = {
    position: "absolute",
    left,
    fontFamily: "PingFang SC, Microsoft YaHei, sans-serif",
    fontWeight: 900,
    lineHeight: 1.12,
  };
  const picture = paper
    ? split
      ? { left: w * 0.54, top: 0, width: w * 0.46, height: h }
      : { left: 0, top: 0, width: w, height: h * 0.56 }
    : { left: 0, top: 0, width: w, height: h };
  return (
    <div
      style={{
        position: "relative",
        overflow: "hidden",
        width: w,
        height: h,
        background: paper ? "#f5f1e5" : "#182538",
        color: ink,
      }}
    >
      <div
        style={{
          position: "absolute",
          ...picture,
          background: "linear-gradient(135deg,#42546c,#172030)",
        }}
      >
        {p.photo ? (
          <Img src={p.photo} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        ) : null}
      </div>
      {!paper && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: poster
              ? "linear-gradient(25deg,rgba(10,10,14,.94),rgba(10,10,14,.04))"
              : "linear-gradient(180deg,transparent 27%,rgba(6,8,12,.92) 100%)",
          }}
        />
      )}
      <div
        style={{
          ...face,
          top: paper && !wide && !square ? h * 0.6 : h * 0.085,
          background: a,
          color: a === "#15151a" ? "white" : "#171717",
          fontSize: Math.min(w * 0.038, textWidth / Math.max(1, Array.from(p.tag).length + 2)),
          padding: "0.32em 0.65em",
          letterSpacing: 2,
        }}
      >
        {p.tag}
      </div>
      <div
        style={{
          ...face,
          bottom: poster ? h * 0.26 : bottom + w * 0.069,
          width: textWidth,
          fontSize: size,
          letterSpacing: -size * 0.03,
          color: poster ? a : ink,
        }}
      >
        {p.title}
      </div>
      <div
        style={{
          ...face,
          bottom: poster ? h * 0.26 - w * 0.062 : bottom,
          fontSize: Math.min(w * 0.042, textWidth / Math.max(1, Array.from(p.subtitle).length)),
          fontWeight: 600,
        }}
      >
        {p.subtitle}
      </div>
    </div>
  );
}
`;
