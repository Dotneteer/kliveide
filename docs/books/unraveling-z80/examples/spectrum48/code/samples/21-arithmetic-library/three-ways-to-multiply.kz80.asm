; Sample: Three Ways to Multiply
; Chapter: A Small Arithmetic Library, "Making It Faster"
;
; Multiplies two bytes for a second with each of the three routines: the loop, the long version and the table. It
; prints how many hundreds of products each has finished.

.module ThreeWaysToMultiply
title: .defb "Three Ways to Multiply", $FF
FRAMES .equ $5C78 ; the ROM adds 1 to it 50 times a second

run:
  ld hl,text
  call print_text
  call make_squares
  ld hl,loop_text
  ld de,mul8
  call measure
  ld hl,long_text
  ld de,mul8_long
  call measure
  ld hl,table_text
  ld de,mul8_table

; HL = the name, DE = the routine.
measure:
  ld (multiply+1),de
  call print_text
  ld de,0         ; the hundreds
  halt            ; start with a new frame
  ld a,(FRAMES)
  add a,50
  ld (end_frame),a
next_hundred:
  push de
  ld b,100
next_product:
  push bc
  ld h,173
  ld e,45
multiply:
  call mul8       ; the address is replaced
  pop bc
  djnz next_product
  pop de
  inc de
  ld a,(end_frame)
  ld b,a
  ld a,(FRAMES)
  sub b           ; negative until the second is over
  jp m,next_hundred
  push hl         ; the last product
  ex de,hl
  call print_dec
  ld hl,product_text
  call print_text
  pop hl
  jp print_dec

; HL = H * E, unsigned. Changes D.
mul8_long:
  ld d,0
  ld l,d
  .loop 8         ; the assembler repeats these lines
  add hl,hl
  jr nc,$+3       ; over the next instruction
  add hl,de
  .endl
  ret

; HL = H * E, unsigned. Changes A, B, C, D and E.
mul8_table:
  ld a,h
  sub e
  jr nc,positive
  neg             ; the size of the difference
positive:
  ld c,a
  ld b,high(squares) ; BC: the square of a - b
  ld a,h
  add a,e
  ld l,a
  ld a,high(squares)
  adc a,0         ; a sum above 255 is on the next page
  ld h,a          ; HL: the square of a + b
  ld a,(bc)
  ld e,a
  ld a,(hl)
  sub e           ; the low bytes
  ld e,a
  inc b           ; inc leaves the borrow in C alone
  inc b
  inc h
  inc h
  ld a,(bc)
  ld d,a
  ld a,(hl)
  sbc a,d         ; the high bytes
  ld h,a
  ld l,e
  ret

; Fills the table of squares. Changes A, BC, DE and HL.
make_squares:
  ld hl,squares
  ld de,0         ; the entry
  ld bc,0         ; the step to the next one
store:
  ld (hl),e
  inc h
  inc h
  ld (hl),d       ; the high byte, two pages on
  dec h
  dec h
  bit 0,l
  jr z,even
  inc bc          ; after every odd n, a bigger step
even:
  ex de,hl
  add hl,bc
  ex de,hl
  inc hl
  ld a,h
  cp high(squares)+2
  jr nz,store
  ret

end_frame:
  .defb 0
text:
  .defb 22, 2, 0, "Hundreds of products a second,", 13, "and 173 x 45:", 13, $FF
loop_text:
  .defb 13, "The loop:         ", $FF
long_text:
  .defb 13, "The long version: ", $FF
table_text:
  .defb 13, "The table:        ", $FF
product_text:
  .defb "  ", $FF

  .align 256
squares:
  .defs 1024
.endmodule
