; Sample: Filling the Screen
; Chapter: Moving Data, "Filling Memory" and "The Fastest Fill: Borrowing the Stack"
;
; Clears the pixels twice: with ldir, which copies each byte to the next, and with push, which writes two
; bytes at a time. Then it shows how long each fill took. The ULA slows both down a little.

.module FillingTheScreen
title: .defb "Filling the Screen", $FF
WINDOW .equ 4         ; the frames each fill is timed in: 80 ms, more than either needs

run:
  ld hl,next_frame
  call set_every_frame
  ld hl,no_fill
  call time_left
  ld (all_the_time),hl

  call noise_picture
  ld hl,ldir_text
  call print_low
  call new_key
  ld hl,fill_ldir
  call time_fill
  push hl
  ld b,50
  call wait_frames

  call noise_picture
  ld hl,push_text
  call print_low
  call new_key
  ld hl,fill_push
  call time_fill
  push hl
  call set_im1

  ld hl,push_time_text
  call print_text
  pop hl
  call print_ms
  ld hl,ldir_time_text
  call print_text
  pop hl
  jp print_ms

fill_ldir:
  ld hl,$4000   ; the first byte of the screen
  ld de,$4001   ; one byte after it
  ld bc,6143    ; the rest of the pixels
  ld (hl),0     ; the value to spread
  ldir          ; copy each byte to the next
  ret

fill_push:
  di                  ; an interrupt would push onto the screen
  ld (restore+1),sp   ; save SP inside the instruction at restore
  ld sp,$5800         ; one byte past the last byte of the pixels
  ld hl,0             ; the two bytes to write
  ld b,192            ; 192 rounds of 32 bytes
fill:
  .loop 16
    push hl           ; SP goes down by two, and HL is written there
  .endl
  djnz fill           ; take one from B and go round until it is zero
restore:
  ld sp,0             ; the 0 has been replaced by the saved SP
  ei                  ; let interrupts back in
no_fill:
  ret

; HL = a fill. Returns HL = its time in units of 10 microseconds: what the window holds without the fill,
; less what is left of it after the fill.
time_fill:
  call time_left
  ex de,hl
  ld hl,(all_the_time)
  or a
  sbc hl,de
  ret

; HL = a routine. Runs it at the start of a window of four frames, and returns HL = the time left after it.
time_left:
  ld (timed_call+1),hl
  halt                ; start with a new frame
  ld a,WINDOW
  ld (frames_left),a
timed_call:
  call no_fill        ; the address is replaced
  ld hl,0
count:                ; one round is 35 T-states: 10 microseconds
  inc hl
  ld a,(frames_left)
  or a
  jr nz,count
  ret

; The interrupt calls this in every frame.
next_frame:
  ld hl,frames_left
  dec (hl)
  ret

; Prints HL, in units of 10 microseconds, as milliseconds with one decimal.
print_ms:
  ld e,10
  call div16          ; tenths of a millisecond
  ld e,10
  call div16          ; HL = milliseconds, A = the tenths
  push af
  call print_dec
  ld a,'.'
  call print_char
  pop af
  add a,'0'
  call print_char
  ld hl,ms_text
  jp print_text

noise_picture:
  ld hl,$0000
  ld de,$4000
  ld bc,6144
  ldir
  ret

frames_left:
  .defb 0
all_the_time:
  .defw 0
ldir_text:
  .defb 22, 1, 0, "Key: clear it with ldir", $FF
push_text:
  .defb 22, 1, 0, "Key: clear it with push", $FF
push_time_text:
  .defb 22, 2, 0, "Time to clear the pixels", 13
  .defb "push:  ", $FF
ldir_time_text:
  .defb 13, "ldir:  ", $FF
ms_text:
  .defb " ms", $FF
.endmodule
