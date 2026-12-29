/*
 * Drive 8's own address space (`cpus` index 1, address space `drive8`; `drive1541.c`): RAM at $0000-$07FF, the VIAs at
 * $1800 and $1C00, the DOS ROM at $C000-$FFFF. It has no partitions of its own; its one ROM is reported to the ROM
 * annotations (`getRomSources(withBytes, "drive8")`) as partition -1, as a machine without partitions reports its ROM.
 */
export const CBM_DRIVE8_ADDRESS_SPACE = "drive8";
export const DRIVE1541_DOS_PARTITION = -1;
export const DRIVE1541_DOS_BASE = 0xc000;
