import { CharDescriptor } from "./info-types";

export const ZxSpectrumChars: Record<number, CharDescriptor> = {
  0x00: { c: "ctrl" },
  0x01: { c: "ctrl" },
  0x02: { c: "ctrl" },
  0x03: { c: "ctrl" },
  0x04: { c: "ctrl" },
  0x05: { c: "ctrl" },
  0x06: { c: "ctrl", t: "(tab)" },
  0x07: { c: "ctrl" },
  0x08: { c: "ctrl", t: "(left)" },
  0x09: { c: "ctrl", t: "(right)" },
  0x0a: { c: "ctrl" },
  0x0b: { c: "ctrl" },
  0x0c: { c: "ctrl" },
  0x0d: { c: "ctrl", t: "(cr)" },
  0x0e: { c: "ctrl" },
  0x0f: { c: "ctrl" },

  0x10: { c: "pr", t: "(ink)" },
  0x11: { c: "pr", t: "(paper)" },
  0x12: { c: "pr", t: "(flash)" },
  0x13: { c: "pr", t: "(bright)" },
  0x14: { c: "pr", t: "(inverse)" },
  0x15: { c: "pr", t: "(over)" },
  0x16: { c: "pr", t: "(at)" },
  0x17: { c: "pr", t: "(tab)" },
  0x18: { c: "ctrl" },
  0x19: { c: "ctrl" },
  0x1a: { c: "ctrl" },
  0x1b: { c: "ctrl" },
  0x1c: { c: "ctrl" },
  0x1d: { c: "ctrl" },
  0x1e: { c: "ctrl" },
  0x1f: { c: "ctrl" },

  0x20: { v: "\xa0", t: "(space)" },
  0x21: { v: "!" },
  0x22: { v: "\"" },
  0x23: { v: "#" },
  0x24: { v: "$" },
  0x25: { v: "%" },
  0x26: { v: "&" },
  0x27: { v: "'" },
  0x28: { v: "(" },
  0x29: { v: ")" },
  0x2a: { v: "*" },
  0x2b: { v: "+" },
  0x2c: { v: "," },
  0x2d: { v: "-" },
  0x2e: { v: ".", t: "(dot)" },
  0x2f: { v: "/" },

  0x30: { v: "0" },
  0x31: { v: "1" },
  0x32: { v: "2" },
  0x33: { v: "3" },
  0x34: { v: "4" },
  0x35: { v: "5" },
  0x36: { v: "6" },
  0x37: { v: "7" },
  0x38: { v: "8" },
  0x39: { v: "9" },
  0x3a: { v: ":" },
  0x3b: { v: ";" },
  0x3c: { v: "<" },
  0x3d: { v: "=" },
  0x3e: { v: ">" },
  0x3f: { v: "?" },

  0x40: { v: "@" },
  0x41: { v: "A" },
  0x42: { v: "B" },
  0x43: { v: "C" },
  0x44: { v: "D" },
  0x45: { v: "E" },
  0x46: { v: "F" },
  0x47: { v: "G" },
  0x48: { v: "H" },
  0x49: { v: "I" },
  0x4a: { v: "J" },
  0x4b: { v: "K" },
  0x4c: { v: "L" },
  0x4d: { v: "M" },
  0x4e: { v: "N" },
  0x4f: { v: "O" },

  0x50: { v: "P" },
  0x51: { v: "Q" },
  0x52: { v: "R" },
  0x53: { v: "S" },
  0x54: { v: "T" },
  0x55: { v: "U" },
  0x56: { v: "V" },
  0x57: { v: "W" },
  0x58: { v: "X" },
  0x59: { v: "Y" },
  0x5a: { v: "Z" },
  0x5b: { v: "[" },
  0x5c: { v: "\\" },
  0x5d: { v: "]" },
  0x5e: { v: "^" },
  0x5f: { v: "_" },

  0x60: { v: "£" },
  0x61: { v: "a" },
  0x62: { v: "b" },
  0x63: { v: "c" },
  0x64: { v: "d" },
  0x65: { v: "e" },
  0x66: { v: "f" },
  0x67: { v: "g" },
  0x68: { v: "h" },
  0x69: { v: "i" },
  0x6a: { v: "j" },
  0x6b: { v: "k" },
  0x6c: { v: "l" },
  0x6d: { v: "m" },
  0x6e: { v: "n" },
  0x6f: { v: "o" },

  0x70: { v: "p" },
  0x71: { v: "q" },
  0x72: { v: "r" },
  0x73: { v: "s" },
  0x74: { v: "t" },
  0x75: { v: "u" },
  0x76: { v: "v" },
  0x77: { v: "w" },
  0x78: { v: "x" },
  0x79: { v: "y" },
  0x7a: { v: "z" },
  0x7b: { v: "{" },
  0x7c: { v: "|" },
  0x7d: { v: "}" },
  0x7e: { v: "~" },
  0x7f: { v: ".", t:"(copyright)" },

  0x80: { c: "graph" },
  0x81: { c: "graph" },
  0x82: { c: "graph" },
  0x83: { c: "graph" },
  0x84: { c: "graph" },
  0x85: { c: "graph" },
  0x86: { c: "graph" },
  0x87: { c: "graph" },
  0x88: { c: "graph" },
  0x89: { c: "graph" },
  0x8a: { c: "graph" },
  0x8b: { c: "graph" },
  0x8c: { c: "graph" },
  0x8d: { c: "graph" },
  0x8e: { c: "graph" },
  0x8f: { c: "graph" },

  0x90: { v: "A", c: "udg", t: "(UDG A)" },
  0x91: { v: "B", c: "udg", t: "(UDG B)" },
  0x92: { v: "C", c: "udg", t: "(UDG C)" },
  0x93: { v: "D", c: "udg", t: "(UDG D)" },
  0x94: { v: "E", c: "udg", t: "(UDG E)" },
  0x95: { v: "F", c: "udg", t: "(UDG F)" },
  0x96: { v: "G", c: "udg", t: "(UDG G)" },
  0x97: { v: "H", c: "udg", t: "(UDG H)" },
  0x98: { v: "I", c: "udg", t: "(UDG I)" },
  0x99: { v: "J", c: "udg", t: "(UDG J)" },
  0x9a: { v: "K", c: "udg", t: "(UDG K)" },
  0x9b: { v: "L", c: "udg", t: "(UDG L)" },
  0x9c: { v: "M", c: "udg", t: "(UDG M)" },
  0x9d: { v: "N", c: "udg", t: "(UDG N)" },
  0x9e: { v: "O", c: "udg", t: "(UDG O)" },
  0x9f: { v: "P", c: "udg", t: "(UDG P)" },

  0xa0: { v: "Q", c: "udg", t: "(UDG Q)" },
  0xa1: { v: "R", c: "udg", t: "(UDG R)" },
  0xa2: { v: "S", c: "udg", t: "(UDG S)" },
  0xa3: { v: "T", c: "udg", t: "(UDG T)" },
  0xa4: { v: "U", c: "udg", t: "(UDG U)" },
  0xa5: { c: "token", t: "RND" },
  0xa6: { c: "token", t: "INKEY$" },
  0xa7: { c: "token", t: "PI" },
  0xa8: { c: "token", t: "FN" },
  0xa9: { c: "token", t: "POINT" },
  0xaa: { c: "token", t: "SCREEN$" },
  0xab: { c: "token", t: "ATTR" },
  0xac: { c: "token", t: "AT" },
  0xad: { c: "token", t: "TAB" },
  0xae: { c: "token", t: "VAL$" },
  0xaf: { c: "token", t: "CODE" },

  0xb0: { c: "token", t: "VAL" },
  0xb1: { c: "token", t: "LEN" },
  0xb2: { c: "token", t: "SIN" },
  0xb3: { c: "token", t: "COS" },
  0xb4: { c: "token", t: "TAN" },
  0xb5: { c: "token", t: "ASN" },
  0xb6: { c: "token", t: "ACS" },
  0xb7: { c: "token", t: "ATN" },
  0xb8: { c: "token", t: "LN" },
  0xb9: { c: "token", t: "EXP" },
  0xba: { c: "token", t: "INT" },
  0xbb: { c: "token", t: "SQR" },
  0xbc: { c: "token", t: "SGN" },
  0xbd: { c: "token", t: "ABS" },
  0xbe: { c: "token", t: "PEEK" },
  0xbf: { c: "token", t: "IN" },

  0xc0: { c: "token", t: "USR" },
  0xc1: { c: "token", t: "STR$" },
  0xc2: { c: "token", t: "CHR$" },
  0xc3: { c: "token", t: "NOT" },
  0xc4: { c: "token", t: "BIN" },
  0xc5: { c: "token", t: "OR" },
  0xc6: { c: "token", t: "AND" },
  0xc7: { c: "token", t: "<=" },
  0xc8: { c: "token", t: ">=" },
  0xc9: { c: "token", t: "<>" },
  0xca: { c: "token", t: "LINE" },
  0xcb: { c: "token", t: "THEN" },
  0xcc: { c: "token", t: "TO" },
  0xcd: { c: "token", t: "STEP" },
  0xce: { c: "token", t: "DEF FN" },
  0xcf: { c: "token", t: "CAT" },

  0xd0: { c: "token", t: "FORMAT" },
  0xd1: { c: "token", t: "MOVE" },
  0xd2: { c: "token", t: "ERASE" },
  0xd3: { c: "token", t: "OPEN #" },
  0xd4: { c: "token", t: "CLOSE #" },
  0xd5: { c: "token", t: "MERGE" },
  0xd6: { c: "token", t: "VERIFY" },
  0xd7: { c: "token", t: "BEEP" },
  0xd8: { c: "token", t: "CIRCLE" },
  0xd9: { c: "token", t: "INK" },
  0xda: { c: "token", t: "PAPER" },
  0xdb: { c: "token", t: "FLASH" },
  0xdc: { c: "token", t: "BRIGHT" },
  0xdd: { c: "token", t: "INVERSE" },
  0xde: { c: "token", t: "OVER" },
  0xdf: { c: "token", t: "OUT" },

  0xe0: { c: "token", t: "LPRINT" },
  0xe1: { c: "token", t: "LLIST" },
  0xe2: { c: "token", t: "STOP" },
  0xe3: { c: "token", t: "READ" },
  0xe4: { c: "token", t: "DATA" },
  0xe5: { c: "token", t: "RESTORE" },
  0xe6: { c: "token", t: "NEW" },
  0xe7: { c: "token", t: "BORDER" },
  0xe8: { c: "token", t: "CONTINUE" },
  0xe9: { c: "token", t: "DIM" },
  0xea: { c: "token", t: "REM" },
  0xeb: { c: "token", t: "FOR" },
  0xec: { c: "token", t: "GO TO" },
  0xed: { c: "token", t: "GO SUB" },
  0xee: { c: "token", t: "INPUT" },
  0xef: { c: "token", t: "LOAD" },

  0xf0: { c: "token", t: "LIST" },
  0xf1: { c: "token", t: "LET" },
  0xf2: { c: "token", t: "PAUSE" },
  0xf3: { c: "token", t: "NEXT" },
  0xf4: { c: "token", t: "POKE" },
  0xf5: { c: "token", t: "PRINT" },
  0xf6: { c: "token", t: "PLOT" },
  0xf7: { c: "token", t: "RUN" },
  0xf8: { c: "token", t: "SAVE" },
  0xf9: { c: "token", t: "RANDOMIZE" },
  0xfa: { c: "token", t: "IF" },
  0xfb: { c: "token", t: "CLS" },
  0xfc: { c: "token", t: "DRAW" },
  0xfd: { c: "token", t: "CLEAR" },
  0xfe: { c: "token", t: "RETURN" },
  0xff: { c: "token", t: "COPY" },
};

