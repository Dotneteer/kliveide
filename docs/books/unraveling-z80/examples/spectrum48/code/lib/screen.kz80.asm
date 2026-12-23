; The screen: text, colours and the address of a pixel.
;
; Text goes to the ROM's print routine through print_char, so a text can hold the ROM's control codes:
;   13          a new line
;   16, ink     17, paper     19, bright (1 or 0)
;   22, row, column           rows 0 to 21, columns 0 to 31
; A text ends with $FF, because a 0 may be a row, a column or a colour.

; Prints the characters from HL, up to $FF.
print_text:
  ld a,(hl)
  cp $FF
  ret z
  call print_char
  inc hl
  jr print_text

; Moves to the start of the next line. Changes A.
new_line:
  ld a,13
  jp print_char

; Prints a space. Changes A.
print_space:
  ld a,' '
  jp print_char

; Prints A in decimal. Changes A, BC, DE and HL.
print_byte:
  ld l,a
  ld h,0
  jp print_dec

; Prints HL as four hex digits after a $. Changes A.
print_word_hex:
  ld a,'$'
  call print_char
  ld a,h
  call print_hex
  ld a,l
  jp print_hex

; Prints A as two hex digits after a $. Changes A.
print_byte_hex:
  push af
  ld a,'$'
  call print_char
  pop af
  jp print_hex

; HL = the address of the byte in line B, column C. Changes A.
line_address:
  ld a,b
  and %00000111   ; y2 to y0
  ld h,a
  ld a,b
  rra
  rra
  rra
  and %00011000   ; y7 and y6
  or h
  or %01000000    ; the screen begins at $4000
  ld h,a
  ld a,b
  add a,a
  add a,a
  and %11100000   ; y5 to y3
  or c
  ld l,a
  ret

; Gives all 768 cells the colour A. Changes BC, DE and HL.
colour_screen:
  ld hl,$5800
  ld de,$5801
  ld bc,767
  ld (hl),a
  ldir
  ret
