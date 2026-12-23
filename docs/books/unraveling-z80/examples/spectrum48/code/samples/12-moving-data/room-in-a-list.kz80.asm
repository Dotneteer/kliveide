; Sample: Making Room in a List
; Chapter: Moving Data, "When to Use Which"
;
; lddr moves four bytes up by one place, the last one first, and the new byte goes into the gap. The book
; has the list at $9000.

.module RoomInAList
title: .defb "Making Room in a List", $FF

run:
  ld hl,before_text
  call print_text
  ld hl,first_list
  ld de,list
  ld bc,7
  ldir            ; start with a fresh list
  call print_list

  ld hl,list+5    ; the last byte of the list
  ld de,list+6    ; the place above it
  ld bc,4         ; positions 2 to 5
  lddr            ; move them up, the last one first
  ld a,$25        ; the new byte
  ld (de),a       ; DE has come down to the gap: list+2

  ld hl,after_text
  call print_text
print_list:
  ld hl,list
  ld b,7
print_next:
  ld a,(hl)
  call print_hex
  call print_space
  inc hl
  djnz print_next
  ret

first_list:
  .defb $10, $20, $30, $40, $50, $60, $00
list:
  .defs 7
before_text:
  .defb 22, 2, 0, "Before:   ", $FF
after_text:
  .defb 13, "With $25: ", $FF
.endmodule
