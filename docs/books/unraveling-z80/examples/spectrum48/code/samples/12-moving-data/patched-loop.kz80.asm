; Sample: A Variable Inside a Loop
; Chapter: Moving Data, "A Variable Inside an Instruction"
;
; Makes the colours of the whole screen bright. The bits to set arrive in A, and the program writes them into
; the `or` of its own loop.

.module PatchedLoop
title: .defb "A Variable Inside a Loop", $FF

run:
  ld hl,$5800     ; stripes of colour in the lower part
  ld a,0
stripes:
  ld a,l
  and 7           ; the paper: 0 to 7, by the column
  add a,a
  add a,a
  add a,a
  or 7
  cp %00111111
  jr nz,stripe_ok
  and %00111000   ; black ink on white
stripe_ok:
  ld (hl),a
  inc hl
  ld a,h
  cp $5B
  jr nz,stripes
  call next_step_key

  ld hl,$5800
  ld de,$5800     ; the result goes back to the same place
  ld bc,768
  ld a,%01000000  ; the mask: the BRIGHT bit
  ld (mask+1),a   ; once: write the mask into the or below
copy:
  ld a,(hl)       ; the next byte
mask:
  or 0            ; this 0 has become the mask
  ld (de),a       ; store the result
  inc hl
  inc de
  dec bc
  ld a,b          ; BC is zero when B and C both are
  or c
  jr nz,copy      ; go round until it is
  ret
.endmodule
