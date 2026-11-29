/**
 * C64 test harness - the public surface. Import from here in tests:
 *
 *   import { createC64Session } from "../harness/c64";
 *
 * See README.md.
 */
export { C64Session, createC64Session, createTestRomSession, KERNAL_KEY_WAIT, type RunLimit } from "./session";
export { C64_KEYS, keysForChar, type C64Key } from "./keys";
export { buildTestRom, program, stores, TEST_ROM_BASE, type TestRomOptions } from "./testRom";
