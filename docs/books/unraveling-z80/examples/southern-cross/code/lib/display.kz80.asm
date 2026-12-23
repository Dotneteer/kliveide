; The six digits. scan, display and patterns are from "Talking to the Outside World", one_digit is from
; "Interrupts at Work", and two_digits from "Putting It All Together".

; Shows the six patterns at display once, the leftmost first.
; Changes A, B, C, HL and the flags.
scan:
  ld hl,display
  ld c,%00100000  ; bit 5: the leftmost digit
digit:
  ld a,(hl)
  out ($84),a     ; its segments, while all digits are dark
  ld a,c
  out ($85),a     ; light the digit
  ld b,0
hold:
  djnz hold       ; 256 rounds: about 0.8 ms
  xor a
  out ($85),a     ; dark again
  inc hl
  srl c           ; the next digit to the right
  jr nz,digit     ; until the 1 falls out of bit 0
  ret

; Puts the patterns of A's two digits at DE. Changes A and DE.
two_digits:
  push af
  rrca
  rrca
  rrca
  rrca
  call one_digit
  pop af
  jr one_digit

; Stores the pattern of A's low digit at DE, and moves DE on.
; Changes A.
one_digit:
  push hl
  push bc
  and $0F
  ld c,a
  ld b,0
  ld hl,patterns
  add hl,bc
  ld a,(hl)       ; the segments of this digit
  ld (de),a
  inc de
  pop bc
  pop hl
  ret

; Makes all six digits dark. Changes A, B and HL.
clear_display:
  ld hl,display
  ld b,6
  xor a
clear_next:
  ld (hl),a
  inc hl
  djnz clear_next
  ret

display:
  .defb 0, 0, 0, 0, 0, 0
patterns:         ; the segments of 0 to F
  .defb $3F, $06, $5B, $4F, $66, $6D, $7D, $07
  .defb $7F, $6F, $77, $7C, $39, $5E, $79, $71
