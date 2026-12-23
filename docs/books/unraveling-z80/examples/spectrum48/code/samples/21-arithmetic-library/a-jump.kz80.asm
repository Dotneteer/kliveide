; Sample: A Jump
; Chapter: A Small Arithmetic Library, "A Jump"
;
; A small square jumps whenever it stands on the ground. Its height and its speed are fixed-point numbers, 8.8, and
; jump_step moves it once in every frame.

.module AJump
title: .defb "A Jump", $FF

run:
  call show_footer
  call wait_let_go
  ld hl,$5800+20*32 ; the ground: row 20
  ld b,32
ground:
  ld (hl),%00100000
  inc hl
  djnz ground
next_frame:
  halt
  ld c,0
  call draw       ; take the square away
  call jump_step
  ld hl,(speed)
  ld a,h
  or l
  jr nz,jumping
  ld hl,-3*256    ; on the ground: jump again
  ld (speed),hl
jumping:
  ld c,$FF
  call draw
  call any_key
  jr z,next_frame
  jp back_to_menu

; Draws eight lines of C, from the line of height, in column 15.
draw:
  ld a,(height+1)
  ld b,a
  ld e,8
draw_line:
  push bc
  ld a,c
  ld c,15
  push af
  call line_address
  pop af
  ld (hl),a
  pop bc
  inc b
  dec e
  jr nz,draw_line
  ret

; One frame of a jump. H = the pixel line. Changes A, DE, HL.
jump_step:
  ld hl,(speed)
  ld de,$0020     ; gravity: an eighth of a pixel
  add hl,de
  ld (speed),hl
  ld de,(height)
  add hl,de
  ld a,h
  cp 152          ; the line of the ground
  jr c,in_air
  ld hl,0         ; landed: no more speed
  ld (speed),hl
  ld hl,152*256   ; stand on the ground
in_air:
  ld (height),hl
  ret

speed:
  .defw -3*256    ; 3 pixels a frame, upwards
height:
  .defw 152*256
.endmodule
