; Sample: Commands That Return
; Chapter: The Stack, "CALL and RET, Plate by Plate"
;
; The main loop puts its own address on the stack, so each command ends with a plain ret and lands there.

.module CommandsThatReturn
title: .defb "Commands That Return", $FF

run:
  ld hl,text
  call print_text
main_loop:
  ld de,main_loop
  push de         ; every command returns here
  call get_key
  ld hl,say_one   ; HL = the address of the command's routine
  cp '1'
  jr z,go_there
  ld hl,say_two
  cp '2'
  jr z,go_there
  ld hl,back_to_menu
  cp ' '
  ret nz          ; not a command: this ret goes to main_loop, too
go_there:
  jp (hl)

say_one:
  ld hl,one_text
  jp print_text
say_two:
  ld hl,two_text
  jp print_text

text:
  .defb 22, 2, 0, "Keys 1 and 2. SPACE ends.", $FF
one_text:
  .defb 22, 5, 0, "One  ", $FF
two_text:
  .defb 22, 5, 0, "Two  ", $FF
.endmodule
