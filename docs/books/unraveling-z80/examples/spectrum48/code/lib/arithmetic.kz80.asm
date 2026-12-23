; The arithmetic library: the routines of the chapter "A Small Arithmetic Library", and the two it builds
; on, mul8 and div16, from "Rotating, Shifting and Bit Tricks". The printing routines are here, too.

; ---- Bytes: multiply and divide

; HL = H * E, both unsigned.  Uses B and D.
mul8:
  ld d,0          ; DE = the multiplicand
  ld l,d          ; L = 0: the result starts empty
  ld b,8          ; eight bits of multiplier
mul8_loop:
  add hl,hl       ; double the result; H's top bit goes into C
  jr nc,mul8_skip ; a 0 bit: nothing to add
  add hl,de       ; a 1 bit: add the multiplicand
mul8_skip:
  djnz mul8_loop
  ret

; HL = HL / E, A = the remainder.  E must not be 0.  Uses B.
div16:
  xor a           ; the remainder starts at 0
  ld b,16         ; sixteen bits of dividend
div16_loop:
  add hl,hl       ; the dividend's top bit into C, a 0 into bit 0
  rla             ; ...and from C into the remainder
  jr c,div16_fit  ; a ninth bit: the divisor surely fits
  cp e
  jr c,div16_next ; the divisor does not fit: the bit stays 0
div16_fit:
  sub e           ; it fits: subtract it,
  inc l           ; and set the quotient bit
div16_next:
  djnz div16_loop
  ret

; ---- Words: multiply

; HL = BC * DE, the low 16 bits, signed or unsigned.
; Changes A, B and C.
mul16:
  ld a,b          ; the multiplier is in A and C
  ld b,16
  ld hl,0
mul16_loop:
  add hl,hl       ; double the result
  rl c
  rla             ; the multiplier's top bit into the carry
  jr nc,mul16_skip
  add hl,de
mul16_skip:
  djnz mul16_loop
  ret

; DEHL = BC * DE, unsigned, all 32 bits. Changes A.
umul32:
  ld hl,0
  ld a,16
umul32_loop:
  add hl,hl       ; double all 32 bits: first HL,
  rl e            ; then DE, with the carry from HL
  rl d            ; the multiplier's top bit into the carry
  jr nc,umul32_skip
  add hl,bc
  jr nc,umul32_skip
  inc de          ; carry into the upper half
umul32_skip:
  dec a
  jr nz,umul32_loop
  ret

; ---- Words: divide

; BC = BC / DE, HL = the remainder, unsigned.
; DE must not be 0. Changes A.
udiv16:
  ld a,b          ; the dividend is in A and C
  ld b,16
  ld hl,0         ; the remainder
udiv16_loop:
  sla c           ; the dividend's top bit...
  rla
  adc hl,hl       ; ...comes into the remainder
  jr c,udiv16_big ; 17 bits: the divisor surely fits
  sbc hl,de       ; C is 0 here
  jr nc,udiv16_fits
  add hl,de       ; it did not fit: put it back
  djnz udiv16_loop
  ld b,a
  ret

udiv16_big:
  or a            ; clear the carry for sbc
  sbc hl,de
udiv16_fits:
  inc c           ; a 1 in the quotient
  djnz udiv16_loop
  ld b,a          ; the quotient is in B and C again
  ret

; BC = BC / DE, HL = the remainder, signed. DE must not
; be 0. Changes A, D and E.
sdiv16:
  ld a,b
  push af         ; A holds the sign of the dividend
  xor d
  push af         ; S is the sign of the quotient
  bit 7,b
  call nz,neg_bc
  bit 7,d
  call nz,neg_de
  call udiv16
  pop af
  call m,neg_bc   ; the flags are back: S again
  pop af
  or a            ; the sign of the dividend
  ret p           ; else fall into neg_hl

; HL = -HL. Changes A.
neg_hl:
  xor a
  sub l
  ld l,a
  sbc a,a
  sub h
  ld h,a
  ret

neg_bc:
  xor a
  sub c
  ld c,a
  sbc a,a
  sub b
  ld b,a
  ret
neg_de:
  xor a
  sub e
  ld e,a
  sbc a,a
  sub d
  ld d,a
  ret

; ---- Print numbers

; Prints the character in A. Changes A and the second set
; of registers. IY must be $5C3A.
print_char:
  rst $10
  ret

; Prints A as two hex digits. Changes A.
print_hex:
  push af
  rrca
  rrca
  rrca
  rrca            ; the upper digit first
  call nibble
  pop af
nibble:
  and $0F
  cp 10           ; C is set for 0 to 9
  sbc a,$69
  daa
  jp print_char

; Prints HL in decimal, without leading zeros.
; Changes A, BC, DE and HL.
print_dec:
  ld c,0          ; no digit printed yet
  ld de,10000
  call dec_digit
  ld de,1000
  call dec_digit
  ld de,100
  call dec_digit
  ld de,10
  call dec_digit
  ld a,l          ; the last digit, even if it is 0
  jr dec_show

; Prints how often DE fits into HL. HL keeps the rest.
dec_digit:
  ld a,$FF
  or a            ; clear the carry
dec_again:
  inc a
  sbc hl,de
  jr nc,dec_again
  add hl,de       ; once too often: put it back
  ld b,a
  or c            ; 0, and nothing printed yet?
  ret z           ; a leading zero
  ld c,1
  ld a,b
dec_show:
  add a,'0'
  jp print_char

; Prints HL as a signed number. Changes A, BC, DE and HL.
print_signed:
  bit 7,h
  jr z,print_dec
  ld a,'-'
  call print_char
  call neg_hl
  jr print_dec

; ---- BCD

; Adds the BCD number at DE to the one at HL. B = the number
; of bytes, the lowest first. C = 1 if the sum was too long.
; Changes A, B, DE and HL.
add_bcd:
  or a            ; no carry into the first byte
add_bcd_loop:
  ld a,(de)
  adc a,(hl)
  daa
  ld (hl),a
  inc hl          ; none of the next three touches C
  inc de
  djnz add_bcd_loop
  ret

; Prints the BCD number whose highest byte is at HL.
; B = the number of bytes. Changes A, B and HL.
print_bcd:
  ld a,(hl)
  call print_hex
  dec hl
  djnz print_bcd
  ret

; CDE = HL in BCD: C has the first digit. Changes A, B and HL.
to_bcd:
  ld de,0
  ld bc,$1000     ; B = 16 rounds, C = 0
to_bcd_loop:
  add hl,hl       ; the next bit into the carry
  ld a,e
  adc a,a         ; double, and take the bit in
  daa             ; in decimal!
  ld e,a
  ld a,d
  adc a,a
  daa
  ld d,a
  ld a,c
  adc a,a
  daa
  ld c,a
  djnz to_bcd_loop
  ret

; ---- Fractions

; HL = BC * DE, all in 8.8, unsigned. The product must be
; less than 256. Changes A, D and E.
umul88:
  call umul32
  ld l,h          ; drop the lowest byte
  ld h,e
  ret
