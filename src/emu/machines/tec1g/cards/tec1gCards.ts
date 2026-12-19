import type { IoPortInfo } from "@common/ioLog/ioLog";
import { MC_TEC1G_CARD_RTC, MC_TEC1G_CARD_SD } from "@common/machines/constants";
import { TEC1G_DEVICES } from "@common/tec1g/portMap";

/*
 * The TEC-1G's expansion cards (`dev/plans/TEC1G_PLAN.md` §3.9, D16), one table for the menu, the core's fitted-card
 * bits (`wasm/tec1g/tec1g-cards.c`) and the I/O port map. A card is a host setting saved in the machine's
 * configuration; fitting or removing one restarts the machine, as on the board.
 */
export type Tec1gCard = {
  id: string;
  /** The core's bit (`TEC1G_CARD_*`) */
  bit: number;
  /** The configuration key that fits it */
  configKey: string;
  /** The menu's label key */
  labelKey: string;
  /** The port map's entries while it is fitted, replacing the connector select's */
  ports: IoPortInfo[];
};

/** The test card (`cards/card-test.c`): the harness's proof of the hooks; no menu offers it */
export const TEC1G_TEST_CARD_BIT = 0x01;
/** The GPIO SD card's bit (`TEC1G_CARD_SD`) */
export const TEC1G_SD_CARD_BIT = 0x04;

export const TEC1G_CARDS: readonly Tec1gCard[] = [
  {
    id: "rtc",
    bit: 0x02,
    configKey: MC_TEC1G_CARD_RTC,
    labelKey: "menu.tec1g.card.rtc",
    // --- GPIO/RTC schematic v1.3: the latch's bits on OUT, the chip's I/O line on D0 for IN
    ports: [
      {
        device: TEC1G_DEVICES.selF8 + 4,
        port: 0xfc,
        name: "RTC",
        read: "DS1302 I/O line on D0",
        write: "DS1302 lines",
        bits: ["I/O in", "", "", "", "CE", "/WE", "SCLK", "I/O out"]
      }
    ]
  },
  {
    id: "sd",
    bit: TEC1G_SD_CARD_BIT,
    configKey: MC_TEC1G_CARD_SD,
    labelKey: "menu.tec1g.card.sd",
    // --- GPIO SD-Card schematic v1.4: the 74HCT273's outputs on OUT, the 74HCT245's inputs on IN
    ports: [
      {
        device: TEC1G_DEVICES.selF8 + 5,
        port: 0xfd,
        name: "SDIO",
        read: "SD card MISO on D7, CD on D6, general inputs",
        write: "SD card lines and general outputs",
        bits: ["MOSI", "SCK", "/CS", "out 3", "out 4", "out 5", "out 6", "MISO"]
      }
    ]
  }
];

/** The core's fitted-card bits for a configuration */
export function tec1gCardBits(config: Record<string, unknown> | undefined): number {
  return TEC1G_CARDS.reduce((bits, card) => (config?.[card.configKey] ? bits | card.bit : bits), 0);
}

/** The DS1302's clock registers (seconds to year, Table 3's BCD) for a date, in 24-hour mode, Monday = 1 (ISO 8601, as
 * the GPIO RTC's programming notes define the day of week); years 2000-2099 */
export function ds1302ClockRegisters(date: Date): number[] {
  const bcd = (n: number) => ((Math.floor(n / 10) % 10) << 4) | (n % 10);
  const isoDay = ((date.getDay() + 6) % 7) + 1;
  return [
    bcd(date.getSeconds()),
    bcd(date.getMinutes()),
    bcd(date.getHours()),
    bcd(date.getDate()),
    bcd(date.getMonth() + 1),
    isoDay,
    bcd(date.getFullYear() % 100)
  ];
}
