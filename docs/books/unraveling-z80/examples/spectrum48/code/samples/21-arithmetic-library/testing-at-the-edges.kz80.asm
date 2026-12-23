; Sample: Testing at the Edges
; Chapter: A Small Arithmetic Library, "The Whole Shelf"
;
; Seven numbers where bugs live, in all 49 pairs. For each pair, two tests: the quotient times the divisor plus
; the remainder must give the dividend, and mul16 must agree with the low half of umul32. A division by 0 is
; left out.

.module TestingAtTheEdges
title: .defb "Testing at the Edges", $FF

run:
  ld hl,text
  call print_text
  ld hl,0
  ld (good),hl
  ld (bad),hl
  di              ; the ROM's interrupt routine writes through IY
  ld ix,edges
  ld b,7
next_first:
  push bc
  ld iy,edges
  ld b,7
next_second:
  push bc
  call test_product
  call count_test
  ld a,(iy+0)
  or (iy+1)
  jr z,no_division
  call test_division
  call count_test
no_division:
  ld de,2
  add iy,de
  pop bc
  djnz next_second
  ld de,2
  add ix,de
  pop bc
  djnz next_first

  ld iy,$5C3A     ; the ROM needs it to print, too
  ei
  ld hl,(good)
  call print_dec
  ld hl,bad_text
  call print_text
  ld hl,(bad)
  jp print_dec

; Z = 1 when mul16 and umul32 agree about the pair.
test_product:
  call get_pair
  push bc
  push de
  call umul32
  pop de
  pop bc
  push hl
  call mul16
  pop de
  or a
  sbc hl,de
  ret

; Z = 1 when quotient * divisor + remainder is the dividend, and the remainder is below the divisor.
test_division:
  call get_pair
  push de
  call udiv16
  pop de
  or a
  sbc hl,de
  add hl,de
  jr c,rest_ok
  or 1            ; Z = 0: the remainder is too big
  ret
rest_ok:
  push hl
  call mul16
  pop de
  add hl,de
  ld e,(ix+0)
  ld d,(ix+1)
  or a
  sbc hl,de
  ret

get_pair:
  ld c,(ix+0)
  ld b,(ix+1)
  ld e,(iy+0)
  ld d,(iy+1)
  ret

; Counts a test: passed if Z = 1.
count_test:
  ld hl,good
  jr z,count_it
  ld hl,bad
count_it:
  inc (hl)        ; fewer than 256 tests
  ret

edges:
  .defw 0, 1, 255, 256, 32767, 32768, 65535
good:
  .defw 0
bad:
  .defw 0
text:
  .defb 22, 2, 0, "Seven edges, in all 49 pairs.", 13, 13, "Tests passed: ", $FF
bad_text:
  .defb 13, "Tests failed: ", $FF
.endmodule
