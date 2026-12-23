; Sample: Red Border
; Chapter: Your Workbench: Klive IDE, "Your First Program"
;
; The first program of the book. There, it ends in a loop that never ends; here, the shell waits for a key.

.module RedBorder
title: .defb "Red Border", $FF

run:
  ld hl,text
  call print_text
  ld a,2        ; 2 is red
  out ($fe),a   ; the border colour is the low three bits of port $FE
  ret

text:
  .defb 22, 2, 0, "ld a,2", 13, "out ($fe),a", 13, 13
  .defb "Port $FE sets the border colour,", 13, "and 2 is red.", $FF
.endmodule
