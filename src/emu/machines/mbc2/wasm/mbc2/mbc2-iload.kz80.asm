; Klive's Intel HEX loader for the Z80-MBC2 (`dev/plans/Z80_MBC2_PLAN.md` §0.2): what boot mode 5 starts when the user has
; no SD card. Klive's own code, with the board's rules (`dev/research/z80-mbc2/README.md` §8): it sits at FCF0H, reads
; Intel HEX from the serial line, refuses a record that would reach FCF0H or above, and jumps to the first address of the
; stream. After an error it halts, so only RESET goes on.
;
; The core carries its image in `mbc2-iload.h`. After a change here:
;   MBC2_ILOAD_UPDATE=1 npm test -- test/mbc2-hw/iload.test.ts

LOADER     .equ 0FCF0H
STORE      .equ 1
EXECUTE    .equ 0
SERIAL_RX  .equ 1
SERIAL_TX  .equ 01H
SYSFLAGS   .equ 83H

    .org LOADER

Start:
    ld sp,LOADER
    ld hl,Prompt
    call Print
    xor a
    ld (HaveStart),a

; One record: ':' length address type data checksum. Everything before a ':' is skipped
Record:
    call Receive
    cp ':'
    jr nz,Record
    ld c,0                  ; C: the sum of the record's bytes
    call Byte
    ld b,a                  ; B: the data bytes left
    call Byte
    ld h,a
    call Byte
    ld l,a                  ; HL: where they go
    call Byte
    or a
    jr z,Data
    dec a
    jr z,End
    ld hl,BadType
    jr Fail

Data:
    ld a,b
    or a
    jr z,Checksum
    ld a,(HaveStart)
    or a
    jr nz,DataByte
    ld (FirstAddress),hl
    inc a
    ld (HaveStart),a
DataByte:
    ld a,h                  ; HL >= LOADER?
    cp LOADER / 256
    jr c,Fits
    jr nz,TooHigh
    ld a,l
    cp LOADER & 0FFH
    jr nc,TooHigh
Fits:
    call Byte
    ld (hl),a
    inc hl
    djnz DataByte
Checksum:
    call Byte
    ld a,c
    or a
    jr nz,BadSum
    ld a,'.'
    call Send
    jr Record

; The end record: the sum, then the program. What still waits on the line is not the program's
End:
    call Byte
    ld a,c
    or a
    jr nz,BadSum
    ld a,(HaveStart)
    or a
    jr z,Nothing
    ld hl,Started
    call Print
Drain:
    in a,(SERIAL_RX)
    ld a,SYSFLAGS
    out (STORE),a
    in a,(EXECUTE)
    and 08H                 ; the last read found nothing
    jr z,Drain
    ld hl,(FirstAddress)
    jp (hl)

BadSum:
    ld hl,BadSumText
    jr Fail
TooHigh:
    ld hl,TooHighText
    jr Fail
Nothing:
    ld hl,NothingText
Fail:
    call Print
    di
    halt

; Two hex digits to A, added to the sum in C. Keeps B and HL
Byte:
    call Digit
    add a,a
    add a,a
    add a,a
    add a,a
    ld d,a
    call Digit
    or d
    ld d,a
    add a,c
    ld c,a
    ld a,d
    ret

Digit:
    call Receive
    sub '0'
    jr c,BadDigit
    cp 10
    ret c
    and 0DFH                ; lower case to upper
    sub 'A' - '0'
    jr c,BadDigit
    add a,10
    cp 16
    ret c
BadDigit:
    ld hl,BadDigitText
    jr Fail

; Waits for a character: FFH stands for none, and no Intel HEX file has one
Receive:
    in a,(SERIAL_RX)
    cp 0FFH
    jr z,Receive
    ret

; Prints the text at HL
Print:
    ld a,(hl)
    or a
    ret z
    call Send
    inc hl
    jr Print

Send:
    push af
    ld a,SERIAL_TX
    out (STORE),a
    pop af
    out (EXECUTE),a
    ret

Prompt:       .defm "Send an Intel HEX file:"
              .defb 13, 10, 0
Started:      .defb 13, 10
              .defm "Loaded, starting"
              .defb 13, 10, 0
BadSumText:   .defb 13, 10
              .defm "Bad checksum"
              .defb 0
BadDigitText: .defb 13, 10
              .defm "Not a hex digit"
              .defb 0
BadType:      .defb 13, 10
              .defm "Unknown record type"
              .defb 0
TooHighText:  .defb 13, 10
              .defm "Address FCF0h or above"
              .defb 0
NothingText:  .defb 13, 10
              .defm "Nothing to start"
              .defb 0
HaveStart:    .defb 0
FirstAddress: .defw 0
