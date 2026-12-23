; Sample: A Clock
; Chapter: Interrupts at Work, "Keeping Time"
;
; count_frame runs in every frame, and gains exactly a second for every second. The main loop shows the
; time. It starts a few seconds before midnight, to show the change of the day.

.module AClock
title: .defb "A Clock", $FF

run:
  call show_footer
  call wait_let_go
  ld hl,$5923     ; the hours in L, the minutes in H
  ld (hours),hl
  ld a,$50
  ld (seconds),a
  ld hl,count_frame
  call set_every_frame
show_time:
  halt
  call any_key
  jp nz,back_to_menu
  ld hl,place_text
  call print_text
  di
  ld hl,(hours)   ; the hours in L, the minutes in H
  ld a,(seconds)
  ei
  push af
  ld a,l
  call print_hex
  ld a,':'
  call print_char
  ld a,h
  call print_hex
  ld a,':'
  call print_char
  pop af
  call print_hex
  jr show_time

; Call it in every frame. Changes A, B, DE and HL.
count_frame:
  ld hl,(parts)
  ld de,312
  add hl,de
  ld de,15625
  or a            ; sbc needs C = 0
  sbc hl,de
  jr nc,second    ; it was enough
  add hl,de       ; it was not: take it back
  ld (parts),hl
  ret
second:
  ld (parts),hl   ; keep the rest, and fall into next_second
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
parts:
  .defw 0
hours:
  .defb 0
minutes:
  .defb 0
seconds:
  .defb 0
place_text:
  .defb 22, 5, 12, $FF
.endmodule
