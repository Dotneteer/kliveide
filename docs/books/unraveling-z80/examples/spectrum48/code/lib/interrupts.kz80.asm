; Interrupts, from the chapter "Interrupts at Work": mode 2 on the Spectrum, the way back to the ROM's
; mode 1, and a pause that counts frames.
;
; Memory: the jump of mode 2 is at $FDFD, its table at $FE00-$FF00.

; Calls the routine at HL in every frame, in mode 2. Switches
; interrupts on. Changes A, BC, DE and HL.
set_im2:
  di              ; no bell while we build
  ld a,$C3        ; the opcode of jp
  ld ($FDFD),a
  ld ($FDFE),hl   ; ...and where it jumps
  ld hl,$FE00
  ld de,$FE01
  ld bc,256
  ld (hl),$FD     ; one byte by hand,
  ldir            ; and 256 more: 257
  ld a,$FE
  ld i,a          ; the page of the table
  im 2
  ei
  ret

frame:
  push af
  push bc
  push de
  push hl
  call every_frame
  pop hl
  pop de
  pop bc
  pop af
  ei
  reti

; The ROM's own mode again. Changes A.
set_im1:
  di
  ld a,$3F        ; as the ROM sets it
  ld i,a
  im 1
  ei
  ret

; Waits for B frames: B = 50 is about a second. Changes B.
wait_frames:
  halt            ; sleep until the next bell
  djnz wait_frames
  ret

; `frame` calls this in every frame. A sample puts the address of its own work into the jump with
; set_every_frame: a variable inside an instruction.
every_frame:
  jp nothing
nothing:
  ret

; HL = the routine to call in every frame. Changes A, BC, DE and HL. Switches mode 2 on.
set_every_frame:
  di
  ld (every_frame+1),hl
  ld hl,frame
  jp set_im2
