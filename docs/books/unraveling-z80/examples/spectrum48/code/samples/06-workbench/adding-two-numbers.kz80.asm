; Sample: Adding Two Numbers
; Chapter: Your Workbench: Klive IDE, "Counting T-States"
;
; Adds 5 and 3 and stores the sum. To count the T-states as the book does, put a breakpoint on
; `ld a,5` and another on `ei`, and read TSP in the Z80 CPU panel: 27 T-states.
; The book stores the sum at $8100, where the samples have their code; here, it is at `sum`.

.module AddingTwoNumbers
title: .defb "Adding Two Numbers", $FF

run:
  di            ; keep the frame interrupt out of the count
  ld a,5        ; first breakpoint here
  add a,3
  ld (sum),a    ; store the sum in RAM
  ei            ; second breakpoint here

  ld hl,text
  call print_text
  ld a,(sum)
  jp print_byte

sum:
  .defb 0
text:
  .defb 22, 2, 0, "ld a,5       7 T-states", 13
  .defb "add a,3      7 T-states", 13
  .defb "ld (sum),a  13 T-states", 13, 13
  .defb "The sum in memory: ", $FF
.endmodule