export const ZxNextChars: Record<number, CharDescriptor> = {
  0x00: { c: "ctrl" },
  0x01: { c: "ctrl" },
  0x02: { c: "ctrl" },
  0x03: { c: "ctrl" },
  0x04: { c: "ctrl" },
  0x05: { c: "ctrl" },
  0x06: { c: "ctrl", t: "(tab)" },
  0x07: { c: "ctrl" },
  0x08: { c: "ctrl", t: "(left)" },
  0x09: { c: "ctrl", t: "(right)" },
  0x0a: { c: "ctrl" },
  0x0b: { c: "ctrl" },
  0x0c: { c: "ctrl" },
  0x0d: { c: "ctrl", t: "(cr)" },
  0x0e: { c: "ctrl" },
  0x0f: { c: "ctrl" },

  0x10: { c: "pr", t: "(ink)" },
  0x11: { c: "pr", t: "(paper)" },
  0x12: { c: "pr", t: "(flash)" },
  0x13: { c: "pr", t: "(bright)" },
  0x14: { c: "pr", t: "(inverse)" },
  0x15: { c: "pr", t: "(over)" },
  0x16: { c: "pr", t: "(at)" },
  0x17: { c: "pr", t: "(tab)" },
  0x18: { c: "ctrl" },
  0x19: { c: "ctrl" },
  0x1a: { c: "ctrl" },
  0x1b: { c: "ctrl" },
  0x1c: { c: "ctrl" },
  0x1d: { c: "ctrl" },
  0x1e: { c: "ctrl" },
  0x1f: { c: "ctrl" },

  0x20: { v: "\xa0", t: "(space)" },
  0x21: { v: "!" },
  0x22: { v: "\"" },
  0x23: { v: "#" },
  0x24: { v: "$" },
  0x25: { v: "%" },
  0x26: { v: "&" },
  0x27: { v: "'" },
  0x28: { v: "(" },
  0x29: { v: ")" },
  0x2a: { v: "*" },
  0x2b: { v: "+" },
  0x2c: { v: "," },
  0x2d: { v: "-" },
  0x2e: { v: ".", t: "(dot)" },
  0x2f: { v: "/" },

  0x30: { v: "0" },
  0x31: { v: "1" },
  0x32: { v: "2" },
  0x33: { v: "3" },
  0x34: { v: "4" },
  0x35: { v: "5" },
  0x36: { v: "6" },
  0x37: { v: "7" },
  0x38: { v: "8" },
  0x39: { v: "9" },
  0x3a: { v: ":" },
  0x3b: { v: ";" },
  0x3c: { v: "<" },
  0x3d: { v: "=" },
  0x3e: { v: ">" },
  0x3f: { v: "?" },

  0x40: { v: "@" },
  0x41: { v: "A" },
  0x42: { v: "B" },
  0x43: { v: "C" },
  0x44: { v: "D" },
  0x45: { v: "E" },
  0x46: { v: "F" },
  0x47: { v: "G" },
  0x48: { v: "H" },
  0x49: { v: "I" },
  0x4a: { v: "J" },
  0x4b: { v: "K" },
  0x4c: { v: "L" },
  0x4d: { v: "M" },
  0x4e: { v: "N" },
  0x4f: { v: "O" },

  0x50: { v: "P" },
  0x51: { v: "Q" },
  0x52: { v: "R" },
  0x53: { v: "S" },
  0x54: { v: "T" },
  0x55: { v: "U" },
  0x56: { v: "V" },
  0x57: { v: "W" },
  0x58: { v: "X" },
  0x59: { v: "Y" },
  0x5a: { v: "Z" },
  0x5b: { v: "[" },
  0x5c: { v: "\\" },
  0x5d: { v: "]" },
  0x5e: { v: "^" },
  0x5f: { v: "_" },

  0x60: { v: "£" },
  0x61: { v: "a" },
  0x62: { v: "b" },
  0x63: { v: "c" },
  0x64: { v: "d" },
  0x65: { v: "e" },
  0x66: { v: "f" },
  0x67: { v: "g" },
  0x68: { v: "h" },
  0x69: { v: "i" },
  0x6a: { v: "j" },
  0x6b: { v: "k" },
  0x6c: { v: "l" },
  0x6d: { v: "m" },
  0x6e: { v: "n" },
  0x6f: { v: "o" },

  0x70: { v: "p" },
  0x71: { v: "q" },
  0x72: { v: "r" },
  0x73: { v: "s" },
  0x74: { v: "t" },
  0x75: { v: "u" },
  0x76: { v: "v" },
  0x77: { v: "w" },
  0x78: { v: "x" },
  0x79: { v: "y" },
  0x7a: { v: "z" },
  0x7b: { v: "{" },
  0x7c: { v: "|" },
  0x7d: { v: "}" },
  0x7e: { v: "~" },
  0x7f: { v: ".", t:"(copyright)" },

  0x80: { c: "graph" },
  0x81: { c: "graph" },
  0x82: { c: "graph" },
  0x83: { c: "graph" },
  0x84: { c: "graph" },
  0x85: { c: "graph" },
  0x86: { c: "graph" },
  0x87: { c: "token", t: "PEEK$" },
  0x88: { c: "token", t: "REG" },
  0x89: { c: "token", t: "DPOKE" },
  0x8a: { c: "token", t: "DPEEK" },
  0x8b: { c: "token", t: "MOD" },
  0x8c: { c: "token", t: "<<" },
  0x8d: { c: "token", t: ">>" },
  0x8e: { c: "token", t: "UNTIL" },
  0x8f: { c: "token", t: "ERROR" },

  0x90: { c: "token", t: "ON" },
  0x91: { c: "token", t: "DEFPROC" },
  0x92: { c: "token", t: "ENDPROC" },
  0x93: { c: "token", t: "PROC" },
  0x94: { c: "token", t: "LOCAL" },
  0x95: { c: "token", t: "DRIVER" },
  0x96: { c: "token", t: "WHILE" },
  0x97: { c: "token", t: "REPEAT" },
  0x98: { c: "token", t: "ELSE" },
  0x99: { c: "token", t: "REMOUNT" },
  0x9a: { c: "token", t: "BANK" },
  0x9b: { c: "token", t: "TILE" },
  0x9c: { c: "token", t: "LAYER" },
  0x9d: { c: "token", t: "PALETTE" },
  0x9e: { c: "token", t: "SPRITE" },
  0x9f: { c: "token", t: "PWD" },

  0xa0: { c: "token", t: "CD" },
  0xa1: { c: "token", t: "MKDIR" },
  0xa2: { c: "token", t: "RMDIR" },
  0xa3: { c: "token", t: "SPECTRUM" },
  0xa4: { c: "token", t: "PLAT" },
  0xa5: { c: "token", t: "RND" },
  0xa6: { c: "token", t: "INKEY$" },
  0xa7: { c: "token", t: "PI" },
  0xa8: { c: "token", t: "FN" },
  0xa9: { c: "token", t: "POINT" },
  0xaa: { c: "token", t: "SCREEN$" },
  0xab: { c: "token", t: "ATTR" },
  0xac: { c: "token", t: "AT" },
  0xad: { c: "token", t: "TAB" },
  0xae: { c: "token", t: "VAL$" },
  0xaf: { c: "token", t: "CODE" },

  0xb0: { c: "token", t: "VAL" },
  0xb1: { c: "token", t: "LEN" },
  0xb2: { c: "token", t: "SIN" },
  0xb3: { c: "token", t: "COS" },
  0xb4: { c: "token", t: "TAN" },
  0xb5: { c: "token", t: "ASN" },
  0xb6: { c: "token", t: "ACS" },
  0xb7: { c: "token", t: "ATN" },
  0xb8: { c: "token", t: "LN" },
  0xb9: { c: "token", t: "EXP" },
  0xba: { c: "token", t: "INT" },
  0xbb: { c: "token", t: "SQR" },
  0xbc: { c: "token", t: "SGN" },
  0xbd: { c: "token", t: "ABS" },
  0xbe: { c: "token", t: "PEEK" },
  0xbf: { c: "token", t: "IN" },

  0xc0: { c: "token", t: "USR" },
  0xc1: { c: "token", t: "STR$" },
  0xc2: { c: "token", t: "CHR$" },
  0xc3: { c: "token", t: "NOT" },
  0xc4: { c: "token", t: "BIN" },
  0xc5: { c: "token", t: "OR" },
  0xc6: { c: "token", t: "AND" },
  0xc7: { c: "token", t: "<=" },
  0xc8: { c: "token", t: ">=" },
  0xc9: { c: "token", t: "<>" },
  0xca: { c: "token", t: "LINE" },
  0xcb: { c: "token", t: "THEN" },
  0xcc: { c: "token", t: "TO" },
  0xcd: { c: "token", t: "STEP" },
  0xce: { c: "token", t: "DEF FN" },
  0xcf: { c: "token", t: "CAT" },

  0xd0: { c: "token", t: "FORMAT" },
  0xd1: { c: "token", t: "MOVE" },
  0xd2: { c: "token", t: "ERASE" },
  0xd3: { c: "token", t: "OPEN #" },
  0xd4: { c: "token", t: "CLOSE #" },
  0xd5: { c: "token", t: "MERGE" },
  0xd6: { c: "token", t: "VERIFY" },
  0xd7: { c: "token", t: "BEEP" },
  0xd8: { c: "token", t: "CIRCLE" },
  0xd9: { c: "token", t: "INK" },
  0xda: { c: "token", t: "PAPER" },
  0xdb: { c: "token", t: "FLASH" },
  0xdc: { c: "token", t: "BRIGHT" },
  0xdd: { c: "token", t: "INVERSE" },
  0xde: { c: "token", t: "OVER" },
  0xdf: { c: "token", t: "OUT" },

  0xe0: { c: "token", t: "LPRINT" },
  0xe1: { c: "token", t: "LLIST" },
  0xe2: { c: "token", t: "STOP" },
  0xe3: { c: "token", t: "READ" },
  0xe4: { c: "token", t: "DATA" },
  0xe5: { c: "token", t: "RESTORE" },
  0xe6: { c: "token", t: "NEW" },
  0xe7: { c: "token", t: "BORDER" },
  0xe8: { c: "token", t: "CONTINUE" },
  0xe9: { c: "token", t: "DIM" },
  0xea: { c: "token", t: "REM" },
  0xeb: { c: "token", t: "FOR" },
  0xec: { c: "token", t: "GO TO" },
  0xed: { c: "token", t: "GO SUB" },
  0xee: { c: "token", t: "INPUT" },
  0xef: { c: "token", t: "LOAD" },

  0xf0: { c: "token", t: "LIST" },
  0xf1: { c: "token", t: "LET" },
  0xf2: { c: "token", t: "PAUSE" },
  0xf3: { c: "token", t: "NEXT" },
  0xf4: { c: "token", t: "POKE" },
  0xf5: { c: "token", t: "PRINT" },
  0xf6: { c: "token", t: "PLOT" },
  0xf7: { c: "token", t: "RUN" },
  0xf8: { c: "token", t: "SAVE" },
  0xf9: { c: "token", t: "RANDOMIZE" },
  0xfa: { c: "token", t: "IF" },
  0xfb: { c: "token", t: "CLS" },
  0xfc: { c: "token", t: "DRAW" },
  0xfd: { c: "token", t: "CLEAR" },
  0xfe: { c: "token", t: "RETURN" },
  0xff: { c: "token", t: "COPY" },
};

