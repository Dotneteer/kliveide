; Sample: A Reaction Timer
; Chapter: Putting It All Together, "A Reaction Timer"
;
; Press a key, wait until all the digits light up, and press again: the display shows the milliseconds. EEEE means
; that you were too early. Fn ends it while the last result is on the display. Three things differ from the
; book: the call of leave_on_fn, the dashes at the start, and that scan, two_digits and one_digit are in the
; lib folder.

.module ReactionTimer
run:
  ld hl,display+2 ; the four digits of the result
  ld b,4
dashes:
  ld (hl),%01000000 ; the middle segment
  inc hl
  djnz dashes
start:
  ld sp,$3800
ready:
  ld hl,seed
  inc (hl)
  call scan
  in a,($86)
  bit 5,a
  jr z,ready      ; no key yet
  call leave_on_fn
release:
  call scan
  in a,($86)
  bit 5,a
  jr nz,release   ; wait until you let go

  ld a,(seed)
  and %00111111
  add a,64
  ld b,a          ; 64 to 127 times 25 ms

pause:
  ld de,1923
pause_loop:
  in a,($86)
  bit 5,a
  jr nz,early     ; caught!
  dec de
  ld a,d
  or e
  jr nz,pause_loop
  djnz pause

  ld a,$7F
  out ($84),a     ; all the segments
  ld a,%00111111
  out ($85),a     ; of all the digits
  ld de,0         ; the time, in BCD
count:
  ld a,e
  add a,1
  daa
  ld e,a
  ld a,d
  adc a,0
  daa
  ld d,a          ; one more millisecond
  ld b,231
hold_ms:
  nop
  djnz hold_ms
  nop             ; for an even 4,000
  in a,($86)
  bit 5,a
  jp z,count

  xor a
  out ($85),a     ; dark
  ex de,hl        ; HL = the time
  jr show
early:
  ld hl,$EEEE
show:
  ld de,display+2 ; the four digits on the right
  ld a,h
  call two_digits
  ld a,l
  call two_digits

let_go:
  call scan
  in a,($86)
  bit 5,a
  jr nz,let_go
  jr ready

seed:
  .defb 0
.endmodule
