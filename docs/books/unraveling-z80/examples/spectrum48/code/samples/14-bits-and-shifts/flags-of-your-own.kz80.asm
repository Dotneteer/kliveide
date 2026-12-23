; Sample: Flags of Your Own
; Chapter: Rotating, Shifting and Bit Tricks, "One Bit at a Time: BIT, SET and RES"
;
; Bit 0 of an object's last byte says "alive", and bit 2 "moved". The loop clears "moved", but only in the objects
; that are alive.

.module FlagsOfYourOwn
title: .defb "Flags of Your Own", $FF

run:
  ld hl,text
  call print_text
  ld hl,first_flags
  ld de,flags
  ld bc,4
  ldir
  ld b,4
  ld ix,flags-3   ; (ix+3) is the first object's flags
next_object:
  push bc
  ld a,(ix+3)
  call print_flags
  bit 0,(ix+3)    ; is the object alive?
  jr z,not_alive  ; no: leave it alone
  res 2,(ix+3)    ; yes: clear its "moved" flag
not_alive:
  ld hl,then_text
  call print_text
  ld a,(ix+3)
  call print_flags
  call new_line
  inc ix          ; only the flags of each object are here
  pop bc
  djnz next_object
  ret

; Prints the low four bits of A.
print_flags:
  ld c,a
  ld b,4
  .loop 4
  rl c            ; the upper four are not used
  .endl
print_bit:
  ld a,'0'
  rl c
  adc a,0
  call print_char
  djnz print_bit
  ret

first_flags:
  .defb %0101, %0100, %0001, %0111
flags:
  .defs 4
text:
  .defb 22, 2, 0, "Bit 0: alive   Bit 2: moved", 13, 13, $FF
then_text:
  .defb " -> ", $FF
.endmodule
