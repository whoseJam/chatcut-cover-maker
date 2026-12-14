import type React from "react";
export const styles = ` .cm-grid,.cm-stack {display:grid; gap:12px; align-content:start; min-width:0}
.cm-grid button[aria-pressed=true]{background:var(--surface-default);box-shadow:inset 0 0 0 1px var(--border)}
@container (min-width: 620px) {
.cm-grid{grid-template-columns:minmax(0,1fr) minmax(265px,34%);gap:20px}
.cm-grid > .cm-stack + .cm-stack{border-left:1px solid var(--divider);padding-left:16px}
}
`;
export const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  flexWrap: "wrap",
};
export const dim: React.CSSProperties = { fontSize: 12, color: "var(--text-secondary)" };
