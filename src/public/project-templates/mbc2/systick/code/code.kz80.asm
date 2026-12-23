; A Z80-MBC2 program with interrupts: IOS's Systick, a timer, interrupts the Z80 ten times a second. The
; interrupt blinks the USER light and counts; the main program prints the seconds on the terminal.
;
; IOS keeps one operation at a time. The main program stores an operation's number in port 1, then moves its
; data through port 0. An interrupt between the two would put its own number there, so the main program turns
; interrupts off around each pair.

    .model Z80MBC2

EXECUTE   .equ 0        ; the operation's data
STORE     .equ 1        ; the operation's number
USER_LED  .equ 00H      ; sets the USER light: bit 0
SERIAL_TX .equ 01H      ; sends a character
SETIRQ    .equ 0EH      ; which interrupts IOS raises: bit 0 a received character, bit 1 the Systick
SETTICK   .equ 0FH      ; the Systick's period in ms, 1 to 255
TICKS_SEC .equ 10       ; Systicks in a second

    .org 0000H

Start:
    jp Main

; Interrupt mode 1 calls 0038H. IOS turns its request off as soon as the Z80 accepts it
    .org 0038H

Interrupt:
    push af
    ld a,(Blink)
    xor 1
    ld (Blink),a
    ld a,USER_LED
    out (STORE),a
    ld a,(Blink)
    out (EXECUTE),a
    ld a,(Ticks)
    inc a
    ld (Ticks),a
    pop af
    ei
    ret

    .org 0100H

Main:
    ld sp,8000H
    im 1
    ld a,SETTICK
    out (STORE),a
    ld a,1000 / TICKS_SEC
    out (EXECUTE),a
    ld a,SETIRQ
    out (STORE),a
    ld a,2
    out (EXECUTE),a
    ei

; Sleeps until a second is full, then prints it
Wait:
    halt
    ld a,(Ticks)
    cp TICKS_SEC
    jr c,Wait
    di
    ld a,(Ticks)
    sub TICKS_SEC
    ld (Ticks),a
    ei
    ld a,(Seconds)
    add a,1
    daa
    ld (Seconds),a
    ld a,13                 ; back to the start of the line
    call Send
    ld a,(Seconds)
    rrca
    rrca
    rrca
    rrca
    call SendDigit
    ld a,(Seconds)
    call SendDigit
    jr Wait

; Sends the low digit of A
SendDigit:
    and 0FH
    add a,'0'

; Sends the character in A; changes B
Send:
    ld b,a
    di
    ld a,SERIAL_TX
    out (STORE),a
    ld a,b
    out (EXECUTE),a
    ei
    ret

Blink:   .defb 0
Ticks:   .defb 0
Seconds: .defb 0        ; two decimal digits
