/**
 * Turns what `mbc2-board-test.hex` printed on a real Z80-MBC2 into microseconds.
 *
 *   node dev/research/z80-mbc2/board-test/decode.cjs <file with the copied terminal text>
 *
 * Each line of the text is a name, how often a piece of code ran (hex), and ERRDISK. The T-states and I/O cycles of the
 * pieces are those of `mbc2-board-test.kz80.asm`; the loop around them takes 80 T.
 */
const LOOP_T = 80;
const PIECES = {
  CPU: { ticks: 10, t: 3330, io: 0 },
  STORE: { ticks: 10, t: 51, io: 4 },
  RX: { ticks: 10, t: 507, io: 1 },
  LED: { ticks: 10, t: 72, io: 4 },
  BANK: { ticks: 10, t: 72, io: 4 },
  KEY: { ticks: 10, t: 58, io: 4 },
  FLAGS: { ticks: 10, t: 58, io: 4 },
  TXFREE: { ticks: 10, t: 58, io: 4 },
  IRQ: { ticks: 10, t: 58, io: 4 },
  GPIO: { ticks: 10, t: 58, io: 4 },
  CLOCK: { ticks: 10, t: 95, io: 8 },
  TX: { ticks: 10, t: 1026, io: 2 },
  READ1: { ticks: 20, t: 44, io: 2 },
  READ32: { ticks: 20, t: 788, io: 33 },
  READ33: { ticks: 20, t: 812, io: 34 },
  READ512: { ticks: 50, t: 12310, io: 513 },
  SECTOR: { ticks: 10, t: 90, io: 5 },
  DISK: { ticks: 20, t: 36, io: 2 }
};
const TICK_US = 100_000;

/**
 * @param {string} text what the terminal showed
 * @returns {{ clock: number, txFree: number, vectors: number[], times: Record<string, { count: number, error: number,
 *   total: number, average: number }> }} the clock in MHz; per piece, IOS's time in microseconds for one run and for one
 *   I/O cycle of it
 */
function decode(text) {
  const counts = {};
  for (const [, name, count, error] of text.matchAll(/(?:^|[\r\n])\s*([A-Z]+\d*) \s*([0-9A-F]{4}) ([0-9A-F]{2})(?=\s|$)/g)) {
    if (PIECES[name]) counts[name] = { count: parseInt(count, 16), error: parseInt(error, 16) };
  }
  if (!counts.CPU) throw new Error("The CPU line is missing");
  const clock = (counts.CPU.count * (PIECES.CPU.t + LOOP_T)) / (PIECES.CPU.ticks * TICK_US);
  const times = {};
  for (const [name, { count, error }] of Object.entries(counts)) {
    const { ticks, t, io } = PIECES[name];
    if (!io || !count || count === 0xffff) continue;
    const total = (ticks * TICK_US) / count - (t + LOOP_T) / clock;
    times[name] = { count, error, total, average: total / io };
  }
  const byte = (pattern) => parseInt(text.match(pattern)?.[1] ?? "", 16);
  const vectors = [...(text.match(/VECTOR ([0-9A-F]{2}) ([0-9A-F]{2})/) ?? [])].slice(1).map((v) => parseInt(v, 16));
  return { clock, txFree: byte(/TXBUF ([0-9A-F]{2})/), vectors, times };
}

module.exports = { decode };

if (require.main === module) {
  const { clock, txFree, vectors, times } = decode(require("node:fs").readFileSync(process.argv[2], "utf8"));
  const hex = (v) => `${v.toString(16).toUpperCase().padStart(2, "0")}h`;
  console.log(`Clock ${clock.toFixed(3)} MHz; transmit buffer ${txFree} free; IM 2 vector ${vectors.map(hex).join(", ") || "unknown"}`);
  const us = (v) => v.toFixed(1).padStart(10);
  console.log("piece     us per run  us per I/O  ERRDISK");
  for (const [name, { total, average, error }] of Object.entries(times)) {
    console.log(`${name.padEnd(8)} ${us(total)}  ${us(average)}  ${hex(error)}`);
  }
}
