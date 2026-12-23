; Sample: Loops Within Loops
; Chapter: Jumps, Loops and Calls, "DJNZ: A Loop Counter in B", "Loops Within Loops" and
; "Counting Past 255"
;
; Ten rounds of djnz, then 24 rows of 32 colours, then 1,000 rounds with two counters.

.module LoopsWithinLoops
title: .defb "Loops Within Loops", $FF

run:
  ld hl,ten_text
  call print_text
  call ten_rounds
  ld hl,many_text
  call print_text
  ld de,1000
  call many_rounds
  call print_dec
  call next_step_key

  ld hl,$5800     ; the first colour
  ld c,24         ; 24 rows
row:
  ld b,32         ; 32 bytes in each row
column:
  ld a,b
  add a,c
  and 7           ; the paper: the row plus the column
  add a,a
  add a,a
  add a,a
  ld (hl),a       ; the body: one byte of one row
  inc hl
  djnz column
  dec c
  jr nz,row
  ret

.module Ten
rounds:
  ld b,10         ; ten rounds
round:
  ld a,'*'
  call print_char ; the body of the loop
  djnz round      ; B - 1; back to round unless B is now 0
  ret
.endmodule

.module Many
; DE = the number of rounds, 1 to 65,535
rounds:
  ld hl,0
  ld b,e          ; the rounds in the first, short lap
  dec de
  inc d           ; D = the number of laps
round:
  inc hl          ; the body: it must leave B and D alone
  djnz round
  dec d
  jr nz,round
  ret
.endmodule

ten_rounds .equ Ten.rounds
many_rounds .equ Many.rounds

ten_text:
  .defb 22, 2, 0, "Ten rounds: ", $FF
many_text:
  .defb 13, "Asked for 1000, counted ", $FF
.endmodule
