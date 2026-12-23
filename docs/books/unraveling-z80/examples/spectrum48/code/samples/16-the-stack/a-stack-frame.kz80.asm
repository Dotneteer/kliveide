; Sample: A Stack Frame
; Chapter: The Stack, "Stack Frames with IX" and "Parameters on the Stack"
;
; sum_block takes the address and the length of a block from the stack, and keeps its sum there, in a local
; variable. print_top takes its one parameter from the stack and removes it.

.module AStackFrame
title: .defb "A Stack Frame", $FF

run:
  ld hl,text
  call print_text
  ld hl,block
  push hl         ; the first parameter: the address
  ld hl,20
  push hl         ; the second: the length
  call sum_block  ; HL = the sum
  pop af          ; take both parameters off the stack
  pop af
  push hl         ; the parameter of print_top
  call print_top
  ret

; Prints the number that the caller pushed, and takes it off the stack.
print_top:
  pop hl          ; the return address
  ex (sp),hl      ; HL = the parameter, the return address on top
  jp print_dec

; Adds the bytes of a block. Pushed by the caller: the block's
; address, then its length, 1 to 255. Returns HL = the sum.
; Changes A, B, DE and the flags.
sum_block:
  push ix         ; keep the caller's IX
  ld ix,0
  add ix,sp       ; IX = SP: the frame starts here
  ld hl,0
  push hl         ; a local variable: the sum, 0 at first
  ld e,(ix+6)     ; the first parameter, the address
  ld d,(ix+7)
  ld b,(ix+4)     ; the second, the length
sum_next:
  ld a,(de)
  add a,(ix-2)    ; add the byte to the sum's low half
  ld (ix-2),a
  jr nc,no_carry
  inc (ix-1)      ; and the carry to its high half
no_carry:
  inc de
  djnz sum_next
  ld l,(ix-2)     ; the result
  ld h,(ix-1)
  ld sp,ix        ; drop the local variables
  pop ix          ; the caller's IX
  ret

block:
  .defb 10, 20, 30, 40, 50, 60, 70, 80, 90, 100
  .defb 110, 120, 130, 140, 150, 160, 170, 180, 190, 200
text:
  .defb 22, 2, 0, "10+20+30+...+200 = ", $FF
.endmodule
