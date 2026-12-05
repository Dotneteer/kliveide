/*
 * VICE label files (`dev/plans/commodore/IDE_INTEGRATION.md` §3 and step 7o, D-7.18): the de-facto exchange format of
 * the 6502 tools. ld65 writes one with `-Ln`, VICE's monitor loads it with `ll`. One label per line:
 *
 *   al C:0801 .start        (VICE's own form: the memory space, the address, the name after a dot)
 *   al 000801 .start        (ld65's form: six hex digits, no memory space)
 *
 * Other monitor commands in the file are skipped; a name without its dot is read as it stands.
 */

export type ViceLabel = { address: number; name: string };

const LABEL_LINE = /^\s*(?:al|add_label)\s+(?:([A-Za-z0-9]+):)?([0-9A-Fa-f]+)\s+\.?(\S+)\s*$/;

/** The labels of a VICE label file, in file order (a name may repeat with another address) */
export function readViceLabels(text: string): ViceLabel[] {
  const labels: ViceLabel[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = LABEL_LINE.exec(line);
    if (!match) continue;
    // --- Only the computer's own memory (C:, or no space given)
    if (match[1] && match[1].toUpperCase() !== "C") continue;
    labels.push({ address: parseInt(match[2], 16) & 0xffff, name: match[3] });
  }
  return labels;
}

/** A VICE label file in VICE's own form (`al C:xxxx .name`), sorted by address, then by name */
export function writeViceLabels(labels: readonly ViceLabel[]): string {
  return labels
    .slice()
    .sort((a, b) => a.address - b.address || a.name.localeCompare(b.name))
    .map((l) => `al C:${(l.address & 0xffff).toString(16).toUpperCase().padStart(4, "0")} .${l.name}\n`)
    .join("");
}
