; A Z80-MBC2 program: it sends a greeting to the terminal, blinks the USER light, and sends back every
; character you type. The board has no ROM: IOS, the firmware of its microcontroller, loads the program
; into RAM and starts the Z80 at 0000H.
;
; Everything outside the RAM goes through IOS. Port 1 stores the number of an operation; port 0 then
; carries its data. Reading port 1 needs no operation: it gives a received character, or 0FFH if none.

    .model Z80MBC2

EXECUTE   .equ 0        ; the operation's data
STORE     .equ 1        ; the operation's number (write)
SERIAL_RX .equ 1        ; a received character (read)
USER_LED  .equ 00H      ; the operation that sets the USER light: bit 0
SERIAL_TX .equ 01H      ; the operation that sends a character

    .org 0000H

Start:
    ld sp,8000H
    ld hl,Greeting
Greet:
    ld a,(hl)
    or a
    jr z,Main
    call Send
    inc hl
    jr Greet

; DE counts the turns of the loop; the light follows bit 5 of D
Main:
    ld de,0
Loop:
    in a,(SERIAL_RX)
    cp 0FFH
    call nz,Send
    inc de
    ld a,e
    or a
    jr nz,Loop
    ld a,USER_LED
    out (STORE),a
    ld a,d
    rlca
    rlca
    rlca
    out (EXECUTE),a
    jr Loop

; Sends the character in A; changes B
Send:
    ld b,a
    ld a,SERIAL_TX
    out (STORE),a
    ld a,b
    out (EXECUTE),a
    ret

Greeting:
    .defm "Hello from the Z80-MBC2!"
    .defb 13, 10, 0
