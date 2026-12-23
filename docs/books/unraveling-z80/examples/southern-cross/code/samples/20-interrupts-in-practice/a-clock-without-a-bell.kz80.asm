; Sample: A Clock without a Bell
; Chapter: Interrupts at Work, "A Clock without a Bell"; next_second is from "Keeping Time"
;
; Hours, minutes and seconds, timed by a loop of 20,000 T-states. It starts ten seconds before midnight, and
; loses about 23 seconds a day, as the chapter explains. Fn ends it: the loop looks at the keypad in the 50
; T-states that the book's version wastes with `ex (sp),hl` and `jr`.

.module AClockWithoutABell
run:
  ld hl,$5923     ; the hours in L, the minutes in H
  ld (hours),hl
  ld a,$50
  ld (seconds),a
  ld a,200
  ld (rounds),a
  call show_time
main:
  call scan       ; show the six digits once
  in a,($86)      ; is Fn down? (11 T-states)
  and %00111111   ; 7
  cp %00100000+KEY_FN ; 7
  jr z,leave      ; 7
  nop             ; 4
  nop             ; 4
  jp count        ; 10: together 50, like the lines in the book
count:
  ld hl,rounds
  dec (hl)
  jr nz,main      ; up to here: 20,000 T-states
  ld (hl),200     ; 200 rounds are a second
  call next_second
  call show_time
  jr main

rounds:
  .defb 200

leave:
  jp back_to_menu

; The scan of the library, with a shorter pause.
; Changes A, B, C, HL and the flags.
scan:
  ld hl,display
  ld c,%00100000  ; bit 5: the leftmost digit
digit:
  ld a,(hl)
  out ($84),a     ; its segments, while all digits are dark
  ld a,c
  out ($85),a     ; light the digit
  ld b,249        ; one round of 20,000 T-states needs a shorter pause
hold:
  djnz hold       ; 249 rounds
  xor a
  out ($85),a     ; dark again
  inc hl
  srl c           ; the next digit to the right
  jr nz,digit     ; until the 1 falls out of bit 0
  ret

; Puts the time into display. Changes A, BC, DE and HL.
show_time:
  ld hl,hours
  ld de,display
  ld b,3          ; hours, minutes, seconds
pair:
  ld a,(hl)
  rrca
  rrca
  rrca
  rrca            ; the upper digit first
  call one_digit
  ld a,(hl)
  call one_digit
  inc hl
  djnz pair
  ret

; Adds a second to the time. Changes A, B and HL.
next_second:
  ld hl,seconds
  ld b,2          ; first the seconds, then the minutes
sixty:
  ld a,(hl)
  add a,1         ; not inc: daa needs the carry of an add
  daa
  ld (hl),a
  cp $60
  ret nz          ; no carry into the next one
  ld (hl),0
  dec hl
  djnz sixty
  ld a,(hl)       ; the hours
  add a,1
  daa
  cp $24
  jr nz,same_day
  xor a           ; midnight
same_day:
  ld (hl),a
  ret

hours:
  .defb 0
minutes:
  .defb 0
seconds:
  .defb 0
.endmodule
