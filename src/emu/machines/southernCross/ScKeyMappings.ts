import type { KeyMapping } from "@abstractions/KeyMapping";

/**
 * The host keyboard on the Southern Cross keypad (`dev/plans/SOUTHERN_CROSS_PLAN.md` D7): the digits
 * and A-F on their keys and the numeric keypad, Enter or G is Fn, Tab is AD, `+`/`=` is +, `-`/`_`
 * is -, and F12 is RESET.
 */
export const scKeyMappings: KeyMapping = {
  Digit0: "N0",
  Digit1: "N1",
  Digit2: "N2",
  Digit3: "N3",
  Digit4: "N4",
  Digit5: "N5",
  Digit6: "N6",
  Digit7: "N7",
  Digit8: "N8",
  Digit9: "N9",
  Numpad0: "N0",
  Numpad1: "N1",
  Numpad2: "N2",
  Numpad3: "N3",
  Numpad4: "N4",
  Numpad5: "N5",
  Numpad6: "N6",
  Numpad7: "N7",
  Numpad8: "N8",
  Numpad9: "N9",
  KeyA: "A",
  KeyB: "B",
  KeyC: "C",
  KeyD: "D",
  KeyE: "E",
  KeyF: "F",
  Enter: "Fn",
  NumpadEnter: "Fn",
  KeyG: "Fn",
  Tab: "Ad",
  Equal: "Plus",
  NumpadAdd: "Plus",
  Minus: "Minus",
  NumpadSubtract: "Minus",
  F12: "Reset"
};
