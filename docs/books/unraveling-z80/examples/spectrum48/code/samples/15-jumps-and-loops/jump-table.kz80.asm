; Sample: A Jump Table
; Chapter: Jumps, Loops and Calls, "Switch: The Jump Table"
;
; The keys 0 to 3 are commands: stop, go, left and right. A table finds the routine of each, and the square
; obeys.

.module JumpTable
title: .defb "A Jump Table", $FF
ROW .equ $5940    ; the colours of row 10

run:
  ld hl,text
  call print_text
  ld hl,ROW+16
  ld (square),hl
  ld (hl),%00010000
  xor a
  ld (going),a
next_frame:
  halt
  call read_key
  cp ' '
  jp z,back_to_menu
  sub '0'
  call command
  ld a,(going)
  or a
  jr z,next_frame
  ld hl,timer
  dec (hl)
  jr nz,next_frame
  ld (hl),4       ; a step in every fourth frame
  ld hl,(square)
  ld (hl),%00111000
  ld a,(direction)
  add a,l
  and %00011111   ; stay in the row
  or low(ROW)
  ld l,a
  ld (hl),%00010000
  ld (square),hl
  jr next_frame

command:
; A = the command, 0 to 3
  cp 4
  ret nc          ; not a command: ignore it
  add a,a         ; two bytes per entry
  ld l,a
  ld h,0
  ld de,commands
  add hl,de       ; HL = the address of the entry
  ld a,(hl)       ; the routine's address, low byte first
  inc hl
  ld h,(hl)
  ld l,a          ; HL = the routine's address
  jp (hl)         ; and go there
commands:
  .defw cmd_stop, cmd_go, cmd_left, cmd_right

cmd_stop:
  xor a
  ld (going),a
  ret
cmd_go:
  ld a,1
  ld (going),a
  ret
cmd_left:
  ld a,-1
  ld (direction),a
  ret
cmd_right:
  ld a,1
  ld (direction),a
  ret

going:
  .defb 0
direction:
  .defb 1
timer:
  .defb 4
square:
  .defw ROW+16
text:
  .defb 22, 2, 0, "0 stop  1 go  2 left  3 right", 13, "SPACE ends.", $FF
.endmodule
