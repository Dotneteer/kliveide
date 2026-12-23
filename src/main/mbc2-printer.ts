import fs from "node:fs";
import path from "node:path";

import { getKliveHomeBase } from "@main/portable";
import { KLIVE_HOME_FOLDER } from "@main/settings";

/** What the Z80-MBC2's printer adapter prints goes here, in the folder of Klive's exports */
export const MBC2_PRINTER_FILE = "mbc2-printer.txt";

export function mbc2PrinterPath(): string {
  return path.join(getKliveHomeBase(), KLIVE_HOME_FOLDER, "KliveExports", MBC2_PRINTER_FILE);
}

/** The bytes as the machine sent them, after what is there: a printer never takes paper back. Nothing at all makes the file */
export function appendMbc2Printed(data: Uint8Array): void {
  const file = mbc2PrinterPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, data);
}
