; Sample: A Score in BCD
; Chapter: Arithmetic and Logic, "DAA: Decimal Arithmetic"
;
; Adds 1,750 points in every round to a score of six decimal digits. No division is needed to print it.

.module ScoreInBcd
title: .defb "A Score in BCD", $FF

run:
  ld hl,0
  ld (score),hl
  xor a
  ld (score+2),a
  ld hl,text
  call print_text
  ld b,10
next_round:
  push bc
  ld de,$1750     ; the points, in BCD
  call add_points
  ld hl,score+2
  ld b,3
  call print_bcd
  call new_line
  pop bc
  djnz next_round
  ret

add_points:
  ld hl,score     ; the score: three BCD bytes, lowest first
  ld a,(hl)
  add a,e         ; E: the two low digits of the points
  daa
  ld (hl),a
  inc hl
  ld a,(hl)
  adc a,d         ; D: the two high digits, plus the carry
  daa
  ld (hl),a
  inc hl
  ld a,(hl)
  adc a,0         ; only the carry is left to add
  daa
  ld (hl),a
  ret

score:
  .defs 3
text:
  .defb 22, 2, 0, "1750 points in each round:", 13, 13, $FF
.endmodule
