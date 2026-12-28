const { existsSync, readdirSync, readFileSync, statSync } = require("node:fs");
const { dirname, relative, resolve, sep } = require("node:path");

const { REPO_ROOT } = require("./repo-root.cjs");
const root = REPO_ROOT;
const sharedCpuSource = resolve(root, "src/emu/z80/wasm/z80.c");
const { Z80_HISTORY_EXPORTS } = require("./z80-history-exports.cjs");
const { Z80_PROFILE_EXPORTS } = require("./z80-profile-exports.cjs");
/* The execution-history recorder (`dev/plans/EXECUTION_HISTORY_VIEWER_PLAN.md` §4.1) */
const historyHeaderInclude = '#include "../../../../z80/wasm/z80-history.h"';
const historySourceInclude = '#include "../../../../z80/wasm/z80-history.c"';
/* What a core that records history defines for the recorder */
const historyMachineMacros = [
  "Z80_HISTORY_CAPACITY",
  "Z80_HISTORY_PEEK",
  "Z80_HISTORY_CONTEXT",
  "Z80_HISTORY_FRAME",
  "Z80_HISTORY_FRAME_TACT"
];
/* The access profile (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` §4.1, D1) */
const profileHeaderInclude = '#include "../../../../z80/wasm/z80-profile.h"';
const profileSourceInclude = '#include "../../../../z80/wasm/z80-profile.c"';
/* What a core that profiles defines for the module: its physical span, pool and mapping (D4, D5, D8) */
const profileMachineMacros = [
  "Z80_PROFILE_FLAG_BYTES",
  "Z80_PROFILE_POOL_PAGES",
  "Z80_PROFILE_PHYS_READ",
  "Z80_PROFILE_PHYS_WRITE",
  "Z80_PROFILE_FRAME_TICKS"
];
const profileHookNames = ["FETCH", "READ", "WRITE", "END", "MARK", "ACK_END", "HALT_END", "CALL", "RET", "INT"];
const sharedSpectrumDeviceSources = {
  ula: resolve(root, "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-ula.c"),
  keyboard: resolve(root, "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-keyboard.c"),
  beeper: resolve(root, "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-beeper.c"),
  ports: resolve(root, "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-ports.c"),
  tape: resolve(root, "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-tape.c"),
  psg: resolve(root, "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-psg.c"),
  // --- The Timex SCLD, included by the ULA in the Timex core (`dev/plans/TIMEX_SCORPION_PLAN.md` P2)
  scld: resolve(root, "src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-scld.c")
};

/*
 * Every full-machine WASM core, and what it must be built from. A new core cannot appear without an
 * entry here: the contract test pins the list.
 */
