; Sample: Scores
; Chapter: A Small Arithmetic Library, "Scores" and "From Binary to BCD"
;
; Adds 275 points in every round to a score of six digits, as BCD, and converts a binary number to BCD.

.module Scores
title: .defb "Scores", $FF

run:
  ld hl,text
  call print_text
  ld hl,0
  ld (score),hl
  xor a
  ld (score+2),a
  ld b,8
next_round:
  push bc
  ld hl,score
  ld de,points
  ld b,3
  call add_bcd
  ld hl,score+2   ; the highest byte
  ld b,3
  call print_bcd
  call new_line
  pop bc
  djnz next_round

  ld hl,binary_text
  call print_text
  ld hl,54321
  call to_bcd
  ld a,c
  call print_hex
  ld a,d
  call print_hex
  ld a,e
  jp print_hex

score:
  .defs 3
points:
  .defb $75, $02, $00 ; 275, the lowest byte first
text:
  .defb 22, 2, 0, "275 points in each round:", 13, 13, $FF
binary_text:
  .defb 13, "54321 in BCD: ", $FF
.endmodule
