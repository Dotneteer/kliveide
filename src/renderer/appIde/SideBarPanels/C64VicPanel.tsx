import { useState } from "react";
import classnames from "classnames";
import { HistoryPresentBanner } from "../debugger/history/HistoryPresentBanner";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import { Bit8Value, BitValue, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataLabel, DataPanel, DataRow, DataValue, EmptyState, SectionHeader } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { toHexa2, toHexa4 } from "@renderer/appIde/services/ide-commands";
import type { C64VicDebugState, C64VicModeId, C64VicSprite } from "@emu/machines/commodore/c64/C64DebugState";
import chipStyles from "./EpChipPanels.module.scss";
import styles from "./C64VicPanel.module.scss";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

/** The graphics modes' names (VIC-II §3.7) */
const MODE_NAMES: Record<C64VicModeId, MessageKey> = {
  standardText: "panels.side.c64Vic.mode.standardText",
  multicolourText: "panels.side.c64Vic.mode.multicolourText",
  standardBitmap: "panels.side.c64Vic.mode.standardBitmap",
  multicolourBitmap: "panels.side.c64Vic.mode.multicolourBitmap",
  ecmText: "panels.side.c64Vic.mode.ecmText",
  invalidText: "panels.side.c64Vic.mode.invalidText",
  invalidBitmap1: "panels.side.c64Vic.mode.invalidBitmap1",
  invalidBitmap2: "panels.side.c64Vic.mode.invalidBitmap2"
};

/** The interrupt sources, by their bit in $D019/$D01A */
const IRQ_SOURCES: { name: string; tooltip: MessageKey }[] = [
  { name: "RST", tooltip: "panels.side.c64Vic.irqRaster" },
  { name: "MBC", tooltip: "panels.side.c64Vic.irqSpriteBackground" },
  { name: "MMC", tooltip: "panels.side.c64Vic.irqSpriteSprite" },
  { name: "LP", tooltip: "panels.side.c64Vic.irqLightPen" }
];

/** An RGBA word (the machine's palette stage) as a CSS colour: the swatch's colour is the data */
const rgbaCss = (rgba: number) => `rgb(${rgba & 0xff}, ${(rgba >>> 8) & 0xff}, ${(rgba >>> 16) & 0xff})`;

/** One of the 16 colours as a swatch, its index in the tooltip */
const Swatch = ({ state, colour, title }: { state: C64VicDebugState; colour: number; title: string }) => (
  <span className={chipStyles.swatch} style={{ backgroundColor: rgbaCss(state.paletteRgb[colour]) }} title={title} />
);

/** The flag letters of a sprite: Enabled, DMA, Shown, X/Y expanded, Multicolour, Behind */
const spriteFlags = (s: C64VicSprite) =>
  `${s.enabled ? "E" : "-"}${s.dma ? "D" : "-"}${s.display ? "S" : "-"}${s.expandX ? "X" : "-"}` +
  `${s.expandY ? "Y" : "-"}${s.multicolour ? "M" : "-"}${s.behind ? "B" : "-"}`;

/**
 * The C64's VIC-II (`dev/plans/commodore/IDE_INTEGRATION.md` §6, step 7i): the beam and the bus, the display
 * logic's state and counters, the border flip-flops, the mode, the bank and the pointers $D018 selects, the
 * colours, the 8 sprites, the interrupts with the collision latches, and the light pen. Everything is read
 * without side effects: the collision latches are not cleared by the panel.
 */
