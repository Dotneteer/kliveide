/*
 * What a Commodore core's build script lists for drive 8 (`src/emu/machines/commodore/common/wasm/drive8-host.h` and
 * the files with it), under the core's prefix: the exports, and the volatile statics a Klive state file leaves out.
 */

/** Drive 8's exports of one core: the drive and its ROM, the disk, the panel's fields, the two-CPU debugger, coverage */
function drive8HostExports(prefix) {
  return [
    "DriveRomPtr",
    "SetDrive8",
    "GetDrive8",
    "GetDrivePc",
    "SetDriveCoverage",
    "DriveCoveragePtr",
    // --- The two-CPU debugger (IDE_INTEGRATION.md step 7g)
    "SetDebugTarget",
    "GetDebugTarget",
    "GetStopCpu",
    "DriveBreakpointFlagsPtr",
    "GetPositionExact",
    "GetDriveCycles",
    "DrivePeek",
    "DriveRamPtr",
    "GetDriveHalfTrack",
    "GetDriveVia2PortB",
    "DiskTrackPtr",
    "DiskTrackBytes",
    "DiskSetTrackBits",
    "DiskInsert",
    "DiskEject",
    "DiskFlush",
    "DiskGetTrackBits",
    "DiskIsDirty",
    "DiskIsInserted",
    "DiskChange",
    "DiskClearDirty",
    "DiskChangeCycles",
    "DiskSetWriteProtected",
    "GetViaField",
    "GetDriveField"
  ].map((name) => `${prefix}${name}`);
}

/**
 * The volatile statics: the debugger's state for the two CPUs (the machine CPU's access log and capture flag are
 * `m6502AccessLogVolatileSymbols`'), the drive's coverage, a tool's observation, and its sounds, which are sound
 * output. Not `<prefix>SyncHeld`: whether the CPU waits at its opcode fetch is machine state.
 */
function drive8HostVolatileSymbols(prefix) {
  return [
    "DriveAccessLog",
    "DriveBreakpointFlags",
    "DebugTarget",
    "RunMask",
    "RunAccessMask",
    "DriveWatch",
    "DriveHalt",
    "DriveLogShown",
    "OtherStop",
    "StopCpu",
    "DriveCoverageOn",
    "DriveCoverage",
    "DriveSound"
  ].map((name) => `${prefix}${name}`);
}

/** The C files of drive 8's part of a core, for the build scripts' list of sources */
const DRIVE8_HOST_SOURCES = ["drive8-host.h", "drive8-exports.c", "drive8-debug.c", "drive8-coverage.c"];

module.exports = { drive8HostExports, drive8HostVolatileSymbols, DRIVE8_HOST_SOURCES };
