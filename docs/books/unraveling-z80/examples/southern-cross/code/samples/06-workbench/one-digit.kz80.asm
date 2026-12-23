; Sample: One Digit
; Chapter: Your Workbench: Klive IDE, "The Same Idea on the Southern Cross"
;
; Lights a 1 on the leftmost digit and halts. Nothing can wake the CPU, so the way out is RESET (F12 on
; your keyboard): it brings the monitor back, and Fn, then 0, starts the menu again.

.module OneDigit
run:
  ld a,0
  out ($85),a     ; every digit off
  ld a,%00000110  ; segments b and c: the digit 1
  out ($84),a     ; into the segment latch
  ld a,%00100000  ; bit 5: the leftmost digit
  out ($85),a     ; into the digit latch: the 1 lights
  halt            ; stop here; the HALT light comes on
.endmodule