export const C64VicPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<C64VicDebugState>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getC64VicState()));

  if (!state) {
    return (
      <DataPanel autoHeight>
        <EmptyState message={t("panels.side.c64Vic.notAvailable")} />
      </DataPanel>
    );
  }

  const colourTitle = (what: string, colour: number) => t("panels.side.c64Vic.colour", { what, index: colour });
  const hex4 = (value: number) => `$${toHexa4(value)}`;

  return (
    <DataPanel autoHeight>
      <HistoryPresentBanner subject="c64Vic" />
      <SectionHeader title={t("panels.side.c64Vic.beam")} />
      <DataRow dense>
        <SimpleValue label="CHIP" value={state.chipName} tooltip={t("panels.side.c64Vic.chip")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="FRM" value={state.frames} tooltip={t("panels.side.c64Vic.frames")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="LINE"
          value={state.line}
          tooltip={t("panels.side.c64Vic.line", { lines: state.linesPerFrame })}
          valueXclass={regStyles.stateValue}
        />
        <SimpleValue
          label="CYC"
          value={state.cycle}
          tooltip={t("panels.side.c64Vic.cycle", { cycles: state.cyclesPerLine })}
          valueXclass={regStyles.stateValue}
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="X" value={toHexa4(state.x).slice(1)} tooltip={t("panels.side.c64Vic.x")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="CMP" value={state.rasterCompare} tooltip={t("panels.side.c64Vic.rasterCompare")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <FlagValue label="BA" value={state.baLow} tooltip={t("panels.side.c64Vic.ba")} iconFill={VALUE_FILL} />
        <FlagValue label="AEC" value={state.aecLow} tooltip={t("panels.side.c64Vic.aec")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="BADL" value={state.badline} tooltip={t("panels.side.c64Vic.badline")} iconFill={VALUE_FILL} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Vic.displayLogic")} />
      <DataRow dense>
        <SimpleValue
          label="STAT"
          value={t(state.display ? "panels.side.c64Vic.displayState" : "panels.side.c64Vic.idleState")}
          tooltip={t("panels.side.c64Vic.state")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="VC" value={toHexa4(state.vc).slice(1)} tooltip={t("panels.side.c64Vic.vc")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="VCB" value={toHexa4(state.vcBase).slice(1)} tooltip={t("panels.side.c64Vic.vcBase")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="RC" value={state.rc} tooltip={t("panels.side.c64Vic.rc")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="VMLI" value={state.vmli} tooltip={t("panels.side.c64Vic.vmli")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="MBRD" value={state.mainBorder} tooltip={t("panels.side.c64Vic.mainBorder")} iconFill={VALUE_FILL} />
        <FlagValue label="VBRD" value={state.verticalBorder} tooltip={t("panels.side.c64Vic.verticalBorder")} iconFill={VALUE_FILL} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Vic.modeSection")} />
      <DataRow dense>
        <SimpleValue
          label="MODE"
          value={t(MODE_NAMES[state.modeId])}
          tooltip={t("panels.side.c64Vic.modeTooltip")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="D011" value={state.registers[0x11]} tooltip={t("panels.side.c64Vic.d011")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="D016" value={state.registers[0x16]} tooltip={t("panels.side.c64Vic.d016")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="DEN" value={state.den} tooltip={t("panels.side.c64Vic.den")} iconFill={VALUE_FILL} />
        <FlagValue label="RSEL" value={state.rsel} tooltip={t("panels.side.c64Vic.rsel")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="CSEL" value={state.csel} tooltip={t("panels.side.c64Vic.csel")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="YSCR" value={state.yscroll} tooltip={t("panels.side.c64Vic.yscroll")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="XSCR" value={state.xscroll} tooltip={t("panels.side.c64Vic.xscroll")} valueXclass={regStyles.stateValue} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Vic.memory")} />
      <DataRow dense>
        <Bit8Value label="D018" value={state.registers[0x18]} tooltip={t("panels.side.c64Vic.d018")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="BANK"
          value={`${state.bank} (${hex4(state.bankBase)})`}
          tooltip={t("panels.side.c64Vic.bank")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="SCRN" value={hex4(state.screenAddress)} tooltip={t("panels.side.c64Vic.screen")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="CHAR"
          value={state.charRom ? t("panels.side.c64Vic.charRomValue", { address: hex4(state.charAddress) }) : hex4(state.charAddress)}
          tooltip={t("panels.side.c64Vic.char")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="BMP" value={hex4(state.bitmapAddress)} tooltip={t("panels.side.c64Vic.bitmap")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Vic.colours")} />
      <DataRow dense>
        <DataLabel text="BRD" title={t("panels.side.c64Vic.border")} xclass={chipStyles.swatchLabel} />
        <span className={chipStyles.swatches}>
          <Swatch state={state} colour={state.border} title={colourTitle("$D020", state.border)} />
        </span>
      </DataRow>
      <DataRow dense>
        <DataLabel text="BG0-3" title={t("panels.side.c64Vic.backgrounds")} xclass={chipStyles.swatchLabel} />
        <span className={chipStyles.swatches}>
          {state.backgrounds.map((c, i) => (
            <Swatch key={i} state={state} colour={c} title={colourTitle(`$D02${i + 1}`, c)} />
          ))}
        </span>
      </DataRow>
      <DataRow dense>
        <DataLabel text="SMC" title={t("panels.side.c64Vic.spriteMulticolours")} xclass={chipStyles.swatchLabel} />
        <span className={chipStyles.swatches}>
          {state.spriteMulticolours.map((c, i) => (
            <Swatch key={i} state={state} colour={c} title={colourTitle(`$D02${i + 5}`, c)} />
          ))}
        </span>
      </DataRow>

      <SectionHeader title={t("panels.side.c64Vic.sprites")} />
      <div className={styles.spriteList}>
        <DataRow dense>
          <DataLabel text="#" title={t("panels.side.c64Vic.spriteHeader.number")} xclass={styles.colNumber} />
          <DataLabel text="X" title={t("panels.side.c64Vic.spriteHeader.x")} xclass={styles.colCoord} />
          <DataLabel text="Y" title={t("panels.side.c64Vic.spriteHeader.y")} xclass={styles.colY} />
          <DataLabel text="PTR" title={t("panels.side.c64Vic.spriteHeader.pointer")} xclass={styles.colPointer} />
          <DataLabel text={t("panels.side.c64Vic.spriteHeader.flags")} title={t("panels.side.c64Vic.spriteHeader.flagsTooltip")} xclass={styles.colFlags} />
        </DataRow>
        {state.sprites.map((s, n) => (
          <div
            key={n}
            title={t("panels.side.c64Vic.spriteRow", {
              n,
              x: s.x,
              y: s.y,
              pointer: `$${toHexa2(s.pointer)}`,
              data: hex4(s.dataAddress),
              mc: s.mc,
              mcbase: s.mcbase,
              colour: s.colour
            })}
          >
            <DataRow dense index={n} xclass={classnames(styles.spriteRow, !s.enabled && styles.disabled)}>
              <DataValue text={String(n)} xclass={styles.colNumber} />
              <DataValue text={toHexa4(s.x).slice(1)} xclass={classnames(styles.colCoord, regStyles.stateValue)} />
              <DataValue text={toHexa2(s.y)} xclass={classnames(styles.colY, regStyles.stateValue)} />
              <DataValue text={toHexa2(s.pointer)} xclass={classnames(styles.colPointer, regStyles.stateValue)} />
              <DataValue text={spriteFlags(s)} xclass={styles.colFlags} />
              <span className={chipStyles.swatches}>
                <span
                  className={chipStyles.swatch}
                  style={{ backgroundColor: rgbaCss(state.paletteRgb[s.colour]) }}
                  title={t("panels.side.c64Vic.spriteHeader.colourTooltip")}
                />
              </span>
            </DataRow>
          </div>
        ))}
      </div>

      <SectionHeader title={t("panels.side.c64Vic.interrupts")} />
      <DataRow dense>
        <span className={chipStyles.intName} />
        <DataLabel text="EN" title={t("panels.side.c64Vic.irqEnabled")} xclass={chipStyles.intFlag} />
        <DataLabel text="LAT" title={t("panels.side.c64Vic.irqLatched")} xclass={chipStyles.intFlag} />
      </DataRow>
      {IRQ_SOURCES.map((source, bit) => (
        <DataRow dense key={source.name}>
          <DataLabel text={source.name} title={t(source.tooltip)} xclass={chipStyles.intName} />
          <BitValue value={(state.irqMask >> bit) & 1} tooltip={t("panels.side.c64Vic.irqEnabled")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
          <BitValue value={(state.irqLatch >> bit) & 1} tooltip={t("panels.side.c64Vic.irqLatched")} iconFill={VALUE_FILL} xclass={chipStyles.intFlag} />
        </DataRow>
      ))}
      <DataRow dense>
        <FlagValue label="IRQ" value={state.irq} tooltip={t("panels.side.c64Vic.irq")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="D01E" value={state.spriteCollisions} tooltip={t("panels.side.c64Vic.spriteCollisions")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="D01F" value={state.backgroundCollisions} tooltip={t("panels.side.c64Vic.backgroundCollisions")} valueXclass={regStyles.stateValue} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Vic.lightPen")} />
      <DataRow dense>
        <SimpleValue label="LPX" value={toHexa2(state.lightPenX)} tooltip={t("panels.side.c64Vic.lightPenX")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="LPY" value={toHexa2(state.lightPenY)} tooltip={t("panels.side.c64Vic.lightPenY")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="ARMD" value={state.lightPenArmed} tooltip={t("panels.side.c64Vic.lightPenArmed")} iconFill={VALUE_FILL} />
      </DataRow>
    </DataPanel>
  );
};
