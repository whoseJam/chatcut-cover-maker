import React from "react";
import { Button } from "@chatcut/ui/button";
import { Input } from "@chatcut/ui/input";
import { Icon } from "./icon";
import { selectedStyle, type Selection, type Style } from "./element-style";
import type { Graphic } from "./model";

type Props = {
  item: Graphic;
  selection: Selection;
  disabled: boolean;
  update: (patch: Style, group?: string) => void;
  end: () => void;
  close: () => void;
};

function hexColor(value: string) {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  const rgb = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return rgb
    ? "#" +
        rgb
          .slice(1)
          .map((v) => Number(v).toString(16).padStart(2, "0"))
          .join("")
    : "#000000";
}

const fonts = [
  ["黑体", "PingFang SC, Microsoft YaHei, sans-serif"],
  ["宋体", "Songti SC, SimSun, serif"],
  ["等宽", "Menlo, Consolas, monospace"],
  ["楷体", "Kaiti SC, KaiTi, serif"],
  ["Arial", "Arial, sans-serif"],
  ["Georgia", "Georgia, serif"],
];

export function Inspector({ item, selection, disabled, update, end, close }: Props) {
  const drag = React.useRef<{ id: number; x: number; initial: number } | null>(null);
  const [typing, setTyping] = React.useState<{ key: keyof Style; text: string } | null>(null);
  const { computed, supported } = selection.styleProperties;
  const style = selectedStyle(item, selection);
  const has = (key: keyof Style) => supported.includes(key);
  const value = (key: keyof Style) => String(style[key] ?? computed[key] ?? "");
  const family = value("fontFamily").replace(/["']/g, "");
  const font = fonts.find(([, name]) => name === family);
  function numberField(
    key: "fontSize" | "letterSpacing" | "opacity" | "lineHeight",
    label: string,
    min: number,
    max: number,
    step: number,
    fallback: number,
  ) {
    if (!has(key)) return null;
    const n = parseFloat(value(key));
    const current = (Number.isFinite(n) ? n : fallback) * (key === "opacity" ? 100 : 1);
    const set = (next: number) => {
      if (!Number.isFinite(next)) return;
      const v = Math.max(min, Math.min(max, next));
      update({ [key]: key === "lineHeight" ? v + "px" : key === "opacity" ? v / 100 : v }, key);
    };
    return (
      <div className="cm-number" data-wide={key === "opacity"}>
        <span
          title={"左右拖动调整" + label}
          onPointerDown={(event) => {
            if (disabled || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, x: event.clientX, initial: current };
          }}
          onPointerMove={(event) => {
            const start = drag.current;
            if (!start || start.id !== event.pointerId) return;
            const speed = key === "letterSpacing" ? 0.1 : 1;
            set(Number((start.initial + (event.clientX - start.x) * speed).toFixed(2)));
          }}
          onLostPointerCapture={() => {
            drag.current = null;
            end();
          }}
        >
          {label}
        </span>
        <Input
          type="number"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={typing?.key === key ? typing.text : Number(current.toFixed(2))}
          onChange={(e) => {
            setTyping({ key, text: e.target.value });
            set(e.target.valueAsNumber);
          }}
          onBlur={() => {
            setTyping(null);
            end();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
        {key === "opacity" && <span className="cm-unit">%</span>}
      </div>
    );
  }
  function colorField(key: "color" | "backgroundColor" | "fill", label: string) {
    if (!has(key)) return null;
    const raw = value(key);
    const transparent = raw === "transparent" || /,\s*0\)$/.test(raw);
    const hex = hexColor(raw);
    return (
      <div className="cm-paint">
        <span>{label}</span>
        <label className="cm-color" data-clear={transparent}>
          <input
            type="color"
            aria-label={label}
            value={hex}
            onChange={(e) => update({ [key]: e.target.value }, key)}
            onBlur={end}
            onClick={end}
          />
          {transparent ? "透明" : hex.toUpperCase()}
        </label>
        {key === "backgroundColor" && (
          <Button
            size="icon-sm"
            variant="ghost"
            title="清除底色"
            aria-label="清除底色"
            disabled={transparent}
            onClick={() => update({ backgroundColor: "transparent" })}
          >
            <Icon name="close" />
          </Button>
        )}
      </div>
    );
  }
  return (
    <aside className="cm-inspector" aria-label="文字属性">
      <header>
        文字样式
        <Button variant="ghost" size="icon-sm" aria-label="收起属性" onClick={close}>
          <Icon name="close" />
        </Button>
      </header>
      <fieldset disabled={disabled}>
        <div className="cm-type">
          {has("fontFamily") && (
            <label className="cm-family">
              <span>字体</span>
              <select value={family} onChange={(e) => update({ fontFamily: e.target.value })}>
                {!font && <option value={family}>{family.split(",")[0] || "默认"}</option>}
                {fonts.map(([name, css]) => (
                  <option value={css} key={css}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {has("fontWeight") && (
            <label className="cm-weight">
              <span>字重</span>
              <select
                value={value("fontWeight")}
                onChange={(e) => update({ fontWeight: Number(e.target.value) })}
              >
                {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((n) => (
                  <option value={n} key={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          {numberField("fontSize", "字号", 1, 512, 1, 32)}
          {numberField("letterSpacing", "字距", -32, 100, 1, 0)}
          {numberField(
            "lineHeight",
            "行高",
            1,
            768,
            1,
            Math.round(parseFloat(value("fontSize")) * 1.1) || 36,
          )}
          {has("textAlign") && (
            <div className="cm-align" role="group" aria-label="文字对齐">
              {["left", "center", "right"].map((alignment, i) => (
                <Button
                  size="dense"
                  variant="ghost"
                  key={alignment}
                  title={["左对齐", "居中", "右对齐"][i]}
                  aria-label={["左对齐", "居中", "右对齐"][i]}
                  aria-pressed={value("textAlign") === alignment}
                  onClick={() => update({ textAlign: alignment })}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M2 3h12M2 10h12" />
                    <path d={"M" + (2 + i * 2) + " 6.5h8M" + (2 + i * 2) + " 13.5h8"} />
                  </svg>
                </Button>
              ))}
            </div>
          )}
        </div>
        <div className="cm-appearance">
          <strong>外观</strong>
          {colorField("color", "文字")}
          {colorField("fill", "填充")}
          {colorField("backgroundColor", "底色")}
          {numberField("opacity", "不透明度", 0, 100, 1, 1)}
        </div>
      </fieldset>
    </aside>
  );
}
