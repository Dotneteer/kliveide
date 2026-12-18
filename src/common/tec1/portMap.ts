import type { IoPortMap } from "@common/ioLog/ioLog";

/*
 * The TEC-1's ports (`dev/research/tec-1/README.md` §5; `wasm/tec1/tec1-ports.c`): the 74LS138 decodes A0-A2
 * (mask 07h, ports repeating every 8) on the TEC-1 to 1B, and A0-A3 (mask 0Fh) from the 1B Rev.1 on; the upper
 * byte is never decoded. The device numbers are the core's (`tec1DecodePort`). The names are Klive's short
 * terms for the board's roles; MON-1's source calls them PORTKEYB, PORTDIGIT/PORTSPKR and PORTSEGS. Port 0's
 * bits 5 and 6 are active low: Shift held (1B on) and a key down (DA, through the JMON resistor) read 0.
 */

function tec1PortMap(mask: number): IoPortMap {
  const spare = Array.from({ length: mask + 1 - 3 }, (_, i) => ({ device: i + 3, port: i + 3, name: `PORT${i + 3}` }));
  return {
    mask,
    // --- The 74C923's DA, inverted, is /NMI; the core logs the code the encoder latched (`tec1OnNmiAccepted`)
    nmi: { source: "keypad, 74C923 DA", value: "key code" },
    ports: [
      {
        device: 0,
        port: 0x00,
        name: "KEYS",
        read: "keypad encoder",
        bits: ["key 0", "key 1", "key 2", "key 3", "key 4", "/Shift", "/DA", ""]
      },
      {
        device: 1,
        port: 0x01,
        name: "DIGITS",
        write: "digit and speaker latch",
        read: "latches the open bus",
        bits: ["digit 0", "digit 1", "digit 2", "digit 3", "digit 4", "digit 5", "", "speaker"]
      },
      {
        device: 2,
        port: 0x02,
        name: "SEGMENTS",
        write: "segment latch",
        read: "latches the open bus",
        bits: ["a", "f", "g", "b", "dp", "c", "e", "d"]
      },
      ...spare
    ]
  };
}

/** The TEC-1, 1A and 1B: ports 0-7, mirrored every 8 */
export const TEC1_PORT_MAP: IoPortMap = tec1PortMap(0x07);
/** The 1B Rev.1, 1C, 1D and 1F: ports 0-15 */
export const TEC1D_PORT_MAP: IoPortMap = tec1PortMap(0x0f);

/** The port map of a model */
export function tec1PortMapOf(modelId: string | undefined): IoPortMap {
  return modelId === "tec1" || modelId === "tec1b" ? TEC1_PORT_MAP : TEC1D_PORT_MAP;
}