const wasmCpuContract = [
  {
    id: "sp48",
    label: "ZX Spectrum 48K",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-sp48-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c"),
    artifact: resolve(root, "src/emu/machines/zxSpectrum48/wasm/dist/zx-spectrum48.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    sharedDeviceIncludes: [
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ula.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-keyboard.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-beeper.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ports.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-tape.c"'
    ],
    requiredExports: ["sp48GetCpuAf", "sp48GetCpuBc", "sp48GetCpuDe", "sp48GetCpuHl", "sp48GetCpuPc", "sp48GetCpuSp"]
  },
  {
    // --- The Timex core (`dev/plans/TIMEX_SCORPION_PLAN.md` P2): `timex.c` builds the 48K machine with
    // --- the SCLD switched on, so its CPU adapter is the 48K's
    id: "timex",
    label: "Timex Computer 2048",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-timex-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/timex/wasm/timex/timex.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c"),
    artifact: resolve(root, "src/emu/machines/timex/wasm/dist/zx-timex.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    sharedDeviceIncludes: [
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ula.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-keyboard.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-beeper.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ports.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-tape.c"'
    ],
    requiredExports: ["sp48GetCpuAf", "sp48GetCpuBc", "sp48GetCpuDe", "sp48GetCpuHl", "sp48GetCpuPc", "sp48GetCpuSp", "timexHardReset"]
  },
  {
    id: "sp128",
    label: "ZX Spectrum 128K",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-sp128-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/zxSpectrum128/wasm/sp128/sp128.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/zxSpectrum128/wasm/sp128/sp128.c"),
    artifact: resolve(root, "src/emu/machines/zxSpectrum128/wasm/dist/zx-spectrum128.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    sharedDeviceIncludes: [
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ula.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-keyboard.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-psg.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-beeper.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ports.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-tape.c"'
    ],
    requiredExports: ["sp128GetCpuAf", "sp128GetCpuBc", "sp128GetCpuDe", "sp128GetCpuHl", "sp128GetCpuPc", "sp128GetCpuSp"]
  },
  {
    id: "spp3e",
    label: "ZX Spectrum +3E",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-spp3e-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c"),
    artifact: resolve(root, "src/emu/machines/zxSpectrumP3e/wasm/dist/zx-spectrum-p3e.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    sharedDeviceIncludes: [
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-ula.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-keyboard.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-psg.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-beeper.c"',
      '#include "../../../zxSpectrum/wasm/common/zx-spectrum-tape.c"'
    ],
    requiredExports: ["spp3eGetCpuAf", "spp3eGetCpuBc", "spp3eGetCpuDe", "spp3eGetCpuHl", "spp3eGetCpuPc", "spp3eGetCpuSp"]
  },
  {
    id: "zxnext",
    label: "ZX Spectrum Next",
    mode: "z80n",
    buildScript: resolve(root, "dev/scripts/build-zxnext-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/zxNext/wasm/zxnext/zxnext.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/zxNext/wasm/zxnext/zxnext-cpu.c"),
    artifact: resolve(root, "src/emu/machines/zxNext/wasm/dist/zx-spectrum-next.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    requiredExports: [
      "zxnextGetCpuAf",
      "zxnextGetCpuBc",
      "zxnextGetCpuDe",
      "zxnextGetCpuHl",
      "zxnextGetCpuPc",
      "zxnextGetCpuSp",
      "zxnextGetSharedZ80NMode"
    ]
  },
  {
    id: "z88",
    label: "Cambridge Z88",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-z88-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/z88/wasm/z88/z88.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/z88/wasm/z88/z88.c"),
    artifact: resolve(root, "src/emu/machines/z88/wasm/dist/cambridge-z88.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- The Z88's Blink, LCD, keyboard and beeper are its own; no Spectrum device may leak in
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    requiredExports: ["z88GetCpuAf", "z88GetCpuBc", "z88GetCpuDe", "z88GetCpuHl", "z88GetCpuPc", "z88GetCpuSp"]
  },
  {
    id: "zx8081",
    label: "Sinclair ZX80/ZX81",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-zx8081-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/zx8081/wasm/zx8081/zx8081.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/zx8081/wasm/zx8081/zx8081.c"),
    artifact: resolve(root, "src/emu/machines/zx8081/wasm/dist/zx8081.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- The Sinclair keyboard matrix is shared (decision D3); every other Spectrum device is not
    sharedDeviceIncludes: ['#include "../../../zxSpectrum/wasm/common/zx-spectrum-keyboard.c"'],
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    allowedIncludeFragments: ["zxSpectrum/wasm/common/zx-spectrum-keyboard.c"],
    requiredExports: [
      "zx8081GetCpuAf",
      "zx8081GetCpuBc",
      "zx8081GetCpuDe",
      "zx8081GetCpuHl",
      "zx8081GetCpuPc",
      "zx8081GetCpuSp"
    ]
  },
  {
    id: "ht1080z",
    label: "HT-1080Z",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-ht1080z-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/ht1080z/wasm/ht1080z/ht1080z.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/ht1080z/wasm/ht1080z/ht1080z.c"),
    artifact: resolve(root, "src/emu/machines/ht1080z/wasm/dist/ht1080z.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- The AY is the Spectrum's PSG through aliases (`dev/plans/HT1080Z_PLAN.md` §5, §10, from
    // --- Phase 5); every other Spectrum device is not
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    allowedIncludeFragments: ["zxSpectrum/wasm/common/zx-spectrum-psg.c"],
    requiredExports: [
      "ht1080zGetCpuAf",
      "ht1080zGetCpuBc",
      "ht1080zGetCpuDe",
      "ht1080zGetCpuHl",
      "ht1080zGetCpuPc",
      "ht1080zGetCpuSp"
    ]
  },
  {
    id: "tvc",
    label: "Videoton TVC",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-tvc-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/tvc/wasm/tvc/tvc.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/tvc/wasm/tvc/tvc.c"),
    artifact: resolve(root, "src/emu/machines/tvc/wasm/dist/tvc.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- No Spectrum device: the TVC's sound and tape are its own
    // --- (`src/emu/machines/tvc/wasm/README.md`, "Sound")
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    requiredExports: ["tvcGetCpuAf", "tvcGetCpuBc", "tvcGetCpuDe", "tvcGetCpuHl", "tvcGetCpuPc", "tvcGetCpuSp"]
  },
  {
    id: "ep",
    label: "Enterprise 64/128",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-ep-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/enterprise/wasm/ep/ep.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/enterprise/wasm/ep/ep.c"),
    artifact: resolve(root, "src/emu/machines/enterprise/wasm/dist/ep.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- No Spectrum device: NICK and DAVE are the Enterprise's own
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    requiredExports: ["epGetCpuAf", "epGetCpuBc", "epGetCpuDe", "epGetCpuHl", "epGetCpuPc", "epGetCpuSp"]
  },
  {
    id: "sam",
    label: "SAM Coupé",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-sam-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/samcoupe/wasm/sam/sam.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/samcoupe/wasm/sam/sam.c"),
    artifact: resolve(root, "src/emu/machines/samcoupe/wasm/dist/sam.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- No Spectrum device: the ASIC and the SAA are the SAM's own
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    requiredExports: ["samGetCpuAf", "samGetCpuBc", "samGetCpuDe", "samGetCpuHl", "samGetCpuPc", "samGetCpuSp"]
  },
  {
    id: "sc",
    label: "Southern Cross",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-sc-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/southernCross/wasm/sc/sc.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/southernCross/wasm/sc/sc.c"),
    artifact: resolve(root, "src/emu/machines/southernCross/wasm/dist/sc.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- No Spectrum device: the board has latches, a keypad encoder and a speaker bit of its own
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    requiredExports: ["scGetCpuAf", "scGetCpuBc", "scGetCpuDe", "scGetCpuHl", "scGetCpuPc", "scGetCpuSp"]
  },
  {
    id: "tec1",
    label: "TEC-1",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-tec1-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/tec1/wasm/tec1/tec1.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/tec1/wasm/tec1/tec1.c"),
    artifact: resolve(root, "src/emu/machines/tec1/wasm/dist/tec1.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- No Spectrum device: the board has latches, a keypad encoder on NMI and a speaker bit of its own
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    requiredExports: ["tec1GetCpuAf", "tec1GetCpuBc", "tec1GetCpuDe", "tec1GetCpuHl", "tec1GetCpuPc", "tec1GetCpuSp"]
  },
  {
    id: "tec1g",
    label: "TEC-1G",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-tec1g-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/tec1g/wasm/tec1g/tec1g.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/tec1g/wasm/tec1g/tec1g.c"),
    artifact: resolve(root, "src/emu/machines/tec1g/wasm/dist/tec1g.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- No Spectrum device: latches, a keypad encoder, an LCD, a matrix and a speaker bit of its own
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    requiredExports: ["tec1gGetCpuAf", "tec1gGetCpuBc", "tec1gGetCpuDe", "tec1gGetCpuHl", "tec1gGetCpuPc", "tec1gGetCpuSp"]
  },
  {
    id: "mbc2",
    label: "Z80-MBC2",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-mbc2-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/mbc2/wasm/mbc2/mbc2.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/mbc2/wasm/mbc2/mbc2.c"),
    artifact: resolve(root, "src/emu/machines/mbc2/wasm/dist/mbc2.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- No Spectrum device: its I/O is IOS, the firmware of its microcontroller
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    requiredExports: ["mbc2GetCpuAf", "mbc2GetCpuBc", "mbc2GetCpuDe", "mbc2GetCpuHl", "mbc2GetCpuPc", "mbc2GetCpuSp"]
  },
  {
    id: "rc2014",
    label: "RC2014",
    mode: "z80",
    buildScript: resolve(root, "dev/scripts/build-rc2014-wasm.cjs"),
    buildEntrySource: resolve(root, "src/emu/machines/rc2014/wasm/rc2014/rc2014.c"),
    cpuAdapterSource: resolve(root, "src/emu/machines/rc2014/wasm/rc2014/rc2014.c"),
    artifact: resolve(root, "src/emu/machines/rc2014/wasm/dist/rc2014.wasm"),
    include: '#include "../../../../z80/wasm/z80.c"',
    // --- No Spectrum device but the PSG, which the YM2149 Sound Module has
    forbiddenIncludeFragments: ["zxSpectrum/wasm/common/"],
    allowedIncludeFragments: ["zxSpectrum/wasm/common/zx-spectrum-psg.c"],
    requiredExports: ["rc2014GetCpuAf", "rc2014GetCpuBc", "rc2014GetCpuDe", "rc2014GetCpuHl", "rc2014GetCpuPc", "rc2014GetCpuSp"]
  }
];

// --- Contract paths are reported and compared as forward-slash paths on every platform.
function relativeToRoot(path) {
  return relative(root, path).split(sep).join("/");
}

function readText(path) {
  return readFileSync(path, "utf8");
}

function validateSharedCpuSource() {
  const source = readText(sharedCpuSource);
  const errors = [];
  if (!source.includes("typedef struct Z80State")) {
    errors.push("shared CPU source does not declare the Z80Cpu state contract");
  }
  if (!source.includes("z80nMode")) {
    errors.push("shared CPU source does not expose a Z80N mode state");
  }
  if (!source.includes("uint32_t z80GetZ80NMode(void)")) {
    errors.push("shared CPU source does not export the Z80N mode getter");
  }
  // --- Facilities the Cambridge Z88 added to the shared core (snooze, the reset button)
  for (const snoozeApi of [
    "void z80SnoozeCpu(void)",
    "void z80AwakeCpu(void)",
    "uint32_t z80IsCpuSnoozed(void)",
    "void z80SnoozeCycle(void)",
    // --- The reset button (`Z80Cpu.reset`), which keeps the general registers
    "void z80SoftReset(void)"
  ]) {
    if (!source.includes(snoozeApi)) {
      errors.push(`shared CPU source does not export: ${snoozeApi}`);
    }
  }
  // --- Machine hooks the Sinclair ZX80/ZX81 ULA added (`dev/ai/zx8081.md`, "Core decisions", C1-C3).
  // --- Each must default to a no-op, so a core that does not define it is unchanged.
  for (const hookDefault of [
    "#define Z80_REFRESH(address) ((void)(address))",
    "#define Z80_INT_ACK() ((void)0)",
    "#ifdef Z80_NMI_ACK_WAIT",
    // --- The Videoton TVC's M1 timing hook (`dev/ai/videoton-tvc.md`, "The shared Z80 hook H1"):
    // --- compiled only when defined, with the old memory-read delay as the fallback on both M1 paths
    "#ifdef Z80_DELAY_OPCODE_FETCH",
    "cpu.opCode = readOpcodeMemory(cpu.pc, m1Active);",
    "delayMemoryRead((uint16_t)(cpu.pc + 1));"
  ]) {
    if (!source.includes(hookDefault)) {
      errors.push(`shared CPU source does not declare the default-no-op hook: ${hookDefault}`);
    }
  }
  // --- The execution-history hooks: no-ops unless a core includes `z80-history.h`
  for (const hookDefault of [
    "#define Z80_HISTORY_EVENT(kind) ((void)0)",
    "#define Z80_HISTORY_BEGIN() ((void)0)",
    "#define Z80_HISTORY_COMMIT() ((void)0)"
  ]) {
    if (!source.includes(hookDefault)) {
      errors.push(`shared CPU source does not declare the default-no-op hook: ${hookDefault}`);
    }
  }
  // --- The access-profile hooks: no-ops unless a core includes `z80-profile.h`
  for (const hookDefault of [
    "#define Z80_PROFILE_FETCH(address, m1) ((void)0)",
    "#define Z80_PROFILE_READ(address) ((void)0)",
    "#define Z80_PROFILE_WRITE(address) ((void)0)",
    "#define Z80_PROFILE_END() ((void)0)",
    "#define Z80_PROFILE_MARK() ((void)0)",
    "#define Z80_PROFILE_ACK_END(nmi) ((void)0)",
    "#define Z80_PROFILE_HALT_END() ((void)0)",
    // --- The call tracker's (`dev/plans/PROFILER_PLAN.md` D9)
    "#define Z80_PROFILE_CALL(rst) ((void)0)",
    "#define Z80_PROFILE_RET() ((void)0)",
    "#define Z80_PROFILE_INT(nmi) ((void)0)"
  ]) {
    if (!source.includes(hookDefault)) {
      errors.push(`shared CPU source does not declare the default-no-op hook: ${hookDefault}`);
    }
  }
  return {
    path: sharedCpuSource,
    relativePath: relativeToRoot(sharedCpuSource),
    ok: errors.length === 0,
    errors
  };
}

function validateSharedSpectrumDeviceSources() {
  return Object.entries(sharedSpectrumDeviceSources).map(([id, path]) => ({
    id,
    path,
    relativePath: relativeToRoot(path),
    ok: existsSync(path),
    errors: existsSync(path) ? [] : [`shared Spectrum WASM ${id} source is missing at ${relativeToRoot(path)}`]
  }));
}

function validateModelContract(entry) {
  const errors = [];
  const sourceText = readText(entry.cpuAdapterSource);
  const build = require(entry.buildScript);

  if (!sourceText.includes(entry.include)) {
    errors.push(`${relativeToRoot(entry.cpuAdapterSource)} does not include the shared Z80/Z80N source '${entry.include}'`);
  }
  for (const include of entry.sharedDeviceIncludes ?? []) {
    if (!sourceText.includes(include)) {
      errors.push(`${relativeToRoot(entry.cpuAdapterSource)} does not include shared Spectrum device source '${include}'`);
    }
  }
  // --- Forbidden includes are searched in every C file of the core's source folder, since the
  // --- translation unit includes its siblings
  if ((entry.forbiddenIncludeFragments ?? []).length > 0) {
    const folder = dirname(entry.cpuAdapterSource);
    for (const file of readdirSync(folder).filter((name) => name.endsWith(".c") || name.endsWith(".h"))) {
      const lines = readText(resolve(folder, file)).split(/\r?\n/);
      for (const fragment of entry.forbiddenIncludeFragments) {
        const allowed = entry.allowedIncludeFragments ?? [];
        for (const line of lines.filter(
          (l) => l.trim().startsWith("#include") && l.includes(fragment) && !allowed.some((a) => l.includes(a))
        )) {
          errors.push(`${relativeToRoot(resolve(folder, file))} must not include '${line.trim()}'`);
        }
      }
    }
  }
  // --- History: a core that turns the hooks on (one header) defines all three (that header, again),
  // --- includes the recorder after them, provides every machine macro and exports the recorder
  const folderText = readdirSync(dirname(entry.cpuAdapterSource))
    .filter((name) => name.endsWith(".c") || name.endsWith(".h"))
    .map((name) => readText(resolve(dirname(entry.cpuAdapterSource), name)))
    .join("\n");
  const entryText = existsSync(entry.buildEntrySource) ? readText(entry.buildEntrySource) : "";
  const coreText = `${folderText}\n${entryText}`;
  const recordsHistory = coreText.includes(historyHeaderInclude);
  const definesHistoryHook = /#define\s+Z80_HISTORY_(EVENT|BEGIN|COMMIT)\b/.test(coreText);
  if (definesHistoryHook) {
    errors.push(
      `${relativeToRoot(entry.cpuAdapterSource)} defines a Z80_HISTORY_* hook itself; include '${historyHeaderInclude}', which defines all three`
    );
  }
  if (recordsHistory) {
    if (!coreText.includes(historySourceInclude)) {
      errors.push(`${entry.id} includes the history hooks but not the recorder '${historySourceInclude}'`);
    }
    for (const macro of historyMachineMacros) {
      if (!new RegExp(`#define\\s+${macro}\\b`).test(coreText)) {
        errors.push(`${entry.id} records history but does not define ${macro}`);
      }
    }
  }
  // --- Profile: the same shape as history - one header turns every hook on, the module follows the
  // --- machine's macros, and a core that defines one machine macro defines all of them (D1)
  const profiles = coreText.includes(profileHeaderInclude);
  const hookPattern = new RegExp(`#define\\s+Z80_PROFILE_(${profileHookNames.join("|")})\\b`);
  if (hookPattern.test(coreText)) {
    errors.push(
      `${relativeToRoot(entry.cpuAdapterSource)} defines a Z80_PROFILE_* hook itself; include '${profileHeaderInclude}', which defines them all`
    );
  }
  const definedProfileMacros = profileMachineMacros.filter((macro) => new RegExp(`#define\\s+${macro}\\b`).test(coreText));
  if (profiles || definedProfileMacros.length > 0) {
    if (!profiles) {
      errors.push(`${entry.id} defines profile machine macros but does not include the hooks '${profileHeaderInclude}'`);
    }
    if (!coreText.includes(profileSourceInclude)) {
      errors.push(`${entry.id} includes the profile hooks but not the module '${profileSourceInclude}'`);
    }
    for (const macro of profileMachineMacros) {
      if (!definedProfileMacros.includes(macro)) {
        errors.push(`${entry.id} profiles but does not define ${macro}`);
      }
    }
  }
  if (!sourceText.includes("#define Z80_EXTERNAL_BUS 1")) {
    errors.push(`${relativeToRoot(entry.cpuAdapterSource)} does not declare the external Z80 bus adapter`);
  }
  if (entry.mode === "z80n" && !sourceText.includes("z80SetZ80NMode(1")) {
    errors.push(`${relativeToRoot(entry.cpuAdapterSource)} does not enable Z80N mode`);
  }
  if (entry.mode === "z80" && sourceText.includes("z80SetZ80NMode(1")) {
    errors.push(`${relativeToRoot(entry.cpuAdapterSource)} unexpectedly enables Z80N mode`);
  }
  if (build.productionOutput !== entry.artifact) {
    errors.push(
      `${relativeToRoot(entry.buildScript)} productionOutput is ${relativeToRoot(build.productionOutput)}; expected ${relativeToRoot(entry.artifact)}`
    );
  }
  if (build.source !== undefined && build.source !== entry.buildEntrySource) {
    errors.push(
      `${relativeToRoot(entry.buildScript)} source is ${relativeToRoot(build.source)}; expected ${relativeToRoot(entry.buildEntrySource)}`
    );
  }
  for (const exportName of recordsHistory ? Z80_HISTORY_EXPORTS : []) {
    if (!build.productionExports.includes(exportName)) {
      errors.push(`${relativeToRoot(entry.buildScript)} records history but does not export '${exportName}'`);
    }
  }
  for (const exportName of profiles ? Z80_PROFILE_EXPORTS : []) {
    if (!build.productionExports.includes(exportName)) {
      errors.push(`${relativeToRoot(entry.buildScript)} profiles but does not export '${exportName}'`);
    }
  }
  for (const exportName of entry.requiredExports) {
    if (!build.productionExports.includes(exportName)) {
      errors.push(`${relativeToRoot(entry.buildScript)} does not export required CPU contract symbol '${exportName}'`);
    }
  }
  if (!existsSync(entry.artifact)) {
    errors.push(`${relativeToRoot(entry.artifact)} is missing; run the model WASM build first`);
  }

  return {
    id: entry.id,
    label: entry.label,
    mode: entry.mode,
    buildEntrySource: relativeToRoot(entry.buildEntrySource),
    cpuAdapterSource: relativeToRoot(entry.cpuAdapterSource),
    artifact: relativeToRoot(entry.artifact),
    artifactBytes: existsSync(entry.artifact) ? statSync(entry.artifact).size : 0,
    sharedCpuSource: relativeToRoot(sharedCpuSource),
    sharedDeviceIncludes: entry.sharedDeviceIncludes ?? [],
    forbiddenIncludeFragments: entry.forbiddenIncludeFragments ?? [],
    allowedIncludeFragments: entry.allowedIncludeFragments ?? [],
    recordsHistory,
    profiles,
    ok: errors.length === 0,
    errors
  };
}

function validateWasmCpuContract() {
  const shared = validateSharedCpuSource();
  const sharedSpectrumDevices = validateSharedSpectrumDeviceSources();
  const models = wasmCpuContract.map(validateModelContract);
  const errors = [
    ...shared.errors,
    ...sharedSpectrumDevices.flatMap(device => device.errors),
    ...models.flatMap(model => model.errors)
  ];
  return {
    shared,
    sharedSpectrumDevices,
    models,
    ok: errors.length === 0,
    errors
  };
}

function checkWasmCpuContract() {
  const report = validateWasmCpuContract();
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) {
    throw new Error(`WASM CPU contract failed with ${report.errors.length} issue(s).`);
  }
  return report;
}

if (require.main === module) {
  checkWasmCpuContract();
}

module.exports = {
  checkWasmCpuContract,
  sharedCpuSource,
  sharedSpectrumDeviceSources,
  validateWasmCpuContract,
  wasmCpuContract
};
