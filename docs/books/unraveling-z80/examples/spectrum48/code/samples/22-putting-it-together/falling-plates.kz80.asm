; Sample: Falling Plates
; Chapter: Putting It All Together, "A Game: Falling Plates"
;
; The game of the chapter: O moves the tray to the left, P to the right. Four things differ from the book, because
; the game lives in a menu here:
;   - set_every_frame writes the address of every_frame into the jump of the shared interrupt routine;
;   - SPACE leaves the game (leave_on_space), and the bottom row says so;
;   - print_text and the routines from the shelf are in the lib folder;
;   - there is no .org.

.module FallingPlates
title: .defb "Falling Plates", $FF

run:
  jp start

; SPACE leads back to the menu. Changes A.
leave_on_space:
  ld a,$7F
  in a,($fe)
  rra             ; bit 0, SPACE, into C
  ret c
  jp back_to_menu

leave_text:
  .defb 22, 1, 0, "O: left  P: right  SPACE: menu", $FF

WHITE     .equ %00111000 ; white paper, black ink
BLACK     .equ %00000000 ; black paper
TRAY_ROW  .equ $5AC0     ; the colours of row 22
FLOOR     .equ 172       ; the line where a plate lands

start:
  ld sp,$FDFD     ; below the jump of mode 2
  ld a,2
  call $1601      ; ROM: rst $10 prints on the main screen
  ld hl,every_frame
  call set_every_frame
  call set_up

ask:
  ld hl,key_text
  call print_text
  ld hl,leave_text
  call print_low
let_go:
  xor a
  in a,($fe)      ; all the keys at once
  cpl
  and %00011111
  jr nz,let_go    ; one is still down
  call wait_key
  call leave_on_space
  call set_up
  call new_plate

play:
  halt
  call leave_on_space
  call erase_plate
  call move_tray
  call move_plate
  call draw_plate
  ld a,(lives)
  or a
  jr nz,play
  jr ask

every_frame:
  ld hl,ticks
  inc (hl)
  ld a,$DF        ; the half-row with O and P
  in a,($fe)
  cpl             ; now 1 means pressed
  and %00000011   ; bit 1 is O, bit 0 is P
  ld hl,keys
  or (hl)         ; add them to what we have
  ld (hl),a
  ret

state:
score:
  .defs 3         ; BCD, the lowest byte first
lives:
  .defs 1
tray:
  .defs 1         ; its leftmost column
gravity:
  .defs 2         ; 8.8
state_end:

first_state:
  .defb 0, 0, 0   ; score
  .defb 3         ; lives
  .defb 14        ; tray, in the middle
  .defw 8         ; gravity: 8/256 of a pixel

column:
  .defb 0         ; of the plate, 0 to 30
height:
  .defw 0         ; its top line, 8.8
speed:
  .defw 0         ; 8.8
seed:
  .defb 0         ; for the next column
ticks:
  .defb 0         ; counted by the interrupt routine
keys:
  .defb 0         ; collected by the interrupt routine

set_up:
  ld hl,$4000
  ld de,$4001
  ld bc,6143
  ld (hl),0
  ldir            ; no pixels
  inc hl
  inc de
  ld (hl),WHITE
  ld bc,767
  ldir            ; white everywhere
  ld a,7
  out ($fe),a     ; the border, too
  ld hl,first_state
  ld de,state
  ld bc,state_end-state
  ldir            ; a new game
  ld a,(ticks)
  ld (seed),a     ; chance, made by a human
  ld a,(tray)
  ld c,BLACK
  call colour_tray
  jp show_panel

move_tray:
  ld a,(ticks)
  rra
  ret c           ; only in every second frame
  di              ; read and clear, without the bell
  ld hl,keys
  ld b,(hl)
  ld (hl),0
  ei
  ld a,(tray)
  ld e,a          ; the old place
  bit 1,b
  jr z,not_left
  dec a
not_left:
  bit 0,b
  jr z,not_right
  inc a
not_right:
  cp e
  ret z           ; it did not move
  cp 29           ; 0 to 28 are possible
  ret nc
  ld (tray),a
  push af
  ld a,e
  ld c,WHITE
  call colour_tray
  pop af
  ld c,BLACK      ; and fall into colour_tray
; Gives the four cells from column A the colour C.
colour_tray:
  add a,low(TRAY_ROW)
  ld l,a
  ld h,high(TRAY_ROW)
  ld b,4
colour_next:
  ld (hl),c
  inc l
  djnz colour_next
  ret

move_plate:
  ld hl,(speed)
  ld de,(gravity)
  add hl,de
  ld (speed),hl
  ld de,(height)
  add hl,de
  ld (height),hl
  ld a,h          ; the whole lines
  cp FLOOR
  ret c           ; still in the air
  ld a,(tray)
  ld b,a
  ld a,(column)
  sub b
  inc a
  cp 5
  jr nc,missed
  ld hl,gravity
  inc (hl)        ; the next one falls faster
  ld hl,score
  ld de,one_point
  ld b,3
  call add_bcd
  ld c,40         ; a short, high sound
  ld e,60
  jr plate_done
missed:
  ld hl,lives
  dec (hl)
  ld c,200        ; a long, low one
  ld e,200
plate_done:
  call noise
  call show_panel
new_plate:
  ld hl,seed
  ld a,(hl)
  add a,a
  add a,a
  add a,(hl)
  inc a           ; seed = seed * 5 + 1: a new random number
  ld (hl),a
  rrca
  rrca
  rrca
  and %00011111   ; its upper five bits: 0 to 31
  cp 31
  jr c,column_ok
  dec a           ; a plate needs two columns
column_ok:
  ld (column),a
  ld hl,16*256    ; line 16
  ld (height),hl
  ld hl,0
  ld (speed),hl
  ret
one_point:
  .defb 1, 0, 0   ; BCD, like the score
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

erase_plate:
  ld de,no_plate
  jr put_plate
draw_plate:
  ld de,plate
put_plate:
  ld a,(height+1) ; the upper byte: whole lines
  ld b,a
  ld a,(column)
  ld c,a

put_line:
  call line_address
  ld a,(de)
  ld (hl),a
  inc de
  inc l
  ld a,(de)
  ld (hl),a
  inc de
  inc b           ; the next line
  ld a,e
  and 7           ; after 8 bytes, we are done
  jr nz,put_line
  ret
  .align 8
plate:
  .defb $FF, $FF, $7F, $FE, $3F, $FC, $0F, $F0
no_plate:
  .defs 8
; Moves the loudspeaker C times. E = the pause between.
; Changes A, B and C.
noise:
  ld a,%00000111  ; the white border, bit 4 is 0
noise_move:
  out ($fe),a
  xor %00010000
  ld b,e
noise_wait:
  djnz noise_wait
  dec c
  jr nz,noise_move
  ret

show_panel:
  ld hl,score_text
  call print_text
  ld hl,score+2   ; the highest byte
  ld b,3
  call print_bcd
  ld hl,lives_text
  call print_text
  ld a,(lives)
  add a,'0'
  jp print_char

score_text:
  .defb 22, 0, 0, "PLATES ", $FF
lives_text:
  .defb 22, 0, 24, "LIVES ", $FF
key_text:
  .defb 22, 11, 10, "PRESS A KEY", $FF
.endmodule
