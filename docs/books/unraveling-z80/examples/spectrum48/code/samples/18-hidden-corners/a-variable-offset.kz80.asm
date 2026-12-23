; Sample: A Variable Offset
; Chapter: Index Registers and Hidden Corners, "When the Offset Is a Variable" and "Self-Modifying Code"
;
; Reads the five fields of a record twice: by adding the offset to HL, and by writing it into the displacement
; of `ld a,(ix+0)`.

.module AVariableOffset
title: .defb "A Variable Offset", $FF

run:
  ld hl,text
  call print_text
  ld ix,table
  ld c,0
next_field:
  push bc
  ld a,c
  call get_byte
  call print_byte
  call print_space
  pop bc
  push bc
  ld a,c
  call get_field
  call print_byte
  call new_line
  pop bc
  inc c
  ld a,c
  cp 5
  jr nz,next_field
  ret

get_byte:
; Returns byte number A of the table in A. Changes DE and HL.
  ld hl,table
  ld d,0
  ld e,a
  add hl,de
  ld a,(hl)
  ret

; Returns field number A of the record at IX in A.
get_field:
  ld (field+2),a  ; into the displacement, the third byte
field:
  ld a,(ix+0)     ; the 0 is replaced
  ret

table:
  .defb 11, 22, 33, 44, 55
text:
  .defb 22, 2, 0, "Each field, by HL and by IX:", 13, 13, $FF
.endmodule
