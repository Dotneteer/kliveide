; Unraveling the Z80: the Southern Cross samples of the book in one program.
;
; Memory:
;   $2000-        this program: the shell, the samples, the library
;   up to $37FF   the stack, growing down
;   $3800-$3FFF   the monitor's stack and variables
;
; The menu jumps to the `run` of a sample, and the sample jumps to back_to_menu when Fn is down.

  .model SouthernCross
  .org $2000

main:
back_to_menu:
  ld sp,$3800
  call clear_display
  call let_go
  jp menu

; ---- The menu's table: five patterns for the name, then the address of the sample's run.
;
; Seven segments can draw only some of the letters. These are the ones the names need.

L_A .equ $77
L_C .equ $39
L_D .equ $5E
L_E .equ $79
L_L .equ $38
L_N .equ $54
L_O .equ $3F
L_P .equ $73
L_R .equ $50
L_S .equ $6D
L_T .equ $78
L_Y .equ $6E

sample_table:
  .defb L_O, L_N, L_E, 0, 0     ; OnE
  .defw OneDigit.run
  .defb L_S, L_C, L_A, L_N, 0   ; SCAn
  .defw SixDigits.run
  .defb L_P, L_A, L_D, 0, 0     ; PAd
  .defw TheKeypad.run
  .defb L_T, L_Y, L_P, L_E, 0   ; tYPE
  .defw TypingDigits.run
  .defb L_C, L_L, L_O, L_C, 0   ; CLOC
  .defw AClockWithoutABell.run
  .defb L_R, L_E, L_A, L_C, L_T ; rEACt
  .defw ReactionTimer.run
table_end:

SAMPLES .equ (table_end-sample_table)/7

; ---- The samples, then the shell and the library
;
; The samples come first. A sample may have a label with the same name as one in the library, such as scan; its
; own label then wins only if the library is not assembled yet.

#include "samples/06-workbench/one-digit.kz80.asm"
#include "samples/17-input-output/six-digits.kz80.asm"
#include "samples/17-input-output/the-keypad.kz80.asm"
#include "samples/17-input-output/typing-digits.kz80.asm"
#include "samples/20-interrupts-in-practice/a-clock-without-a-bell.kz80.asm"
#include "samples/22-putting-it-together/reaction-timer.kz80.asm"

#include "shell/menu.kz80.asm"
#include "lib/display.kz80.asm"
#include "lib/keypad.kz80.asm"

code_end:
  .if code_end > $3700
  .error "The program reaches into the stack: it must end below $3700."
  .endif
