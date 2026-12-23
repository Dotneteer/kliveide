; Sample: Comparing Words
; Chapter: Arithmetic and Logic, "Comparing Two 16-Bit Numbers" and "Negating HL"
;
; sbc and add compare HL with DE and leave HL as it was. Then the same HL, negated.

.module ComparingWords
title: .defb "Comparing Words", $FF

run:
  ld hl,text
  call print_text
  ld ix,pairs
  ld b,4
next_pair:
  push bc
  ld l,(ix+0)
  ld h,(ix+1)
  ld e,(ix+2)
  ld d,(ix+3)
  push de
  push hl
  call print_dec  ; HL...
  pop hl
  pop de
  push de
  call compare
  push hl
  ld a,'='
  jr z,show_sign
  ld a,'<'
  jr c,show_sign
  ld a,'>'
show_sign:
  call print_space_char
  pop hl
  ex (sp),hl      ; HL = DE's number, HL's goes to the stack
  call print_dec  ; ...and DE
  ld hl,negate_text
  call print_text
  pop hl
  call negate
  call print_signed
  call new_line
  ld de,4
  add ix,de
  pop bc
  djnz next_pair
  ret

compare:
  or a            ; clear the carry
  sbc hl,de       ; HL - DE: Z if equal, C if HL < DE
  add hl,de       ; put HL back: C stays the same, Z is untouched
  ret

negate:
  xor a           ; A = 0, and the carry is cleared
  sub l           ; 0 - L, borrowing if L was not 0
  ld l,a
  sbc a,a         ; A = 0 - borrow: $00, or $FF after a borrow
  sub h           ; minus H
  ld h,a          ; HL = -HL
  ret

; Prints A with a space on each side.
print_space_char:
  push af
  call print_space
  pop af
  call print_char
  jp print_space

pairs:
  .defw 1000, 2000
  .defw 2000, 1000
  .defw 1234, 1234
  .defw 256, 255
text:
  .defb 22, 2, 0, "HL and DE, then -HL:", 13, 13, $FF
negate_text:
  .defb "  ", $FF
.endmodule
