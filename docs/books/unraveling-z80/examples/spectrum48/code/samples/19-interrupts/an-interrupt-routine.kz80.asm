; Sample: An Interrupt Routine
; Chapter: Interrupts, "Writing an Interrupt Routine" and "HALT: Sleeping until the Bell"
;
; tick counts the interrupts, and the main loop prints the count whenever it finds that a tick has arrived. In
; between, the CPU sleeps in halt. set_im2 is in lib/interrupts.kz80.asm; the jump of mode 2 goes straight to
; tick here.

.module AnInterruptRoutine
title: .defb "An Interrupt Routine", $FF

run:
  call show_footer
  call wait_let_go
  xor a
  ld (ticks),a
  ld h,a
  ld l,a
  ld (steps),hl
  ld hl,tick
  call set_im2
main:
  di
  ld a,(ticks)
  or a            ; anything to do?
  jr nz,work
  ei              ; no: sleep. No interrupt fits
  halt            ;   between these two instructions
  jr main
work:
  dec a
  ld (ticks),a    ; one tick is taken care of
  ei
  call next_step
  jr main

; Counts the steps on the screen, 50 in a second, and leaves when a key is down.
next_step:
  call any_key
  jp nz,back_to_menu
  ld hl,text
  call print_text
  ld hl,(steps)
  inc hl
  ld (steps),hl
  jp print_dec

; Counts the interrupts. Changes nothing else.
tick:
  push af         ; inc changes the flags
  push hl
  ld hl,ticks
  inc (hl)
  pop hl
  pop af
  ei              ; the CPU switched them off
  reti

ticks:
  .defb 0
steps:
  .defw 0
text:
  .defb 22, 2, 0, "Ticks taken care of: ", $FF
.endmodule
