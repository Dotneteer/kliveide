; Sample: A Picture from the ROM
; Chapter: Moving Data, "Example: A Picture on the Spectrum Screen"
;
; Copies the first 6,912 bytes of the ROM to the screen: noise for pixels, and blocks of colour.

.module RomPicture
title: .defb "A Picture from the ROM", $FF

run:
  di            ; keep the frame interrupt out of the way
  ld hl,$0000   ; source: the ROM
  ld de,$4000   ; destination: the screen
  ld bc,6912    ; pixels and colours
  ldir          ; copy them all
  ei
  jp wait_and_leave ; no text on this picture
.endmodule