/**
 * The ZX81 character set for the memory panel: codes $00-$3F and their inverse ($80-$BF), the
 * keyword tokens ($40-$42, $C0-$FF), NEWLINE ($76), the number marker ($7E) and the cursor ($7F).
 * The glyphs were read off the ROM's character set ($1E00); see `zx8081/ZxPFile.ts`.
 */
export const Zx81Chars: Record<number, CharDescriptor> = buildZx8081Chars(true);

/** The ZX80 character set (its own order of symbols and graphics: the ROM's set at $0E00) */
export const Zx80Chars: Record<number, CharDescriptor> = buildZx8081Chars(false);

function buildZx8081Chars(isZx81: boolean): Record<number, CharDescriptor> {
  const zx81 = [
    " ", "▘", "▝", "▀", "▖", "▌", "▞", "▛", "▒", "▄", "▀", '"',
    "£", "$", ":", "?", "(", ")", ">", "<", "=", "+", "-", "*", "/", ";", ",", "."
  ];
  const zx80 = [
    " ", '"', "▌", "▄", "▘", "▝", "▖", "▗", "▞", "▒", "▄", "▀",
    "£", "$", ":", "?", "(", ")", "-", "+", "*", "/", "=", ">", "<", ";", ",", "."
  ];
  const head = isZx81 ? zx81 : zx80;
  const glyphs = [...head, ..."0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  const graphicCodes = isZx81 ? [1, 10] : [2, 11];
  const chars: Record<number, CharDescriptor> = {};
  for (let code = 0; code < 0x40; code++) {
    const isGraphic = code >= graphicCodes[0] && code <= graphicCodes[1];
    const v = code === 0 ? "\xa0" : glyphs[code];
    chars[code] = isGraphic ? { v, c: "graph" } : { v, ...(code === 0 ? { t: "(space)" } : {}) };
    chars[code | 0x80] = { v, c: "graph", t: `(inverse ${code === 0 ? "space" : glyphs[code]})` };
  }
  for (let code = 0x40; code < 0x80; code++) chars[code] = { c: "ctrl" };
  chars[0x76] = { c: "ctrl", t: "(NEWLINE)" };
  chars[0x7e] = { c: "ctrl", t: "(number)" };
  chars[0x7f] = { c: "ctrl", t: "(cursor)" };
  if (isZx81) {
    const tokens = [
      '""', "AT", "TAB", "?", "CODE", "VAL", "LEN", "SIN", "COS", "TAN", "ASN", "ACS", "ATN", "LN", "EXP",
      "INT", "SQR", "SGN", "ABS", "PEEK", "USR", "STR$", "CHR$", "NOT", "**", "OR", "AND", "<=", ">=", "<>",
      "THEN", "TO", "STEP", "LPRINT", "LLIST", "STOP", "SLOW", "FAST", "NEW", "SCROLL", "CONT", "DIM",
      "REM", "FOR", "GOTO", "GOSUB", "INPUT", "LOAD", "LIST", "LET", "PAUSE", "NEXT", "POKE", "PRINT",
      "PLOT", "RUN", "SAVE", "RAND", "IF", "CLS", "UNPLOT", "CLEAR", "RETURN", "COPY"
    ];
    tokens.forEach((t, i) => (chars[0xc0 + i] = { c: "token", t }));
    chars[0x40] = { c: "token", t: "RND" };
    chars[0x41] = { c: "token", t: "INKEY$" };
    chars[0x42] = { c: "token", t: "PI" };
  } else {
    // --- The 4K ROM's tokens, $D4-$FF, in its table at $00BB (`?` is an unused slot). Functions
    // --- (PEEK, CHR$...) are not tokens on the ZX80: they are stored letter by letter.
    const tokens = [
      '"', "THEN", "TO", ";", ",", ")", "(", "NOT", "-", "+", "*", "/", "AND", "OR", "**", "=", ">", "<",
      "LIST", "RETURN", "CLS", "DIM", "SAVE", "FOR", "GO TO", "POKE", "INPUT", "RANDOMISE", "LET", "?",
      "?", "NEXT", "PRINT", "?", "NEW", "RUN", "STOP", "CONTINUE", "IF", "GO SUB", "LOAD", "CLEAR", "REM",
      "?"
    ];
    tokens.forEach((t, i) => (chars[0xd4 + i] = { c: "token", t }));
  }
  return chars;
}

/**
 * The HT-1080Z character set for the memory panel (`dev/plans/HT1080Z_PLAN.md` §11): ASCII at
 * $20-$7F, control codes below, and the 2 x 3 semigraphics blocks at $80-$FF (bit 6 is ignored
 * there). The per-model glyphs - the Series II accents, the /64's Hungarian set at $00-$1F - and the
 * BASIC tokens come with Phase 8.
 */
/*
 * The HT-1080Z's character sets (`dev/plans/HT1080Z_PLAN.md` §11, §15 D10), one per character ROM, the
 * glyphs read off each model's ROM:
 *
 * - Series I: ASCII, `[ \ ] ^ _` and lowercase as on a TRS-80; 7Fh is a checkerboard.
 * - Series II: É at 40h, ↑ at 5Bh, Ö Á Ü at 5Ch-5Eh, é at 60h and ö á ü at 7Ch-7Eh.
 * - /64: ↑ at 5Bh and ↓ at 5Dh, and 32 Hungarian and mathematical characters at 00h-1Fh. The HS ROM
 *   page's code numbers for the mathematical ones are wrong; these are the ROM's (§17).
 *
 * Series I/II video RAM holds letters at 00h-1Fh (the BASIC folds 40h-7Fh down), and those codes show
 * the glyphs of 40h-5Fh, as on the screen. 80h-FFh are the 2×3 semigraphics blocks on every model.
 */
export type Ht1080zCharSetId = "s1" | "s2" | "s64";

const HT_S2_GLYPHS: Record<number, string> = {
  0x40: "É", 0x5b: "↑", 0x5c: "Ö", 0x5d: "Á", 0x5e: "Ü", 0x60: "é", 0x7c: "ö", 0x7d: "á", 0x7e: "ü"
};

const HT_S64_GLYPHS: Record<number, string> = {
  0x5b: "↑", 0x5d: "↓",
  0x00: "Á", 0x01: "É", 0x02: "Í", 0x03: "Ó", 0x04: "Ö", 0x05: "Ő", 0x06: "Ú", 0x07: "Ü",
  0x08: "Ű", 0x09: "■", 0x0a: "λ", 0x0b: "∞", 0x0c: "π", 0x0d: "Σ", 0x0e: "Ψ", 0x0f: "Ω",
  0x10: "á", 0x11: "é", 0x12: "í", 0x13: "ó", 0x14: "ö", 0x15: "ő", 0x16: "ú", 0x17: "ü",
  0x18: "ű", 0x19: "√", 0x1a: "μ", 0x1b: "α", 0x1c: "γ", 0x1d: "∫", 0x1e: "β", 0x1f: "ω"
};

/** The character set of an HT-1080Z character ROM. */
export function ht1080zCharsFor(set: Ht1080zCharSetId): Record<number, CharDescriptor> {
  const glyphs = set === "s2" ? HT_S2_GLYPHS : set === "s64" ? HT_S64_GLYPHS : {};
  const glyphOf = (code: number) => glyphs[code] ?? String.fromCharCode(code);
  const chars: Record<number, CharDescriptor> = {};
  for (let code = 0x00; code < 0x20; code++) {
    chars[code] = set === "s64" ? { v: glyphOf(code) } : { v: glyphOf(code + 0x40) };
  }
  chars[0x20] = { v: "\xa0", t: "(space)" };
  for (let code = 0x21; code < 0x7f; code++) chars[code] = { v: glyphOf(code) };
  chars[0x7f] = { v: "▒" };
  for (let code = 0x80; code < 0x100; code++) chars[code] = { c: "graph", t: `(block ${(code & 0x3f).toString(2).padStart(6, "0")})` };
  return chars;
}

/** The machine's default character set: Series II, the default model's. */
export const Ht1080zChars: Record<number, CharDescriptor> = ht1080zCharsFor("s2");

/*
 * The Videoton TVC's character set for the memory panel (`dev/ai/videoton-tvc.md`, "Keyboard and
 * typing"): ASCII at 20h-7Eh, and the Hungarian accented letters where both BASIC ROMs store them -
 * Á É Í Ó Ö Ő Ú Ü Ű at 00h-08h and the lowercase ones at 10h-18h (typed into a BASIC string and
 * read back from the program, `test/tvc-hw/charset.test.ts`). Other codes have no glyph here.
 */
const TVC_HUNGARIAN_UPPER = "ÁÉÍÓÖŐÚÜŰ";
const TVC_HUNGARIAN_LOWER = "áéíóöőúüű";

function buildTvcChars(): Record<number, CharDescriptor> {
  const chars: Record<number, CharDescriptor> = {};
  [...TVC_HUNGARIAN_UPPER].forEach((v, i) => (chars[i] = { v }));
  [...TVC_HUNGARIAN_LOWER].forEach((v, i) => (chars[0x10 + i] = { v }));
  chars[0x20] = { v: "\xa0", t: "(space)" };
  for (let code = 0x21; code < 0x7f; code++) chars[code] = { v: String.fromCharCode(code) };
  return chars;
}

export const TvcChars: Record<number, CharDescriptor> = buildTvcChars();

/*
 * The Enterprise 64/128's character set for the memory panel (`dev/plans/ENTERPRISE_PLAN.md` §11), read
 * from EXOS 2.1's own font as it lies in video RAM after boot (128 glyphs; `test/ep-hw/charset.test.ts`
 * pins some of them). ASCII at 20h-7Eh but for 23h, which is £ (the UK machine's # is 01h); below 20h
 * EXOS keeps accented letters, arrows and a few symbols. Codes whose glyph is not a clear character
 * (00h, 0Dh, 0Fh, 1Ah, 1Eh, 7Fh) have none here; codes from 80h repeat the glyphs (bit 7 picks the
 * colour in NICK's text modes).
 */
const EP_LOW_CHARS: Record<number, string> = {
  0x01: "#",
  0x02: "Ä",
  0x03: "Ö",
  0x04: "Ü",
  0x05: "Å",
  0x06: "Ø",
  0x07: "Æ",
  0x08: "é",
  0x09: "Ç",
  0x0a: "à",
  0x0b: "↑",
  0x0c: "→",
  0x0e: "■",
  0x10: "π",
  0x11: "Σ",
  0x12: "ä",
  0x13: "ö",
  0x14: "ü",
  0x15: "å",
  0x16: "ø",
  0x17: "æ",
  0x18: "è",
  0x19: "§",
  0x1b: "↓",
  0x1c: "←",
  0x1d: "µ",
  0x1f: "█"
};

function buildEpChars(): Record<number, CharDescriptor> {
  const chars: Record<number, CharDescriptor> = {};
  for (const [code, v] of Object.entries(EP_LOW_CHARS)) chars[Number(code)] = { v };
  chars[0x20] = { v: "\xa0", t: "(space)" };
  for (let code = 0x21; code < 0x7f; code++) chars[code] = { v: String.fromCharCode(code) };
  chars[0x23] = { v: "£" };
  return chars;
}

export const EpChars: Record<number, CharDescriptor> = buildEpChars();

/*
 * The SAM Coupé's character set for the memory panel (`dev/plans/SAM_COUPE_PLAN.md` §11): plain ASCII at
 * 20h-7Eh. The ROM's own font (where it differs from ASCII) is not read yet, so no other code has a
 * glyph here.
 */
function buildSamChars(): Record<number, CharDescriptor> {
  const chars: Record<number, CharDescriptor> = {};
  chars[0x20] = { v: "\xa0", t: "(space)" };
  for (let code = 0x21; code < 0x7f; code++) chars[code] = { v: String.fromCharCode(code) };
  return chars;
}

export const SamChars: Record<number, CharDescriptor> = buildSamChars();

/*
 * The Southern Cross's character set for the memory panel (`dev/plans/SOUTHERN_CROSS_PLAN.md`): the board
 * has no character generator, and the monitor's serial terminal speaks ASCII, so plain ASCII at 20h-7Eh.
 */
export const ScChars: Record<number, CharDescriptor> = buildSamChars();

/*
 * The Commodore 64's character set for the memory panel (`dev/plans/commodore/IDE_INTEGRATION.md` step 7h):
 * PETSCII in the power-on upper-case/graphics mode, the codes a program's strings, the BASIC program text
 * and the KERNAL's messages use (screen memory holds screen codes, a different numbering). 20h-3Fh are as
 * ASCII; 40h-5Fh are @, A-Z, [, £, ], ↑ and ←; π is 7Eh, DEh and FFh. 00h-1Fh and 80h-9Fh are control codes
 * (colours, cursor moves, RETURN, CLR/HOME, the function keys); the rest are graphics characters. Pinned by
 * `test/c64-hw/petscii-chars.test.ts` against the ROMs' own messages.
 */
function buildPetsciiChars(): Record<number, CharDescriptor> {
  const chars: Record<number, CharDescriptor> = {};
  for (let code = 0; code < 0x100; code++) {
    if (code < 0x20 || (code >= 0x80 && code < 0xa0)) chars[code] = { c: "ctrl" };
    else if (code >= 0x60) chars[code] = { c: "graph" };
  }
  chars[0x20] = { v: "\xa0", t: "(space)" };
  for (let code = 0x21; code < 0x5b; code++) chars[code] = { v: String.fromCharCode(code) };
  chars[0x5b] = { v: "[" };
  chars[0x5c] = { v: "£" };
  chars[0x5d] = { v: "]" };
  chars[0x5e] = { v: "↑" };
  chars[0x5f] = { v: "←" };
  for (const code of [0x7e, 0xde, 0xff]) chars[code] = { v: "π" };
  return chars;
}

export const PetsciiChars: Record<number, CharDescriptor> = buildPetsciiChars();
