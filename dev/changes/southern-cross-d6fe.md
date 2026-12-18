---
type: feature
highlight: "**The Southern Cross**, a Z80 trainer with six seven-segment digits and a hex keypad."
---

**The Southern Cross**: Craig R. S. Jones's Z80 single-board computer with its SCM 1.8 monitor. It has
no screen, so the emulator shows its front panel: six seven-segment digits that look as a multiplexed
display looks to the eye, the HALT light, and the hex keypad, which you click or type on the PC
keyboard. The speaker plays through the Audio Mixer, and Machine › SLOW Clock runs the board's slow
clock. Create a Southern Cross project, write it with `.model SouthernCross` and the monitor's
system-call names, then Run, Debug, or export it as Intel HEX; File › Open runs `.hex` programs. The
new I/O Log document lists every port access with the board's names for its ports and bits, the
Southern Cross Ports panel shows the display latches and the keypad, and the monitor ROM is annotated
from its own source.
