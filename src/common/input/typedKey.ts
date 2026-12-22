/**
 * What a host key press means to a machine that takes characters, not key positions (`keyboardMode: "characters"`,
 * `dev/plans/Z80_MBC2_PLAN.md` §3.2): the parts of a `KeyboardEvent` that say what was typed.
 */
export type TypedKey = {
  /** `KeyboardEvent.key`: the character on the host's layout, or a key's name (`Enter`, `ArrowUp`) */
  key: string;
  ctrl?: boolean;
  alt?: boolean;
};
