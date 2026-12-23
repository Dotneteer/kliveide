; The state every sample starts from. The shell calls this before the menu and before each sample, so
; a sample may leave its border, its colours or its interrupt routine behind.

; Interrupt mode 1, interrupts on, a white screen and border, and the ROM ready to print in black on white.
; Changes everything, IX and IY included.
reset_machine:
  ld iy,$5C3A     ; the ROM finds its variables through IY
  ld hl,nothing
  ld (every_frame+1),hl
  ld a,7
  out ($fe),a     ; white border, loudspeaker at rest
  ld a,%00111000
  ld ($5C8D),a    ; ATTR P: black on white
  ld ($5C48),a    ; BORDCR: the lower two rows, the same
  call set_im1
  call $0D6B      ; ROM: CLS
  ld a,2
  jp $1601        ; ROM: rst $10 prints on the main screen
