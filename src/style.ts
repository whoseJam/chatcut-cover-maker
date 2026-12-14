import type React from "react";
export const styles = `
.cm-studio {display:flex;flex-direction:column;gap:12px;flex:1;min-height:340px;min-width:0}
.cm-stage,.cm-empty {display:grid;place-items:center;overflow:hidden;flex:1;background:var(--surface-base);border-radius:6px;border:1px solid var(--divider)}
.cm-stage {container-type:size;grid-template-columns:minmax(0,1fr);min-height:180px}
.cm-empty {align-content:center;gap:16px}
`;
export const row: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 6,
  flexWrap: "wrap",
};
export const dim: React.CSSProperties = { fontSize: 12, color: "var(--text-secondary)" };
