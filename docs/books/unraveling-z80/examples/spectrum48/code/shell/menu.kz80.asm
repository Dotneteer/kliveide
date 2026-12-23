; The menu, in two levels: the chapters of the book, then the samples of one chapter.
; The tables are in main.kz80.asm: chapter_table, and one sample table for each chapter.
;
; Keys: a chapter has a letter, from A, and a sample has a digit, from 1. The first screen has room for
; 16 chapters, and a chapter for 9 samples.

FIRST_ROW .equ 4  ; the row of the first item in a list

; Draws the first screen: the book's title and the chapters.
draw_chapters:
  ld hl,book_text
  call print_text
  ld hl,chapter_table
  ld a,'A'
  call draw_list
  ld hl,chapters_help
  jp print_low

; Draws the screen of the chapter whose table entry is at (current_chapter).
draw_samples:
  ld hl,(current_chapter)
  ld e,(hl)
  inc hl
  ld d,(hl)       ; DE = the chapter's title
  inc hl
  ld a,(hl)
  inc hl
  ld h,(hl)
  ld l,a          ; HL = its sample table
  push hl
  push de
  ld hl,chapter_text
  call print_text
  pop hl
  call print_text
  pop hl
  ld a,'1'
  call draw_list
  ld hl,samples_help
  jp print_low

; Draws the list at HL. Each entry has two words, the title and something else; a 0 ends the list.
; A = the first key. Sets list_first and list_count.
draw_list:
  ld (list_first),a
  ld c,0          ; items so far
draw_item:
  ld e,(hl)
  inc hl
  ld d,(hl)       ; DE = the title
  inc hl
  inc hl
  inc hl          ; HL = the next entry
  ld a,d
  or e
  jr z,list_done
  push hl
  push de
  ld a,22         ; the ROM's code for "print at"
  call print_char
  ld a,c
  add a,FIRST_ROW
  call print_char
  ld a,1
  call print_char
  ld hl,key_on
  call print_text
  ld a,(list_first)
  add a,c
  call print_char ; the item's key
  ld hl,key_off
  call print_text
  pop hl
  call print_text ; its title
  pop hl
  inc c
  jr draw_item
list_done:
  ld a,c
  ld (list_count),a
  ret

; Waits for the key of an item. Returns its number in A, or C = 1 for SPACE.
; Changes BC, D and HL.
choose_item:
  call get_key
  cp ' '
  scf
  ret z           ; SPACE
  ld hl,list_first
  sub (hl)
  jr c,choose_item ; below the first key
  ld hl,list_count
  cp (hl)
  jr nc,choose_item ; behind the last one
  or a            ; C = 0
  ret

; Returns the address of entry A of the table at HL in HL. Changes A and DE.
table_entry:
  add a,a
  add a,a         ; four bytes per entry
  ld e,a
  ld d,0
  add hl,de
  ret

; Lets the user choose a chapter, and keeps the address of its entry. C = 1 for SPACE.
choose_chapter:
  call choose_item
  ret c
  ld hl,chapter_table
  call table_entry
  ld (current_chapter),hl
  or a
  ret

; Lets the user choose a sample. Returns the address of its entry in HL, or C = 1 for SPACE.
choose_sample:
  call choose_item
  ret c
  ld hl,(current_chapter)
  inc hl
  inc hl
  ld e,(hl)
  inc hl
  ld d,(hl)
  ex de,hl        ; HL = the chapter's sample table
  call table_entry
  or a
  ret

; Prints the text at HL in the bottom row, which the ROM keeps apart from the main screen.
print_low:
  push hl
  ld a,1
  call $1601      ; ROM: rst $10 prints in the lower screen
  pop hl
  call print_text
  ld a,2
  jp $1601        ; ROM: and on the main screen again

; Prints "Press a key for the menu" in the bottom row. A sample that runs until a key is pressed
; calls this before its loop.
show_footer:
  ld hl,footer_text
  jr print_low

; Prints "Press a key to go on" in the bottom row, waits for a key, and clears the row again.
next_step_key:
  ld hl,go_on_text
  call print_low
  call new_key
  ld hl,no_text
  jr print_low

current_chapter:
  .defw chapter_table
list_first:
  .defb 0         ; the key of the first item
list_count:
  .defb 0

key_on:
  .defb 17, 5, 19, 1, $FF ; cyan paper, bright
key_off:
  .defb 17, 7, 19, 0, " ", $FF
book_text:
  .defb 22, 0, 0, 19, 1, "UNRAVELING THE Z80", 19, 0
  .defb 22, 1, 0, "The ZX Spectrum 48K samples", $FF
chapter_text:
  .defb 22, 0, 0, "Ch. ", $FF
chapters_help:
  .defb 22, 1, 0, "Letter: a chapter  SPACE: BASIC", $FF
samples_help:
  .defb 22, 1, 0, "Digit: a sample  SPACE: chapters", $FF
footer_text:
  .defb 22, 1, 0, 17, 5, 19, 1, "Press a key for the menu", 17, 7, 19, 0, $FF
go_on_text:
  .defb 22, 1, 0, 17, 5, 19, 1, "Press a key to go on", 17, 7, 19, 0, $FF
no_text:
  .defb 22, 1, 0, "                        ", $FF
