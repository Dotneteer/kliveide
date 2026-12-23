; Sample: Painting the Stack
; Chapter: The Stack, "How Much Stack?"
;
; Paints a stack of 128 bytes, lets a recursive routine use it for a while, and counts the bytes that nobody
; touched. The interrupts of the ROM use the same stack.

.module PaintingTheStack
title: .defb "Painting the Stack", $FF

run:
  ld (old_sp),sp
start:
  ld sp,stack_top ; one past the last byte of the area
  ld hl,stack_bottom
  ld b,stack_top-stack_bottom
paint:
  ld (hl),$A5     ; the marker
  inc hl
  djnz paint
  ld b,50         ; long enough for some interrupts
work:
  push bc
  ld hl,place_text
  call print_text
  ld hl,65535
  call Recursion.print_dec
  pop bc
  djnz work
  call unused
  ld sp,(old_sp)
  ld hl,text
  call print_text
  ld h,b
  ld l,c
  jp print_dec

unused:
; Returns BC = the number of stack bytes never used.
  ld hl,stack_bottom ; the lowest address of the area
  ld bc,0
  ld a,$A5        ; the marker
check:
  cp (hl)
  jr nz,checked   ; something was written here
  inc hl
  inc bc
  jr check
checked:
  ret

old_sp:
  .defw 0
place_text:
  .defb 22, 2, 0, "Recursion prints ", $FF
text:
  .defb 13, 13, "The stack has 128 bytes.", 13, "Never used: ", $FF
stack_bottom:
  .defs 128       ; room for 64 words
stack_top:
.endmodule
