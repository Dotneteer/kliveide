import styles from "./PaletteEditor.module.scss";
import { Row } from "@renderer/controls/layout/Row";
import { NextPaletteViewer } from "@renderer/controls/NextPaletteViewer";
import { useEffect, useState } from "react";
import { Fact, Facts } from "@renderer/controls/data/FileFacts";
import { DataLabel, DataValue } from "@renderer/controls/data";
import { toHexa2 } from "@renderer/appIde/services/ide-commands";
import {
  getCssStringForPaletteCode,
  getLuminanceForPaletteCode
} from "@emu/machines/zxNext/palette";
import { Label } from "@renderer/controls/layout/Label";
import { useInitialize } from "@renderer/core/useInitializeAsync";
import classnames from "classnames";
import { SmallIconButton } from "@renderer/controls/IconButton";
import { KeyHandler } from "@renderer/controls/generic/KeyHandler";
import { ToolbarSeparator } from "@renderer/controls/ToolbarSeparator";
import { Column } from "@renderer/controls/layout/Column";
import { useT } from "@common/i18n/useT";

/* --- M2: `ch`, not px. The help's keys ("Shift+Tab", "Space/Enter") */
const HELP_LABEL_WIDTH = "12ch";

type Props = {
  palette: number[];
  initialTransparencyIndex?: number;
  initialIndex?: number;
  onChange?: (index: number) => void;
  onUpdated?: (palette: number[], transparencyIndex?: number) => void;
  allowTransparencySelection?: boolean;
};

const levels9 = [0, 1, 2, 3, 4, 5, 6, 7];

/**
 * The blue levels an 8-bit `RRRGGGBB` entry can have: NextReg $41 sets the lowest of the three blue bits
 * to the OR of the two in the byte (`paletteCodeFromRgb332`).
 */
const blueLevels8 = [0, 3, 5, 7];
const toBlueLevel8 = (level: number) => blueLevels8[level >> 1];

/**
 * Ink for text drawn *on* a palette swatch.
 *
 * There is no theme answer to "a label over arbitrary user colour" — the same principle §13.2
 * settled for `--palette-rule`, and the same one behind "device surfaces are theme-invariant". What
 * sits on the swatch belongs to the machine's colour, not to the app's tone, so this is chosen by
 * the swatch's own luminance and is deliberately not a token.
 *
 * The 3.5 threshold and the two inks are the values this editor has always used; naming them is the
 * change. They were three bare `"white"`/`"black"` literals inline, which read as an oversight
 * rather than as the deliberate exception they are.
 */
const inkForSwatch = (colorCode: number): string =>
  getLuminanceForPaletteCode(colorCode) < 3.5 ? "white" : "black";

