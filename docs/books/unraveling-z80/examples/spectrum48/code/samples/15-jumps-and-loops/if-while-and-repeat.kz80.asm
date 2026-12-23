; Sample: If, While and Repeat
; Chapter: Jumps, Loops and Calls, "Structuring Programs" and "Conditional Calls and Returns"
;
; The absolute value of a number, the length of a text, and the first character that is not a blank.

.module IfWhileAndRepeat
title: .defb "If, While and Repeat", $FF

run:
  ld hl,if_text
  call print_text
  ld a,-42
  call absolute
  call print_byte
  ld hl,while_text
  call print_text
  ld hl,string
  call strlen
  ld a,b
  call print_byte
  ld hl,repeat_text
  call print_text
  ld hl,string
  call skip_blanks
  call show
  xor a
  jp show         ; a 0 prints nothing

absolute:
  or a            ; S = bit 7 of A
  jp p,positive   ; not negative: skip the next line
  neg             ; A = -A
positive:
  ret

; HL = a text that ends with 0. Returns its length in B.
strlen:
  ld b,0
  jr strlen_test  ; test before the first round
strlen_next:
  inc hl
  inc b
strlen_test:
  ld a,(hl)
  or a            ; the 0 at the end?
  jr nz,strlen_next
  ret

; Returns the first character from HL that is not a blank in A.
skip_blanks:
  ld a,(hl)
  inc hl          ; changes no flags
  cp ' '
  jr z,skip_blanks ; still a blank: once more
  ret

; Prints the character in A, unless it is 0.
show:
  or a            ; Z set when A is 0
  ret z           ; nothing to print
  call print_char ; print it
  ret

string:
  .defb "   Z80", 0
if_text:
  .defb 22, 2, 0, "If:     the size of -42 is ", $FF
while_text:
  .defb 13, "While:  the length of", 13, "        '   Z80' is ", $FF
repeat_text:
  .defb 13, "Repeat: its first letter is ", $FF
.endmodule
