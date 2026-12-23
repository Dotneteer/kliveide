; Sample: LDIR against LDI
; Chapter: Moving Data, "When to Use Which"
;
; Copies the ROM to the screen for one second with ldir, and for another with rows of sixteen ldi, and
; counts the copies. The ULA slows both down a little.

.module LdirOrLdi
title: .defb "LDIR against LDI", $FF
FRAMES .equ $5C78     ; the ROM adds 1 to it 50 times a second

run:
  ld hl,copy_ldir
  call copies_a_second
  push hl
  ld hl,copy_ldi
  call copies_a_second
  push hl
  call $0D6B      ; ROM: CLS
  ld a,2
  call $1601
  ld hl,ldi_text
  call print_text
  pop hl
  call print_dec
  ld hl,ldir_text
  call print_text
  pop hl
  jp print_dec

; HL = the routine. Returns HL = how often it ran in 50 frames.
copies_a_second:
  ld (copy_call+1),hl
  ld hl,0
  halt            ; start with a new frame
  ld a,(FRAMES)
  add a,50
  ld (end_frame),a
copy_again:
  push hl
copy_call:
  call copy_ldir  ; the address is replaced
  pop hl
  inc hl
  ld a,(end_frame)
  ld b,a
  ld a,(FRAMES)
  sub b           ; negative until the second is over
  jp m,copy_again
  ret

copy_ldir:
  ld hl,$0000
  ld de,$4000
  ld bc,6912
  ldir
  ret

copy_ldi:
  ld hl,$0000     ; the source
  ld de,$4000     ; the screen
  ld bc,6912      ; a multiple of 16
copy:
  .loop 16
    ldi           ; copy a byte; P/V is set while BC is not zero
  .endl
  jp pe,copy      ; go round again while bytes are left
  ret

end_frame:
  .defb 0
ldi_text:
  .defb 22, 2, 0, "Copies of the screen in a second", 13
  .defb "16 times ldi:  ", $FF
ldir_text:
  .defb 13, "ldir:          ", $FF
.endmodule
