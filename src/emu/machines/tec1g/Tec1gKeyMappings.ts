import type { KeyMapping } from "@abstractions/KeyMapping";

import { tec1KeyMappings } from "../tec1/Tec1KeyMappings";

/**
 * The host keyboard on the TEC-1G's hex keypad (`dev/plans/TEC1G_PLAN.md` §3.6, D12): the TEC-1's mapping, with Shift
 * on Fn (the TEC-1B's Shift is the 1G's Fn, both on D5). With CONFIG K on, the PC keyboard goes to the matrix instead
 * (milestone d).
 */
export const tec1gKeyMappings: KeyMapping = { ...tec1KeyMappings };
