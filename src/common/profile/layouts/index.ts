import { c64ProfileLayout } from "./c64";
import { epProfileLayout } from "./ep";
import { ht1080zProfileLayout } from "./ht1080z";
import type { ProfileLayout } from "./profileLayout";
import { samProfileLayout } from "./sam";
import { scProfileLayout } from "./sc";
import { tec1ProfileLayout } from "./tec1";
import { tec1gProfileLayout } from "./tec1g";
import { mbc2ProfileLayout } from "./mbc2";
import { RC2014_ZED_PROFILE, rc2014ProfileLayout, rc2014ZedProfileLayout } from "./rc2014";
import { scorpionProfileLayout, sp128ProfileLayout } from "./sp128";
import { sp48ProfileLayout } from "./sp48";
import { spp3eProfileLayout } from "./spp3e";
import { timexProfileLayout } from "./timex";
import { tvcProfileLayout } from "./tvc";
import { vic20ProfileLayout } from "./vic20";
import { z88ProfileLayout } from "./z88";
import { zx8081ProfileLayout } from "./zx8081";
import { zxnextProfileLayout } from "./zxnext";

/*
 * The per-core profile layouts (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` §4.2), by machine id:
 * models share their core's layout, as they share its history context decoder.
 */
const layouts: Record<string, ProfileLayout> = {
  sp48: sp48ProfileLayout,
  timex: timexProfileLayout,
  sp128: sp128ProfileLayout,
  scorpion: scorpionProfileLayout,
  spp3e: spp3eProfileLayout,
  z88: z88ProfileLayout,
  zxnext: zxnextProfileLayout,
  zx80: zx8081ProfileLayout,
  zx81: zx8081ProfileLayout,
  ht1080z: ht1080zProfileLayout,
  tvc: tvcProfileLayout,
  ep: epProfileLayout,
  sam: samProfileLayout,
  scross: scProfileLayout,
  tec1: tec1ProfileLayout,
  tec1g: tec1gProfileLayout,
  mbc2: mbc2ProfileLayout,
  rc2014: rc2014ProfileLayout,
  [RC2014_ZED_PROFILE]: rc2014ZedProfileLayout,
  c64: c64ProfileLayout,
  vic20: vic20ProfileLayout
};

/** The profile layout of a machine; undefined for a machine whose core does not profile */
export function profileLayoutOf(machineId: string | undefined): ProfileLayout | undefined {
  return machineId ? layouts[machineId] : undefined;
}
