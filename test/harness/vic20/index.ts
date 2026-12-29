/**
 * VIC-20 test harness - the public surface. Import from here in tests:
 *
 *   import { createVic20Session } from "../harness/vic20";
 *
 * See README.md.
 */
export {
  createTestRomSession,
  createVic20Session,
  KERNAL_KEY_WAIT,
  VIC20_MAP,
  VIC20_MODELS,
  VIC20_RAM,
  Vic20Session,
  type RunLimit,
  type Vic20Model
} from "./session";
export { keysForChar, VIC20_KEYS, type Vic20Key } from "./keys";
export { buildTestRom, program, STORE_ROUTINE, storeRoutine, stores, TEST_ROM_BASE, type TestRomOptions } from "../commodore/testRom";
