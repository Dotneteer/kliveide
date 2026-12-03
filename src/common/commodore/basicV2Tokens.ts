/*
 * Commodore BASIC V2's keywords (`dev/plans/commodore/IDE_INTEGRATION.md` step 7h): the tokens 80h-CBh in the
 * order of the BASIC ROM's own keyword table, which `test/c64-hw/basic-listing.test.ts` reads from the bundled
 * ROM and compares with this list. ↑ (the power operator, AEh) is PETSCII 5Eh. FFh is π, a character, not a
 * keyword. Keywords are BASIC's own words and never translated.
 */
export const BASIC_V2_KEYWORDS: readonly string[] = [
  "END", "FOR", "NEXT", "DATA", "INPUT#", "INPUT", "DIM", "READ",
  "LET", "GOTO", "RUN", "IF", "RESTORE", "GOSUB", "RETURN", "REM",
  "STOP", "ON", "WAIT", "LOAD", "SAVE", "VERIFY", "DEF", "POKE",
  "PRINT#", "PRINT", "CONT", "LIST", "CLR", "CMD", "SYS", "OPEN",
  "CLOSE", "GET", "NEW", "TAB(", "TO", "FN", "SPC(", "THEN",
  "NOT", "STEP", "+", "-", "*", "/", "↑", "AND",
  "OR", ">", "=", "<", "SGN", "INT", "ABS", "USR",
  "FRE", "POS", "SQR", "RND", "LOG", "EXP", "COS", "SIN",
  "TAN", "ATN", "PEEK", "LEN", "STR$", "VAL", "ASC", "CHR$",
  "LEFT$", "RIGHT$", "MID$", "GO"
];

/** The first token */
export const BASIC_V2_FIRST_TOKEN = 0x80;

/** A token's keyword, or undefined for a byte that is not one (CCh-FFh) */
export function basicV2Keyword(code: number): string | undefined {
  return code >= BASIC_V2_FIRST_TOKEN ? BASIC_V2_KEYWORDS[code - BASIC_V2_FIRST_TOKEN] : undefined;
}
