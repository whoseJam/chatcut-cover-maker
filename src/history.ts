export type History<T> = { past: T[]; current: T; future: T[]; group?: string };
export type Action<T> =
  | { type: "undo" }
  | { type: "redo" }
  | { type: "end" }
  | { type: "edit"; value: T; group?: string };
export function history<T>(s: History<T>, a: Action<T>): History<T> {
  const { past, future, current } = s;
  if (a.type === "end") return { ...s, group: undefined };
  if (a.type === "undo")
    return past.length
      ? { past: past.slice(0, -1), current: past[past.length - 1], future: [current, ...future] }
      : s;
  if (a.type === "redo")
    return future.length
      ? { past: [...past, current], current: future[0], future: future.slice(1) }
      : s;
  if (JSON.stringify(a.value) === JSON.stringify(current)) return s;
  return {
    current: a.value,
    past: a.group && s.group === a.group ? past : [...past.slice(-49), current],
    future: [],
    group: a.group,
  };
}
