export const styles = `
.cm-studio {
  container: studio / inline-size;
  display:flex; flex-direction:column; width:100%; height:100%; min-width:0;
  color:var(--foreground); background:var(--background); font-size:12px;
  overflow:auto;
}
.cm-tools, .cm-info, .cm-size, .cm-prompt, .cm-depth { display:flex; align-items:center; }
.cm-toolbar {
  display:grid; grid-template-columns:1fr auto 1fr; align-items:center;
  flex:none; padding:4px 8px; color:var(--text-secondary);
}
.cm-tools { gap:2px; justify-self:start; }
.cm-tools:last-child { justify-self:end; }
.cm-toolbar button { gap:5px; }
.cm-toolbar button svg { width:15px; height:15px; }
.cm-toolbar .cm-export { padding-inline:9px; }
.cm-toolbar button[data-dirty=true] {color:var(--primary);position:relative;}
.cm-toolbar button[data-dirty=true]::after {content:"";position:absolute;right:2px;top:2px;background:currentColor;border-radius:50%;width:5px;height:5px}
.cm-toolbar button:focus-visible, .cm-prompt button:focus-visible {outline:2px solid var(--primary);outline-offset:-1px;}
.cm-rule { width:1px; height:14px; background:var(--divider); margin:0 5px; }
.cm-info { gap:14px; }
.cm-size { font-variant-numeric:tabular-nums; white-space:nowrap; gap:4px; }
.cm-size .cm-rule { height:10px; }
.cm-size select { cursor:pointer; font:inherit; color:inherit; background:transparent; border:0; border-radius:4px; padding:4px 2px; }
.cm-size select:hover { background:var(--surface-tint); }
.cm-size select:focus-visible { outline:2px solid var(--primary); }
.cm-size select:disabled { opacity:.5; cursor:default; }
.cm-depth {gap:6px;cursor:pointer;padding:0 5px;white-space:nowrap;}
.cm-stage {
  flex:1; min-height:120px; display:grid; place-items:center; container-type:size;
  grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,1fr);
  background:var(--surface-base); overflow:hidden; position:relative;
  border-block:1px solid var(--divider);
}
.cm-art { position:relative; width:100%; touch-action:none; box-shadow:0 0 0 1px var(--divider),0 2px 8px #0000000a; }
.cm-empty {display:grid;justify-items:center;text-align:center;gap:12px;padding:12px;color:var(--text-secondary);}
.cm-empty strong {font-size:14px;font-weight:500;color:var(--foreground);}
.cm-note {position:absolute;bottom:8px;left:50%;transform:translateX(-50%);max-width:92%;max-height:70%;overflow:auto;background:var(--surface-overlay,var(--background));color:var(--foreground);border:1px solid var(--divider);border-radius:6px;padding:5px 10px;box-shadow:0 2px 8px #0001;overflow-wrap:anywhere;}
.cm-note[data-error=true]{color:var(--destructive);}
.cm-prompt {flex:none;gap:6px;margin:10px 12px;padding:5px 5px 5px 7px;border-radius:10px;border:1px solid var(--border);color:var(--text-secondary);}
.cm-prompt:focus-within {border-color:var(--text-tertiary);}

.cm-prompt input[data-slot=input] {flex:1;height:28px;padding:0 2px;background:transparent;border:0;color:var(--foreground);font-size:13px;box-shadow:none;}
.cm-prompt button[type=submit] {color:var(--foreground);background:var(--surface-base);}
.cm-prompt button[type=submit]:hover {background:var(--surface-default);}
.cm-prompt button[type=submit][data-primary=true]{background:var(--primary);color:var(--primary-foreground);}
.cm-reference{position:relative;flex:none;}
.cm-reference img{display:block;width:32px;height:28px;border-radius:4px;object-fit:cover;box-shadow:0 0 0 1px var(--divider)}
.cm-reference button{position:absolute;top:-5px;right:-4px;display:grid;place-items:center;width:15px;height:15px;background:var(--foreground);color:var(--background);border:1px solid var(--background);border-radius:50%;cursor:pointer}
.cm-reference button svg{height:10px;width:10px;}
@container studio (max-width:465px){.cm-prompt:has(.cm-reference){flex-wrap:wrap}.cm-prompt:has(.cm-reference) input[data-slot=input]{order:3;flex-basis:100%}.cm-prompt button[type=submit]{margin-left:auto}}
@container studio (max-width:580px) {
  .cm-info:has(.cm-depth) .cm-size :is(.cm-rule,.cm-dimensions) { display:none; }
  .cm-info { gap:4px; }
}
@container studio (max-width:465px) {
  .cm-toolbar { padding-inline:5px; }
  .cm-tools { gap:0; }
  .cm-rule { margin-inline:3px; }
  .cm-prompt { margin:7px; }
}
@container studio (max-width:450px) {
  .cm-label, .cm-tools:last-child .cm-rule, .cm-size :is(.cm-rule,.cm-dimensions) { display:none; }
  .cm-toolbar { grid-template-columns:auto 1fr auto; }
  .cm-info { justify-content:center; }
  .cm-depth { font-size:11px; padding:0; gap:4px; }
  .cm-prompt>svg { display:none; }
  .cm-prompt { padding-left:6px; }
  .cm-prompt input[data-slot=input] { font-size:12px; }
}
@container studio (max-width:355px) {
  .cm-toolbar button:not([role="checkbox"]) { width:24px; padding-inline:0; }
  .cm-depth { gap:2px; }
  .cm-rule { display:none; }
}
@container studio (max-width:310px) {
  .cm-toolbar { overflow-x:auto; }
}
`;
