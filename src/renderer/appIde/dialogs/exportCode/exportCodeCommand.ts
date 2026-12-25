import { getNodeExtension, getNodeName } from "@renderer/appIde/project/project-paths";

export type ExportCodeCommandOptions = {
  formatId: string;
  exportFolder: string;
  exportName: string;
  programName: string;
  borderId: string;
  startBlock: boolean;
  addPause: boolean;
  singleBlock: boolean;
  startAddress: string;
  addClear: boolean;
  screenFilename: string;
  romBank?: string;
};

export function buildExportCodeCommand(options: ExportCodeCommandOptions) {
  // --- The C64's tape (`c64tap`) is a .tap and `expc -f tap` on a C64 build; the RC2014's ROM image is a .bin
  const format = options.formatId === "c64tap" ? "tap" : options.formatId === "rc2014bin" ? "bin" : options.formatId;
  let filename = options.exportName;
  const exportExt = getNodeExtension(filename);
  if (!exportExt || exportExt === ".") filename += `.${format}`;
  const fullFilename = (options.exportFolder ? `${options.exportFolder}/${filename}` : filename)
    .replaceAll("\\", "/");
  // --- A ZX80/ZX81 program file has none of the Spectrum's tape and loader options
  if (options.formatId === "p" || options.formatId === "o") {
    const autoRun = options.formatId === "p" && options.startBlock ? " -as" : "";
    return { command: `expc "${fullFilename}" -f ${options.formatId}${autoRun}`, fullFilename };
  }
  // --- An RC2014 ROM image has no name inside, only its bank
  if (options.formatId === "rc2014bin") {
    return { command: `expc "${fullFilename}" -f bin -bank ${options.romBank || "0"}`, fullFilename };
  }
  const programName = options.programName || getNodeName(options.exportName);
  // --- An HT-1080Z .cmd or .cas (a TVC .cas, an Enterprise .com, a SAM .mgt or .bin, a C64 .prg, .d64, .tap, .crt or .lbl):
  // --- the program name is the module's name, nothing else applies
  if (["cmd", "cas", "com", "mgt", "bin", "prg", "d64", "c64tap", "crt", "lbl"].includes(options.formatId)) {
    return { command: `expc "${fullFilename}" -n ${programName} -f ${format}`, fullFilename };
  }
  const command = `expc "${fullFilename}" -n ${programName} -f ${options.formatId}${
    options.startBlock ? " -as" : ""
  }${options.addPause ? " -p" : ""}${
    options.borderId !== "none" ? ` -b ${options.borderId}` : ""
  }${options.singleBlock ? " -sb" : ""}${
    options.startAddress ? ` -addr ${options.startAddress}` : ""
  }${options.addClear ? " -c" : ""}${
    options.screenFilename ? ` -scr "${options.screenFilename.replaceAll("\\", "/")}"` : ""}`;
  return { command, fullFilename };
}
