; Sample: Finding a Pixel
; Chapter: Rotating, Shifting and Bit Tricks, "Example: Finding a Pixel"
;
; Draws a parabola, one pixel in every column. The fragment of the chapter finds the byte in the row and the
; mask of the pixel; line_address, from "Putting It All Together", finds the row.

.module FindingAPixel
title: .defb "Finding a Pixel", $FF

run:
  ld e,0          ; x
next_x:
  push de
  ld a,e
  sub 128
  jr nc,right_half
  neg             ; the distance from the middle
right_half:
  ld h,a
  ld e,a
  call mul8       ; HL = its square, up to 16,384
  add hl,hl       ; H = the square / 128
  ld a,h
  add a,30
  ld b,a          ; the line
  pop de
  push de
  ld a,e
  call plot
  pop de
  inc e
  jr nz,next_x
  ret

; Sets the pixel in column A of line B. Changes A, BC, DE and HL.
plot:
  push bc
  call pixel      ; E = the byte in the row, A = the mask
  pop bc
  ld c,e
  push af
  call line_address
  pop af
  or (hl)
  ld (hl),a
  ret

; In: A = x, 0..255.  Out: E = the byte in the row, A = the pixel's mask
pixel:
  ld c,a          ; keep x for the second half
  rrca
  rrca
  rrca            ; the top five bits of x are now at the bottom
  and %00011111   ; x / 8: which byte of the row
  ld e,a
  ld a,c
  and 7           ; x mod 8: which pixel of the byte, from the left
  inc a
  ld b,a          ; rotate once more than that
  ld a,1
mask:
  rrca            ; the first round makes $80, the leftmost pixel
  djnz mask       ; B times in all
  ret
.endmodule
