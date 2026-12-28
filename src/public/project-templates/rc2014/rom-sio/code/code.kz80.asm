; An RC2014 program that is the ROM, for the kits with a Dual Serial Module: the Pro and the Zed Pro. It
; starts at 0000H, where the Z80 does after a RESET, and nothing else is in the machine. Run plugs it into
; the ROM socket; the ROM image (.bin) export makes the file for the Pro's EPROM.
;
; The program sets up port A of the serial chip, a Z80 SIO/2, and receives by interrupt: each character
; you type goes to the LEDs of the Digital I/O module and back to the terminal.

    .model RC2014

SIO_CONTROL    .equ 80H ; port A's control registers
SIO_DATA       .equ 81H ; the character to send (write), the received one (read)
LEDS           .equ 00H ; the Digital I/O module
PAGE_0         .equ 78H ; the Zed Pro: the 16K page at 0000H; 79H-7BH are for the other three windows
PAGE_3         .equ 7BH ; the 16K page at C000H
PAGE_ENABLE    .equ 7CH ; bit 0 turns its paging on
FIRST_RAM_PAGE .equ 20H ; pages 00H-1FH are ROM, 20H-3FH RAM

HAS_CHARACTER  .equ 01H ; the bits of the chip's status: a received character waits
CAN_SEND       .equ 04H ; and it takes a character to send

    .org 0000H

; The Zed Pro has no RAM until a program pages some in; the Pro has nothing at these ports. There is no
; stack yet, so no CALL either
Start:
    xor a
    out (PAGE_0),a
    ld a,FIRST_RAM_PAGE
    out (PAGE_3),a
    ld a,1
    out (PAGE_ENABLE),a
    ld sp,0000H         ; the stack grows down from the top of the RAM
    im 1                ; an interrupt calls 0038H
    jr Main

    .org 0038H

; A character has arrived; reading it ends the chip's request
Receive:
    push af
ReceiveNext:
    in a,(SIO_DATA)
    out (LEDS),a
    call Send
    in a,(SIO_CONTROL)
    and HAS_CHARACTER
    jr nz,ReceiveNext
    pop af
    ei
    reti                ; tells the chip that the interrupt is served

Main:
    ld hl,Settings
    ld b,SettingsEnd - Settings
    ld c,SIO_CONTROL
    otir
    ld hl,Greeting
Greet:
    ld a,(hl)
    or a
    jr z,Wait
    call Send
    inc hl
    jr Greet
Wait:
    ei
    halt                ; the CPU sleeps until a character arrives
    jr Wait

; Sends the character in A
Send:
    push af
SendWait:
    in a,(SIO_CONTROL)
    and CAN_SEND
    jr z,SendWait
    pop af
    out (SIO_DATA),a
    ret

; Each register's number, then its value
Settings:
    .defb 18H           ; reset the port
    .defb 4, 0C4H       ; the clock divided by 64 (115200 baud), 1 stop bit, no parity
    .defb 3, 0C1H       ; receive 8 bits
    .defb 5, 6AH        ; send 8 bits, and let the terminal send (RTS)
    .defb 1, 18H        ; an interrupt for each received character
SettingsEnd:

Greeting:
    .defm "Hello from your own ROM! Type something."
    .defb 13, 10, 0
