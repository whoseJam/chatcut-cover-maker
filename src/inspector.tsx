import type { PlayerProps } from "@chatcut/plugin";
import { Input } from "@chatcut/ui/input";
import { Button } from "@chatcut/ui/button";
import { sizes, layouts, fields, type Draft, type TextKey, type Ratio } from "./model";
import { row, dim } from "./style";
export type Picked = Parameters<
  NonNullable<Extract<PlayerProps, { editable: true }>["onSelectionChange"]>
>[0];

type Props = {
  draft: Draft;
  picked: Picked;
  pick: (next: Picked) => void;
  busy: boolean;
  change: (patch: Partial<Draft>, group?: string) => void;
  end: () => void;
};
export function Inspector({ draft, picked, pick, busy, change, end }: Props) {
  const { edit, ratio, layout } = draft;
  const values = edit.propertyOverrides ?? {};
  function property(key: string, value: string) {
    change({ edit: { ...edit, propertyOverrides: { ...values, [key]: value } } }, key);
  }
  function color(value: string) {
    if (!picked || !picked.styleProperties?.supported?.includes("color"))
      return property("accent", value);
    const overrides = edit.attributeOverrides ?? {
      sourceVersion: picked.sourceVersion,
      targets: {},
    };
    const target = overrides.targets[picked.address] ?? {};
    change(
      {
        edit: {
          ...edit,
          attributeOverrides: {
            ...overrides,
            targets: {
              ...overrides.targets,
              [picked.address]: { ...target, style: { ...target.style, color: value } },
            },
          },
        },
      },
      "color",
    );
  }
  function resize(ratio: Ratio) {
    if (ratio === draft.ratio) return;
    const [width, height] = sizes[ratio];
    change({
      ratio,
      edit: { ...edit, transform: { ...edit.transform, width, height, left: 0, top: 0 } },
    });
    pick(null);
  }
  const canTint = picked?.styleProperties?.supported?.includes("color");
  const selectedStyle = picked
    ? edit.attributeOverrides?.targets[picked.address]?.style
    : undefined;
  const tint = canTint
    ? (selectedStyle?.color ?? picked?.styleProperties?.computed?.color)
    : values.accent;
  const swatch = typeof tint === "string" && /^#[0-9a-f]{6}$/i.test(tint) ? tint : "#ffffff";
  return (
    <fieldset
      disabled={!!busy}
      style={{ border: 0, padding: 0, display: "grid", gap: 14, minWidth: 0 }}
    >
      <div style={row}>
        <span style={{ ...dim, width: 46 }}>画幅</span>
        {(Object.keys(sizes) as Ratio[]).map((r) => (
          <Button
            key={r}
            size="sm"
            variant={ratio === r ? "outline" : "ghost"}
            aria-pressed={ratio === r}
            onClick={() => resize(r)}
          >
            {r}
          </Button>
        ))}
      </div>
      <div style={row}>
        <span style={{ ...dim, width: 46 }}>版式</span>
        {layouts.map((l) => (
          <Button
            size="sm"
            key={l}
            variant={layout === l ? "outline" : "ghost"}
            aria-pressed={layout === l}
            onClick={() => {
              pick(null);
              change({ layout: l });
            }}
          >
            {l}
          </Button>
        ))}
      </div>
      {(Object.keys(fields) as TextKey[]).map((k) => (
        <label
          key={k}
          style={{ display: "grid", gridTemplateColumns: "52px 1fr", alignItems: "center" }}
        >
          <span style={dim}>{fields[k]}</span>
          <Input
            maxLength={k === "tag" ? 16 : 32}
            value={String(values[k] ?? "")}
            onBlur={end}
            onChange={(e) => property(k, e.target.value)}
          />
        </label>
      ))}
      {picked && edit.attributeOverrides?.targets[picked.address] && (
        <div style={row}>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              const overrides = edit.attributeOverrides;
              if (!overrides) return;
              const targets = { ...overrides.targets };
              delete targets[picked.address];
              change({
                edit: {
                  ...edit,
                  attributeOverrides: Object.keys(targets).length
                    ? { ...overrides, targets }
                    : null,
                },
              });
            }}
          >
            重置选中元素
          </Button>
        </div>
      )}
      <div style={row}>
        <span style={{ ...dim, width: 46 }}>{canTint ? "文字色" : "强调色"}</span>
        {["#ffdb54", "#ff663d", "#b4ec77", "#88caff", "#ffffff", "#15151a"].map((c) => (
          <button
            key={c}
            aria-label={"选择 " + c}
            onClick={() => {
              color(c);
              end();
            }}
            style={{
              width: 20,
              height: 20,
              background: c,
              border: "1px solid var(--divider)",
              borderRadius: "50%",
              outline: c === swatch ? "1px solid var(--foreground)" : "none",
              outlineOffset: 2,
              cursor: "pointer",
            }}
          />
        ))}
        <input
          type="color"
          aria-label="自定义颜色"
          value={swatch}
          onBlur={end}
          onChange={(e) => color(e.target.value)}
          style={{ width: 24, height: 22 }}
        />
      </div>
    </fieldset>
  );
}
