; Sample: Reading the Keyboard
; Chapter: Talking to the Outside World, "Reading the Keyboard"
;
; Shows the key that read_key finds in the matrix, and the five bits of each half-row. SPACE is the fire key and
; ends the sample. wait_key and read_key are in lib/keyboard.kz80.asm.

.module ReadingTheKeyboard
title: .defb "Reading the Keyboard", $FF

run:
  ld hl,text
  call print_text
next_look:
  halt
  ld hl,rows_text
  call print_text
  ld b,$FE        ; the half-row of A8
next_row:
  push bc
  ld a,b
  call print_byte_hex
  call print_space
  pop bc
  ld c,$FE
  in a,(c)
  call print_five
  call new_line
  rlc b
  jr c,next_row

  ld hl,key_text
  call print_text
  call read_key
  call show_key
  ld a,$7F        ; only A15 is 0
  in a,($fe)      ; the address is $7FFE
  rra             ; bit 0, SPACE, into C
  jr nc,fire      ; 0 means pressed
  jr next_look

fire:
  jp back_to_menu

; Prints bits 4 to 0 of A. Keeps BC.
print_five:
  push bc
  rlca
  rlca
  rlca            ; bit 4 is at the top
  ld c,a
  ld b,5
print_bit:
  ld a,'0'
  rl c
  adc a,0
  call print_char
  djnz print_bit
  pop bc
  ret

; Prints the character that read_key gave. Changes A and HL.
show_key:
  ld hl,none_text
  or a
  jp z,print_text
  ld hl,caps_text
  dec a
  jp z,print_text
  ld hl,symbol_text
  dec a
  jp z,print_text
  add a,2
  ld hl,enter_text
  cp 13
  jp z,print_text
  call print_char
  ld hl,blanks_text
  jp print_text

text:
  .defb 22, 2, 0, "Press keys. SPACE ends.", 13, 13
  .defb "The eight half-rows, bits 4-0,", 13, "0 for a pressed key:", $FF
rows_text:
  .defb 22, 7, 0, $FF
key_text:
  .defb 22, 16, 0, "Key: ", 19, 1, $FF
none_text:
  .defb "none        ", 19, 0, $FF
caps_text:
  .defb "CAPS SHIFT  ", 19, 0, $FF
symbol_text:
  .defb "SYMBOL SHIFT", 19, 0, $FF
enter_text:
  .defb "ENTER       ", 19, 0, $FF
blanks_text:
  .defb "           ", 19, 0, $FF
.endmodule
