; Sample: The Switch as You Found It
; Chapter: Interrupts, "Leaving the Switch as You Found It"
;
; quietly does its work with interrupts off, and switches them on again only if they were on before.

.module TheSwitch
title: .defb "The Switch as You Found It", $FF

run:
  ld hl,on_text
  call print_text
  ei
  call quietly
  call show_switch
  ld hl,off_text
  call print_text
  di
  call quietly
  call show_switch
  ei
  ret

; Does the work with interrupts off. Changes AF.
quietly:
  ld a,i          ; P/V = 1: interrupts are enabled
  jp pe,known
  ld a,i          ; 0 can be wrong, so ask again
known:
  push af         ; keep P/V on the stack
  di
  call the_work
  pop af
  ret po          ; they were off: leave them off
  ei
  ret

the_work:
  ret             ; anything that no interrupt may disturb

; Prints whether interrupts are enabled now.
show_switch:
  ld a,i
  jp pe,switch_on
  ld a,i
  jp pe,switch_on
  ld hl,is_off
  jp print_text
switch_on:
  ld hl,is_on
  jp print_text

on_text:
  .defb 22, 2, 0, "On before,  after: ", $FF
off_text:
  .defb 13, "Off before, after: ", $FF
is_on:
  .defb "on", $FF
is_off:
  .defb "off", $FF
.endmodule
