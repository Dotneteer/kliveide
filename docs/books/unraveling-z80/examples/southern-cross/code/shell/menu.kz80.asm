; The menu. The display shows one sample at a time: its number and a dot, then a name of up to five letters.
;
; Keys: 1 to 9 start a sample at once. + and - show the next one and the one before it, and Fn starts the
; one on the display. The table is in main.kz80.asm: for each sample, five patterns and the address of its
; `run`.

ENTRY_SIZE .equ 7

menu:
  call show_entry
  call new_key
  ld hl,current
  cp KEY_FN
  jr z,start_sample
  cp KEY_PLUS
  jr z,show_next
  cp KEY_MINUS
  jr z,show_previous
  dec a           ; the keys 1 to 9 become 0 to 8; key 0 becomes 255
  cp SAMPLES
  jr nc,menu      ; no such sample
  ld (hl),a
start_sample:
  call let_go
  call clear_display
  call entry_address
  ld de,ENTRY_SIZE-2
  add hl,de
  ld a,(hl)       ; the address of run, low byte first
  inc hl
  ld h,(hl)
  ld l,a
  jp (hl)

show_next:
  inc (hl)
  ld a,(hl)
  cp SAMPLES
  jr c,menu
  ld (hl),0       ; after the last one comes the first
  jr menu

show_previous:
  dec (hl)
  jp p,menu
  ld (hl),SAMPLES-1
  jr menu

; Puts the current entry into display. Changes A, BC, DE and HL.
show_entry:
  ld a,(current)
  inc a
  ld de,display
  call one_digit
  dec de
  ld a,(de)
  or %10000000    ; the dot
  ld (de),a
  inc de
  push de
  call entry_address
  pop de
  ld bc,5
  ldir            ; the name
  ret

; Returns the address of the current entry in HL. Changes A, B and DE.
entry_address:
  ld hl,sample_table
  ld a,(current)
  or a
  ret z
  ld b,a
  ld de,ENTRY_SIZE
next_entry:
  add hl,de
  djnz next_entry
  ret

current:
  .defb 0         ; the sample on the display, counted from 0
