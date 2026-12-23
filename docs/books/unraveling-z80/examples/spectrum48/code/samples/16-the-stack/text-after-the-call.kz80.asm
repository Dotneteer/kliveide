; Sample: Text after the Call
; Chapter: The Stack, "Parameters After the Call"
;
; The text stands right behind the call. print_text takes its address from the stack, and puts the address
; behind the text back.

.module TextAfterTheCall
title: .defb "Text after the Call", $FF

run:
  call new_line
  call new_line
  call print_text
  .defm "Hello"
  .defb 0         ; the end of the text
  call print_text
  .defb ", and hello again!", 0
  ret             ; the program goes on here

; Prints the text that follows the call. Changes A and the flags.
; print_char must not change HL, or must save it.
print_text:
  ex (sp),hl      ; HL = the text; the caller's HL is saved
next_char:
  ld a,(hl)
  inc hl
  or a            ; the 0 at the end?
  jr z,text_done
  call print_char
  jr next_char
text_done:
  ex (sp),hl      ; the new return address; the caller's HL back
  ret
.endmodule
