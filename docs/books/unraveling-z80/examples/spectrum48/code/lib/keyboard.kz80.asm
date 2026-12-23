; The keyboard, from the chapter "Talking to the Outside World".

; Waits until a key is down. Changes A.
wait_key:
  xor a           ; all eight half-rows
  in a,($fe)
  cpl             ; now 1 means pressed
  and %00011111   ; only the five keys
  jr z,wait_key
  ret

; Returns the character of a pressed key in A, or 0 if none.
read_key:
  ld hl,key_table
  ld bc,$FEFE     ; B: the half-row of A8. C: the port
next_row:
  in a,(c)
  ld d,5          ; five keys
next_key:
  rra             ; the next key into C, the carry
  jr nc,key_found ; 0: this one is pressed
  inc hl
  dec d
  jr nz,next_key
  rlc b           ; move the 0 to the next line
  jr c,next_row   ; until it falls out of bit 7
  xor a           ; no key
  ret
key_found:
  ld a,(hl)
  ret

key_table:
  .defb 1, "ZXCV"  ; 1: CAPS SHIFT
  .defb "ASDFG"
  .defb "QWERT"
  .defb "12345"
  .defb "09876"
  .defb "POIUY"
  .defb 13, "LKJH" ; 13: ENTER
  .defb " ", 2, "MNB" ; 2: SYMBOL SHIFT

; Z = 0 when a key is down. Changes A.
any_key:
  xor a           ; all eight half-rows
  in a,($fe)
  cpl
  and %00011111
  ret

; Waits until no key is down. Changes A.
wait_let_go:
  call any_key
  jr nz,wait_let_go
  ret

; Waits for a new key press, and until the key is up again. Changes A.
new_key:
  call wait_let_go
  call wait_key
  jr wait_let_go

; Waits for a new key press and returns its character in A. The shift keys alone do not count.
; Changes BC, D and HL.
get_key:
  call wait_let_go
get_key_loop:
  call read_key
  cp 3            ; 0: no key; 1 and 2: the shifts
  jr c,get_key_loop
  push af
  call wait_let_go
  pop af
  ret
