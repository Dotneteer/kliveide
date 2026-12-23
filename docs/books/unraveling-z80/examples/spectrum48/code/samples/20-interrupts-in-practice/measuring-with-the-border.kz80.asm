; Sample: Measuring with the Border
; Chapter: Interrupts at Work, "Catching Them"
;
; The border is red while the routine works. The height of the red band is the time it takes: here, a loop of
; about 50 lines.

.module MeasuringWithTheBorder
title: .defb "Measuring with the Border", $FF

run:
  call show_footer
  call wait_let_go
  ld hl,measured
  call set_every_frame
  call wait_key
  jp back_to_menu

measured:
  ld a,2
  out ($fe),a     ; red: the work begins
  call do_work
  ld a,7
  out ($fe),a     ; white: done
  ret

do_work:
  ld bc,430       ; 430 rounds of 26 T-states
work_next:
  dec bc
  ld a,b
  or c
  jp nz,work_next
  ret
.endmodule
