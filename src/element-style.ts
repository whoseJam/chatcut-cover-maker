import type { PluginClientContext } from "@chatcut/plugin";
import type { ComponentProps } from "react";
import type { Graphic } from "./model";

type Player = NonNullable<PluginClientContext["playback"]>["Player"];
export type Selection = NonNullable<
  Parameters<NonNullable<ComponentProps<Player>["onSelectionChange"]>>[0]
>;
type Overrides = NonNullable<Graphic["attributeOverrides"]>;
export type Style = NonNullable<Overrides["targets"][string]["style"]>;

export function selectedStyle(item: Graphic, selection: Selection): Style {
  const overrides = item.attributeOverrides;
  return overrides?.sourceVersion === selection.sourceVersion
    ? (overrides.targets[selection.address]?.style ?? {})
    : {};
}

export function withStyle(item: Graphic, selection: Selection, patch: Style): Graphic {
  const { address, itemId, sourceVersion, styleProperties } = selection;
  if (
    item.id !== itemId ||
    !Object.keys(patch).every((key) => styleProperties.supported.some((field) => field === key))
  )
    return item;
  const current = item.attributeOverrides;
  const targets = current?.sourceVersion === sourceVersion ? current.targets : {};
  const target = targets[address];
  return {
    ...item,
    attributeOverrides: {
      sourceVersion,
      targets: {
        ...targets,
        [address]: { ...target, style: { ...target?.style, ...patch } },
      },
    },
  };
}
