; Sample: A Pointer with an Offset
; Chapter: The Registers, "IX and IY: Pointers with an Offset"
;
; IX points to the record of the second character, and one instruction reaches the first one's. The
; book has the records at $9000.

.module PointerWithAnOffset
title: .defb "A Pointer with an Offset", $FF

run:
  ld hl,text
  call print_text
  ld ix,records+3 ; this character's record
  ld a,(ix+0)   ; its x position, 52
  sub (ix-3)    ; minus the previous character's x position, 40
                ; A is now 12
  jp print_byte

records:
  .defb 40, 100, 1  ; x, y and state of the first character
  .defb 52, 100, 1  ; and of the second
text:
  .defb 22, 2, 0, "The first character is at 40,", 13, "the second at 52.", 13, 13
  .defb "The distance, by IX: ", $FF
.endmodule
