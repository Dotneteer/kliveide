; Sample: Eight Moving Objects
; Chapter: Index Registers and Hidden Corners, "Records at Work"; the main loop is from "Interrupts",
; "HALT: Sleeping until the Bell"
;
; Each object is a record of four bytes. move_all walks through them with IX. An object that leaves the picture at
; the bottom comes back a little later at the top, because its position is a byte.

.module EightMovingObjects
title: .defb "Eight Moving Objects", $FF

OBJ_X    .equ 0    ; the position
OBJ_Y    .equ 1
OBJ_DX   .equ 2    ; the speed, signed
OBJ_DY   .equ 3
OBJ_SIZE .equ 4    ; the length of a record

run:
  call show_footer
  call wait_let_go
main:
  halt            ; wait for the next frame
  ld c,%00111000
  call colour_all ; white: take the objects away
  call move_all
  ld c,0
  call colour_all ; black: and put them back
  call any_key
  jr z,main
  jp back_to_menu

; Moves eight objects by their speeds.
; Changes A, B, DE, IX and the flags.
move_all:
  ld ix,objects
  ld de,OBJ_SIZE
  ld b,8
next_object:
  ld a,(ix+OBJ_X)
  add a,(ix+OBJ_DX)
  ld (ix+OBJ_X),a
  ld a,(ix+OBJ_Y)
  add a,(ix+OBJ_DY)
  ld (ix+OBJ_Y),a
  add ix,de       ; the next record
  djnz next_object
  ret

; Gives the cell of each object the colour C.
colour_all:
  ld ix,objects
  ld b,8
colour_next:
  ld a,(ix+OBJ_Y)
  cp 184          ; the last row has the text
  jr nc,outside
  and %11111000   ; the row, times 8
  ld l,a
  ld h,0
  add hl,hl
  add hl,hl       ; times 32
  ld a,(ix+OBJ_X)
  rrca
  rrca
  rrca
  and %00011111   ; the column
  or l
  ld l,a
  ld a,h
  or $58
  ld h,a
  ld (hl),c
outside:
  ld de,OBJ_SIZE
  add ix,de
  djnz colour_next
  ret

objects:
  .defb 20, 20, 1, 1
  .defb 60, 50, 2, 1
  .defb 90, 80, -1, 2
  .defb 120, 30, 3, 1
  .defb 150, 120, -2, -1
  .defb 180, 160, 1, -2
  .defb 200, 90, -3, 1
  .defb 240, 60, -1, -1
.endmodule
