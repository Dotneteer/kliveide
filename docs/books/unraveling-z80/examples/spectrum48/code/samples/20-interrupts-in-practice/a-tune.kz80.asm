; Sample: A Tune with a Conductor
; Chapter: Interrupts at Work, "A Tune with a Conductor"
;
; music makes the waves in the main loop, and conduct changes the pitch in the interrupt routine. Between two moves of
; the loudspeaker, paint turns one byte of the picture to its negative: a pass over the screen takes about five seconds.

.module ATune
title: .defb "A Tune with a Conductor", $FF

run:
  call show_footer
  call wait_let_go
  ld hl,conduct
  call set_every_frame
  call music
  jp back_to_menu

; Plays until a key is pressed. Changes A, B, C and HL.
music:
  ld hl,$4000     ; the first byte of the picture
  ld c,7          ; white border, bit 4 is 0
move:
  ld a,c
  out ($fe),a
  xor %00010000   ; the other position, the same border
  ld c,a
  call paint      ; one byte of the picture
  ld a,(pitch)    ; what does the conductor say?
  ld b,a
wave:
  djnz wave
  xor a           ; A8 to A15 are 0: all the keys at once
  in a,($fe)
  and %00011111
  cp %00011111    ; five 1s: no key is down
  jr z,move
  ret

; Paints one byte of the picture: turns it to its negative, and moves
; HL to the next one. Changes A and HL.
paint:
  ld a,(hl)
  cpl
  ld (hl),a
  inc hl
  ld a,h
  cp $58          ; behind the last pixels?
  ret nz
  ld h,$40        ; start again at the top
  ret

left:
  .defb 1         ; the first note starts at once
next_note:
  .defw tune
pitch:
  .defb 246
tune:
  .defb 12, 246   ; C
  .defb 12, 193   ; E
  .defb 12, 161   ; G
  .defb 12, 193   ; E
  .defb 0         ; the end

; Call it in every frame. Changes A and HL.
conduct:
  ld hl,left
  dec (hl)
  ret nz          ; the note goes on
  ld hl,(next_note)
  ld a,(hl)       ; how many frames
  or a
  jr nz,note
  ld hl,tune      ; a length of 0: from the top
  ld a,(hl)
note:
  ld (left),a
  inc hl
  ld a,(hl)
  ld (pitch),a    ; the musician sees it at once
  inc hl
  ld (next_note),hl
  ret
.endmodule
