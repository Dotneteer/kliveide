; Sample: Watching MEMPTR
; Chapter: Index Registers and Hidden Corners, "MEMPTR: The Register Nobody Told You About"
;
; The same `bit 0,(hl)` leaves different flags 5 and 3, because of the address in the instruction before it.

.module WatchingMemptr
title: .defb "Watching MEMPTR", $FF

run:
  ld hl,first_text
  call print_text
  ld a,($2800)    ; MEMPTR = $2801
  bit 0,(hl)      ; flags 5 and 3 = bits 13 and 11 of MEMPTR
  push af
  pop bc          ; the flags are in C now
  ld a,c
  and %00101000   ; only flags 5 and 3
  call print_byte_hex

  ld hl,second_text
  call print_text
  ld a,($0000)    ; MEMPTR = $0001
  bit 0,(hl)
  push af
  pop bc
  ld a,c
  and %00101000
  jp print_byte_hex

first_text:
  .defb 22, 2, 0, "Flags 5 and 3 after bit 0,(hl)", 13, 13, "ld a,($2800) before it: ", $FF
second_text:
  .defb 13, "ld a,($0000) before it: ", $FF
.endmodule
