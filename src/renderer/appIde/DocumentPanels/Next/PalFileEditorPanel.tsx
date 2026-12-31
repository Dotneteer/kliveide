import { DocumentProps } from "@renderer/features/documents/DocumentsContainer";
import {
  GenericFileContext,
  GenericFilePanel
} from "../helpers/GenericFilePanel";
import { BinaryReader } from "@common/utils/BinaryReader";
import { PaletteEditor } from "./PaletteEditor";
import { createElement } from "react";
import { BinaryWriter } from "@common/utils/BinaryWriter";
import { NPL_EDITOR, NXP_EDITOR } from "@state/common-ids";
import { t } from "@common/i18n/i18n";
import { parseNxpFile, type NxpVariant } from "@common/zxnext/nxpFile";
import { NxpPaletteBar, NxpPaletteView } from "./NxpPaletteView";

type PalFileViewState = {
  scrollPosition?: number;
  selectedIndex?: number;
  /** The session (`SESSION`) in which editing this `.nxp` file was allowed */
  editingSession?: number;
};

/**
 * Identifies this run of the window. The workspace saves view states with the project, and an `.nxp` file
 * opens read-only: a choice to edit survives switching tabs, but not a restart.
 */
const SESSION = performance.timeOrigin;

const PalFileEditorPanel = ({
  document,
  contents,
  viewState
}: DocumentProps) => {
  const validRenderer: (
    context: GenericFileContext<PalFileContents, PalFileViewState>
  ) => JSX.Element = context => {
    const variant = context.fileInfo?.nxpVariant;
    // --- `savePalFileContents` writes 512 bytes, so the short `.nxp` variants never reach the editor
    const editing = variant === "full" && context.viewState?.editingSession === SESSION;
    const setEditing = (value: boolean) =>
      context.changeViewState(vs => (vs.editingSession = value ? SESSION : undefined));
    if (variant && !editing) {
      return (
        <NxpPaletteView
          palette={context.fileInfo.palette}
          variant={variant}
          onEditingChange={setEditing}
        />
      );
    }
    const editor = (
      <PaletteEditor
        palette={context.fileInfo?.palette}
        initialTransparencyIndex={context.fileInfo?.transparencyIndex}
        /*
         * `.npl` files carry a transparency index; `.pal` files do not.
         *
         * This asked `document.id.endsWith(".npl")` — a string-sniff on the document *id*, which is
         * a path and need not end in the extension at all. The registry already draws this
         * distinction: `PAL_EDITOR` and `NPL_EDITOR` are two entries pointing at one factory
         * (`registry.ts`), and the id it chose arrives here as `document.type`. Ask the field that
         * was set on purpose.
         */
        allowTransparencySelection={document.type === NPL_EDITOR}
        initialIndex={context.viewState?.selectedIndex}
        onChange={index =>
          context.changeViewState(vs => (vs.selectedIndex = index))
        }
        onUpdated={async (palette, transparencyIndex) => {
          await context.saveToFile(savePalFileContents(palette, transparencyIndex));
        }}
      />
    );
    return editing ? (
      <>
        <NxpPaletteBar variant={variant} editing={true} onEditingChange={setEditing} />
        {editor}
      </>
    ) : (
      editor
    );
  };
  return createElement(
    GenericFilePanel<PalFileContents, PalFileViewState>,
    {
      document,
      contents,
      viewState,
      fileLoader: document.type === NXP_EDITOR ? loadNxpFileContents : loadPalFileContents,
      validRenderer
    }
  );
};

export const createPalFileEditorPanel = ({
  document,
  contents,
  viewState
}: DocumentProps) => {
  return (
    <PalFileEditorPanel
      document={document}
      contents={contents}
      viewState={viewState}
      apiLoaded={() => {}}
    />
  );
};

function loadPalFileContents (contents: Uint8Array): {
  fileInfo?: PalFileContents;
  error?: string;
} {
  const palette = [];
  let transparencyIndex: number | undefined;
  const reader = new BinaryReader(contents);
  try {
    for (let i = 0; i < 256; i++) {
      palette.push(reader.readUint16());
    }
    if (!reader.eof) {
      transparencyIndex = reader.readByte();
    }
  } catch (err) {
    return { error: err.message };
  }
  return { fileInfo: { palette, transparencyIndex } };
}

function loadNxpFileContents (contents: Uint8Array): {
  fileInfo?: PalFileContents;
  error?: string;
} {
  const file = parseNxpFile(contents);
  if (!file) {
    return { error: t("panels.next.palette.nxpWrongSize", { size: contents.length }) };
  }
  return { fileInfo: { palette: file.palette, nxpVariant: file.variant } };
}

function savePalFileContents (palette: number[], transparencyIndex?: number): Uint8Array {
  const writer = new BinaryWriter();
  for (let i = 0; i < 256; i++) {
    writer.writeUint16(palette[i]);
  }
  if (transparencyIndex !== undefined && transparencyIndex !== null) {
    writer.writeByte(transparencyIndex);
  }
  return new Uint8Array(writer.buffer);
}

type PalFileContents = {
  palette: number[];
  transparencyIndex?: number;
  /** Set for `.nxp` files only */
  nxpVariant?: NxpVariant;
};