export const PaletteEditor = ({
  palette,
  initialTransparencyIndex,
  initialIndex,
  onChange,
  onUpdated,
  allowTransparencySelection = true
}: Props) => {
  const t = useT();
  const [selectedIndex, setSelectedIndex] = useState<number>(initialIndex);
  const [transparencyIndex, setTransparencyIndex] = useState<number>(null);
  const [selectedColor, setSelectedColor] = useState<string>(null);
  const [selectedR, setSelectedR] = useState<number>(null);
  const [selectedG, setSelectedG] = useState<number>(null);
  const [selectedB, setSelectedB] = useState<number>(null);
  const [midColor, setMidColor] = useState<string>(null);
  const [ready, setReady] = useState<boolean>(false);
  const [priority, setPriority] = useState<boolean>(false);
  const [version, setVersion] = useState(1);
  // --- Keys 8 and 9: set 8-bit colors only, or any 9-bit one. Switching changes no entry.
  const [use8Bit, setUse8Bit] = useState(false);

  const [editStack, setEditStack] = useState<EditInfo[]>([]);
  const [editStackIndex, setEditStackIndex] = useState<number>(-1);

  // --- Refresht the UI contents
  const refreshContents = () => {
    if (selectedIndex !== undefined) {
      const colorCode = palette[selectedIndex];
      setSelectedColor(getCssStringForPaletteCode(colorCode));
      setSelectedR((colorCode >> 5) & 0x07);
      setSelectedG((colorCode >> 2) & 0x07);
      setSelectedB(((colorCode & 0x03) << 1) | ((colorCode & 0x100) >> 8));
      setPriority(!!(colorCode & 0x8000));
      setMidColor(
        selectedIndex !== null ? inkForSwatch(palette[selectedIndex]) : "transparent"
      );
    } else {
      setSelectedColor(null);
      setSelectedR(null);
      setSelectedG(null);
      setSelectedB(null);
      setMidColor(null);
      setPriority(null);
    }
    setReady(true);
  };

  // --- Set the initial UI state
  useInitialize(() => {
    refreshContents();
    setTransparencyIndex(initialTransparencyIndex);
  });

  // --- Refresh the UI when the selected index changes
  useEffect(() => {
    refreshContents();
  }, [version, selectedIndex, palette, transparencyIndex]);

  // --- Add an edit step to the stack; the undone steps above the current one can no longer be redone
  const pushEdit = (edit: EditInfo) => {
    const steps = [...editStack.slice(0, editStackIndex + 1), edit];
    setEditStack(steps);
    setEditStackIndex(steps.length - 1);
  };

  // --- Update the color value of the selected index
  const updateColorValue = (r: number, g: number, blue: number, priority: boolean) => {
    const oldColorValue = palette[selectedIndex];
    const b = use8Bit ? toBlueLevel8(blue) : blue;
    storeColorValue(oldColorValue, encodeColor(r, g, b, priority));
  };

  // --- Toggle the priority of the selected index; its color stays, a 9-bit one in 8-bit mode included
  const togglePriority = () => {
    setPriority(!priority);
    storeColorValue(
      palette[selectedIndex],
      encodeColor(selectedR, selectedG, selectedB, !priority)
    );
  };

  const storeColorValue = (oldColorValue: number, colorValue: number) => {
    palette[selectedIndex] = colorValue;
    setVersion(version + 1);

    if (oldColorValue === colorValue) {
      return;
    }
    pushEdit({
      type: "color",
      index: selectedIndex,
      oldValue: oldColorValue,
      newValue: colorValue
    });
    onUpdated?.(palette, transparencyIndex);
  };

  const updateTransparencyIndex = (index: number | null) => {
    if (index === transparencyIndex) {
      return;
    }

    pushEdit({ type: "transparency", index, oldValue: transparencyIndex, newValue: index });
    setTransparencyIndex(index);
    onUpdated?.(palette, index);
  };

  // --- Implement Undo operation
  const undo = () => {
    if (editStackIndex < 0) {
      return;
    }
    const edit = editStack[editStackIndex];
    if (edit.type === "transparency") {
      setTransparencyIndex(edit.oldValue);
    } else {
      palette[edit.index] = edit.oldValue;
    }
    setEditStackIndex(editStackIndex - 1);
    setSelectedIndex(edit.index);
    setVersion(version + 1);
    // --- The restored value goes to the file, as the edit did
    onUpdated?.(palette, edit.type === "transparency" ? edit.oldValue : transparencyIndex);
  };

  // --- Implement Redo operation
  const redo = () => {
    if (editStackIndex >= editStack.length - 1) {
      return;
    }
    const edit = editStack[editStackIndex + 1];
    if (edit.type === "transparency") {
      setTransparencyIndex(edit.newValue);
    } else {
      palette[edit.index] = edit.newValue;
    }
    setEditStackIndex(editStackIndex + 1);
    setSelectedIndex(edit.index);
    setVersion(version + 1);
    // --- The restored value goes to the file, as the edit did
    onUpdated?.(palette, edit.type === "transparency" ? edit.newValue : transparencyIndex);
  };

  // --- Handle common keys
  const handleCommonKeys = (key: string) => {
    switch (key) {
      case "Digit8":
      case "Numpad8":
        setUse8Bit(true);
        break;
      case "Digit9":
      case "Numpad9":
        setUse8Bit(false);
        break;
      case "KeyT":
        if (allowTransparencySelection && selectedIndex !== undefined) {
          updateTransparencyIndex(selectedIndex);
        }
        break;
      case "KeyC":
        if (allowTransparencySelection) {
          updateTransparencyIndex(null);
        }
        break;
    }
  };

  const blueLevels = use8Bit ? blueLevels8 : levels9;
  // --- In 8-bit mode the scale marks the level the entry gets when it is changed
  const shownBlue =
    use8Bit && typeof selectedB === "number" ? toBlueLevel8(selectedB) : selectedB;

  return ready ? (
    <>
      <Row>
        <KeyHandler xclass={styles.headerRow} onKey={handleCommonKeys} autofocus={true}>
          <SmallIconButton
            iconName="undo"
            title={t("panels.next.palette.undo")}
            enable={editStackIndex >= 0}
            clicked={async () => {
              undo();
            }}
          />
          <SmallIconButton
            iconName="redo"
            title={t("panels.next.palette.redo")}
            enable={editStackIndex < editStack.length - 1}
            clicked={async () => {
              redo();
            }}
          />
          <ToolbarSeparator small={true} />
          {allowTransparencySelection && (
            <>
              <ToolbarSeparator small={true} />
              {/* --- A readout in the toolbar: the data hierarchy's label and value, no row of its own */}
              <span className={styles.readout}>
                <DataLabel text={t("panels.next.palette.transparencyColor")} />
                <DataValue
                  text={
                    typeof transparencyIndex === "number"
                      ? `$${toHexa2(transparencyIndex)} (${transparencyIndex})`
                      : t("panels.next.palette.none")
                  }
                />
              </span>
            </>
          )}
        </KeyHandler>
      </Row>
      {/* --- No `Panel` here: the file panel around the editor scrolls. A second, full-height one below
             the toolbar overflowed it by the toolbar's height, so its scrollbar never went away */}
      <div className={styles.editorPanel}>
        <div className={styles.editorArea}>
          <Row>
            <div className={styles.colorBar} style={{ backgroundColor: selectedColor }}>
              {selectedIndex != undefined && (
                <span style={{ color: midColor }}>{t("panels.next.palette.color", {
                  hex: toHexa2(selectedIndex),
                  index: selectedIndex.toString(10)
                })}</span>
              )}
              {selectedIndex == undefined && <Label text={t("panels.next.palette.noColor")} />}
            </div>
          </Row>
          <Row xclass={styles.colorRow}>
            <ColorScale
              level={selectedR}
              onLevelChanged={(level) => {
                setSelectedR(level);
                updateColorValue(level, selectedG, selectedB, priority);
              }}
              onOtherKey={handleCommonKeys}
            >
              <div
                className={classnames(styles.colorScaleLabel, styles.colorScaleLabelRed)}
              >
                {t("panels.next.palette.red")}
              </div>
              {levels9.map((level) => (
                <ColorItem
                  key={level}
                  component="R"
                  level={level}
                  allowSelection={selectedIndex !== undefined}
                  selected={selectedR === level}
                  onSelected={() => updateColorValue(level, selectedG, selectedB, priority)}
                />
              ))}
            </ColorScale>
            <ColorScale
              level={selectedG}
              onLevelChanged={(level) => {
                setSelectedG(level);
                updateColorValue(selectedR, level, selectedB, priority);
              }}
              onOtherKey={handleCommonKeys}
            >
              <div
                className={classnames(styles.colorScaleLabel, styles.colorScaleLabelGreen)}
              >
                {t("panels.next.palette.green")}
              </div>
              {levels9.map((level) => (
                <ColorItem
                  key={level}
                  component="G"
                  level={level}
                  allowSelection={selectedIndex !== undefined}
                  selected={selectedG === level}
                  onSelected={() => updateColorValue(selectedR, level, selectedB, priority)}
                />
              ))}
            </ColorScale>
            <ColorScale
              level={shownBlue}
              levels={blueLevels}
              onLevelChanged={(level) => {
                setSelectedB(level);
                updateColorValue(selectedR, selectedG, level, priority);
              }}
              onOtherKey={handleCommonKeys}
            >
              <div
                className={classnames(styles.colorScaleLabel, styles.colorScaleLabelBlue)}
              >
                {t("panels.next.palette.blue")}
              </div>
              {blueLevels.map((level) => (
                <ColorItem
                  key={level}
                  component="B"
                  level={level}
                  allowSelection={selectedIndex !== undefined}
                  selected={shownBlue === level}
                  onSelected={() => updateColorValue(selectedR, selectedG, level, priority)}
                />
              ))}
            </ColorScale>
          </Row>
          <Column xclass={styles.trIndex}>
            <Facts labelWidth={HELP_LABEL_WIDTH}>
            <Fact label={t("panels.next.palette.help.clickPalette")}>{t("panels.next.palette.help.selectColor")}</Fact>
            <Fact label={t("panels.next.palette.help.clickChannel")}>{t("panels.next.palette.help.selectChannel")}</Fact>
            <Fact label={t("panels.next.palette.help.arrows")}>{t("panels.next.palette.help.changeSelection")}</Fact>
            <Fact label={t("panels.next.palette.help.key8")}>{t("panels.next.palette.help.use8bit")}</Fact>
            <Fact label={t("panels.next.palette.help.key9")}>{t("panels.next.palette.help.use9bit")}</Fact>
            <Fact label={t("panels.next.palette.help.spaceEnter")}>{t("panels.next.palette.help.togglePriority")}</Fact>
            {allowTransparencySelection && (
              <Fact label={t("panels.next.palette.help.keyTC")}>{t("panels.next.palette.help.setResetTransparency")}</Fact>
            )}
            <Fact label={t("panels.next.palette.help.shiftTab")}>{t("panels.next.palette.help.moveFocus")}</Fact>
            </Facts>
          </Column>
        </div>
        <NextPaletteViewer
          palette={palette}
          /* 2.2ch + 16*29 = 477px, i.e. the 480px `Column` this panel used to reserve. */
          cellSize={29}
          transparencyIndex={transparencyIndex}
          usePriority={true}
          allowSelection={true}
          onSelection={(index) => {
            setSelectedIndex(index);
            onChange?.(index);
          }}
          onPriority={togglePriority}
          selectedIndex={selectedIndex}
          onOtherKey={handleCommonKeys}
        />
      </div>
    </>
  ) : null;
};

