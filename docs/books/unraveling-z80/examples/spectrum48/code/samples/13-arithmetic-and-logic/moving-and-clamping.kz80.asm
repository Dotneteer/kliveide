; Sample: Moving and Clamping
; Chapter: Arithmetic and Logic, "Example: Moving and Clamping a Position"
;
; Moves a position to the right by its speed, and stops it at the edge, $0200. The first position is the
; one in the book's figure.

.module MovingAndClamping
title: .defb "Moving and Clamping", $FF

run:
  ld hl,text
  call print_text
  ld hl,$01F0     ; the x position
  call show_move
  ld hl,$01A0     ; the book's other example
show_move:
  push hl
  call print_word_hex
  ld hl,plus_text
  call print_text
  pop hl
  call move
  call print_word_hex
  jp new_line

move:
  ld de,$0030     ; the speed
  add hl,de       ; move: HL = $0220
  ld de,$0200     ; the right edge
  or a            ; clear the carry
  sbc hl,de       ; compare with the edge...
  add hl,de       ; ...and put HL back
  jr c,inside     ; C: HL is below the edge
  ex de,hl        ; otherwise take the edge itself
inside:
  ret

text:
  .defb 22, 2, 0, "The edge is at $0200:", 13, 13, $FF
plus_text:
  .defb " + $0030 -> ", $FF
.endmodule
