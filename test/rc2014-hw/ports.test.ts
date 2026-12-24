import { describe, expect, it } from "vitest";

import { rc2014PortMapOf, RC2014_DEVICES as D } from "@common/rc2014/portMap";
import { MC_RC2014_DIGITAL_IO } from "@common/machines/constants";
import { RC2014_PROFILES } from "@emu/machines/rc2014/rc2014Profiles";
import { createRc2014Session } from "../harness/rc2014";

/** Port ranges and the devices that answer in them, repeating (RP §5, §7, §8) */
const ACIA: [number, number, number[]] = [0x80, 0xbf, [D.aciaStatus, D.aciaRx]];
const SIO: [number, number, number[]] = [0x80, 0x87, [D.sioControl, D.sioData, D.sioControl + 8, D.sioData + 2]];
const cf = (at: number): [number, number, number[]] => [at, at + 7, Array.from({ length: 8 }, (_, n) => D.compactFlash + n)];
const page = (at: number): [number, number, number[]][] => [
  [at, at + 7, [D.romIn]],
  [at + 8, at + 15, [D.pageFlip]]
];
const zed = (at: number): [number, number, number[]][] => [
  [at, at + 3, [0, 1, 2, 3].map((n) => D.zedWindow + n)],
  [at + 4, at + 7, [D.zedEnable]]
];
const ANSWERS: Record<string, [number, number, number[]][]> = {
  classic2: [ACIA],
  mini2: [ACIA],
  mini2cpm: [ACIA, cf(0x10), ...page(0x30)],
  // --- The Pro's Pageable ROM and its Compact Flash module leave A7 out
  pro: [SIO, cf(0x10), cf(0x90), ...page(0x30), ...page(0xb0)],
  zedpro: [SIO, cf(0x10), cf(0x90), ...[0x70, 0x78].flatMap(zed)]
};

/** Which module answers a port (RP §7.1): the cards decode the low byte only, and not all of it */
describe.each(RC2014_PROFILES.map((p) => [p.modelId, p] as const))("RC2014 ports: %s", (model, profile) => {
  it("answers with each module where its card decodes, and the Digital I/O module at 00h", async () => {
    const s = await createRc2014Session({ model });
    for (let port = 0; port < 0x100; port++) {
      const range = ANSWERS[model].find(([from, to]) => port >= from && port <= to);
      const wanted = port === 0 ? D.digitalIn : range ? range[2][(port - range[0]) % range[2].length] : 0xff;
      expect(s.rc2014.DecodePort(port), `port ${port.toString(16)}`).toBe(wanted);
      // --- The upper half of the bus, which IN A,(n) fills with A, is not decoded
      expect(s.rc2014.DecodePort(0xa500 | port)).toBe(wanted);
    }
  });

  it.each([true, false])("names exactly the ports that answer, with the Digital I/O module: %s", async (fitted) => {
    const s = await createRc2014Session({ model, config: { [MC_RC2014_DIGITAL_IO]: fitted } });
    expect(s.rc2014.DecodePort(0)).toBe(fitted ? D.digitalIn : 0xff);
    const { ports, mask } = s.machine.getIoPortMap();
    for (let port = 0; port < 0x100; port++) {
      const named = ports.filter((p) => (port & (p.mask ?? mask)) === p.port);
      expect(named.length, `port ${port.toString(16)}`).toBe(s.rc2014.DecodePort(port) === 0xff ? 0 : 1);
    }
  });
});

describe("RC2014 ports: the Classic II", () => {
  it("reads FFh where nothing answers, and takes a write", async () => {
    const s = await createRc2014Session();
    const status = s.in(0x80);
    for (const port of [0x01, 0x38, 0x7f, 0xc0, 0xff]) {
      s.out(port, 0x03);
      expect(s.in(port)).toBe(0xff);
    }
    expect(s.in(0x80)).toBe(status);
  });

  it("reaches the chip through every mirror", async () => {
    const s = await createRc2014Session();
    s.out(0xb0, 0x03).out(0x8e, 0x16);
    expect(s.rc2014.AciaGetControl()).toBe(0x16);
    s.sendNow("Z").idle(700);
    expect(s.in(0x9f)).toBe(0x5a);
  });

  it("lets the IDE read a port without the CPU's side effect", async () => {
    const s = await createRc2014Session();
    s.out(0x80, 0x03).out(0x80, 0x16).sendNow("Q").idle(700);
    expect([s.machine.doReadPort(0x81), s.machine.doReadPort(0x80) & 1]).toEqual([0x51, 1]);
    expect(s.in(0x81)).toBe(0x51);
    expect(s.machine.doReadPort(0x80) & 1).toBe(0);
  });

});

describe("RC2014 port maps", () => {
  it("describe each device once, whatever is plugged in", () => {
    const seen = new Set<number>();
    for (const profile of RC2014_PROFILES) {
      const devices = rc2014PortMapOf(profile, { digitalIo: true }).operations!.map((o) => o.device);
      expect(new Set(devices).size).toBe(devices.length);
      devices.forEach((d) => seen.add(d));
    }
    for (const device of Object.values(D)) expect(seen.has(device)).toBe(true);
  });
});
