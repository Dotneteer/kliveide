; Sample: A Moving Square
; Chapter: Interrupts at Work, "Moving Things"
;
; animate moves the square in the interrupt routine, whatever the main loop does. Here, the main loop only
; waits for a key.

.module AMovingSquare
title: .defb "A Moving Square", $FF

run:
  call show_footer
  call wait_let_go
  ld hl,animate
  call set_every_frame
  call wait_key
  jp back_to_menu

; Call it in every frame. Changes A and HL.
animate:
  ld hl,delay
  dec (hl)
  ret nz          ; not yet
  ld (hl),4       ; wait for 4 frames again
  ld hl,(square)
  ld (hl),%00111000 ; black on white: the square is gone
  ld a,l
  inc a
  and 31          ; behind column 31 comes column 0
  ld l,a
  ld (hl),%00010000 ; red paper: here it is again
  ld (square),hl
  ret

delay:
  .defb 4
square:
  .defw $5800     ; the colours of the top left cell
.endmodule
