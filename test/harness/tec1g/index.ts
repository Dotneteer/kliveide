/**
 * TEC-1G test harness - the public surface. Import from here in tests:
 *
 *   import { createTec1gSession } from "../harness/tec1g";
 *
 * See README.md.
 */
export {
  createTec1gSession,
  memorySdImage,
  REPO_ROOT,
  TEC1G_DP,
  TEC1G_FONT,
  Tec1gTestSession,
  type RunLimit,
  type Tec1gSdImage,
  type Tec1gSessionOptions
} from "./session";
export { readTec1gMon3, tec1gMon3Path } from "./roms";