type ColorScaleProps = {
  children: React.ReactNode;
  level?: number;
  /** The levels the scale shows, which the arrow keys step through */
  levels?: number[];
  onOtherKey?: (key: string) => void;
  onLevelChanged: (level: number) => void;
};

const ColorScale = ({
  children,
  level,
  levels = levels9,
  onOtherKey,
  onLevelChanged
}: ColorScaleProps) => {
  const step = (by: number) =>
    levels[(levels.indexOf(level) + by + levels.length) % levels.length];
  return (
    <KeyHandler
      xclass={styles.colorScale}
      onKey={(key) => {
        switch (key) {
          case "ArrowUp":
            if (typeof level === "number") {
              onLevelChanged(step(-1));
            }
            break;
          case "ArrowDown":
            if (typeof level === "number") {
              onLevelChanged(step(1));
            }
            break;
          default:
            onOtherKey?.(key);
            break;
        }
      }}
    >
      {children}
    </KeyHandler>
  );
};

type ColorItemProps = {
  component: "R" | "G" | "B";
  level: number;
  selected?: boolean;
  allowSelection: boolean;
  onSelected?: () => void;
};

const ColorItem = ({ component, level, selected, allowSelection, onSelected }: ColorItemProps) => {
  const colorValue =
    component === "R"
      ? level << 5
      : component === "G"
        ? level << 2
        : (level >> 1) | ((level & 0x01) << 8);

  const color = getCssStringForPaletteCode(colorValue);
  const midColor = inkForSwatch(colorValue);
  return (
    <div
      className={classnames(styles.colorItem, {
        [styles.allowSelect]: allowSelection
      })}
      style={{
        borderColor: selected ? "var(--color-text-hilite)" : undefined
      }}
      onClick={() => {
        if (allowSelection) {
          onSelected?.();
        }
      }}
    >
      <div className={styles.colorTag} style={{ backgroundColor: color }}>
        <span style={{ color: midColor }}>{level}</span>
      </div>
    </div>
  );
};

/** A palette entry in the register layout (`@emu/machines/zxNext/palette`), from its 0..7 levels */
const encodeColor = (r: number, g: number, b: number, priority: boolean): number =>
  (priority ? 0x8000 : 0x0000) | (r << 5) | (g << 2) | ((b >> 1) & 0x03) | ((b & 0x01) << 8);

// --- Represents an edit step
type EditInfo = {
  type: "color" | "transparency";
  index: number;
  oldValue?: number;
  newValue?: number;
};
