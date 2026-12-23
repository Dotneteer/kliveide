; The keypad at port $86: bits 0 to 4 are the key's code, and bit 5 is 1 while a key is down.
; The codes of the function keys:
KEY_FN    .equ 16
KEY_AD    .equ 17
KEY_PLUS  .equ 18
KEY_MINUS .equ 19

; Waits for a new key press, and shows the display meanwhile. Returns the key's code in A. It waits first until
; no key is down, so that one press counts once. Changes B, C and HL.
new_key:
  call let_go
wait_for_key:
  call scan
  in a,($86)
  bit 5,a
  jr z,wait_for_key
  and %00011111
  ret

; Waits until no key is down, and shows the display meanwhile. Changes A, B, C and HL.
let_go:
  call scan
  in a,($86)
  bit 5,a
  jr nz,let_go
  ret

; Goes back to the menu if Fn is down. Changes A.
leave_on_fn:
  in a,($86)
  and %00111111
  cp %00100000+KEY_FN
  ret nz
  jp back_to_menu
