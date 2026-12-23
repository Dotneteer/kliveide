; Sample: Border Stripes
; Chapter: Your Workbench: Klive IDE, "Counting T-States"
;
; Changes the border colour every 35 T-states, so the stripes show how far the beam gets meanwhile.
; The book's loop takes 34 T-states and never ends. This one counts 256 rounds with djnz, which
; takes a T-state more than jr, and then looks at the keyboard. Beside the picture, the ULA makes the CPU wait,
; and the stripes are longer.

.module BorderStripes
title: .defb "Border Stripes", $FF

run:
  ld hl,text
  call print_text
  call show_footer
  call wait_let_go
start:
  di            ; nothing may interrupt the loop
  ld c,0        ; the colour
again:
  ld b,0        ; 256 rounds
  ld a,c
loop:
  out ($fe),a   ; set the border colour (11 T-states)
  inc a         ; the next colour (4)
  and 7         ; keep it between 0 and 7 (7)
  djnz loop     ; and again (13)
  ld c,a
  call any_key
  jr z,again
  ei
  jp back_to_menu

text:
  .defb 22, 2, 0, "Each stripe is 35 T-states of", 13, "the CPU's time.", $FF
.endmodule
