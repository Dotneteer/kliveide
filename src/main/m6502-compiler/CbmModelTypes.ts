/**
 * The models the Klive 6502 assembler's `.model` pragma names (`dev/plans/commodore/IDE_INTEGRATION.md`
 * §3): the Commodore machines of the Commodore plan. The IDs start at 101 so that an `AssemblerOutput`'s
 * `modelType` never reads as one of the Z80 assembler's `SpectrumModelType` values.
 */
export const enum CbmModelType {
  C64 = 101,
  Vic20 = 102,
  C264 = 103,
  C128 = 104
}

/** The model names `.model` accepts (case-insensitive), by ID */
export const CbmModelTypes: Record<number, string> = {
  [CbmModelType.C64]: "C64",
  [CbmModelType.Vic20]: "VIC20",
  [CbmModelType.C264]: "C264",
  [CbmModelType.C128]: "C128"
};

/**
 * The model ID of a `.model` name
 * @param name Model name, in any case
 */
export function findCbmModelTypeByName(name: string): number | undefined {
  const upper = name.toUpperCase();
  const entry = Object.entries(CbmModelTypes).find(([, modelName]) => modelName === upper);
  return entry ? Number(entry[0]) : undefined;
}

/**
 * The default code address of a model: the start of BASIC, where a PRG file loads (and where a BASIC
 * stub with a `SYS` line goes). The C64's is the default of a source with no model.
 * @param modelType Model ID
 */
export function cbmDefaultStartAddress(modelType: number | undefined): number {
  switch (modelType) {
    case CbmModelType.Vic20:
    case CbmModelType.C264:
      return 0x1001;
    case CbmModelType.C128:
      return 0x1c01;
    default:
      return 0x0801;
  }
}
