; An RC2014 program that is the ROM: it starts at 0000H, where the Z80 does after a RESET, and nothing
; else is in the machine. Run plugs it into the ROM socket; the ROM image (.bin) export makes the file
; for an EPROM programmer.
;
; The program sets up the serial chip, a 68B50, and receives by interrupt: each character you type
; goes to the LEDs of the Digital I/O module and back to the terminal.
;
; It is for the Classic II and the Mini II. The Pro and the Zed Pro have another serial chip: use the
; rom-sio template there.

    .model RC2014

SERIAL_CONTROL .equ 80H ; the 68B50's control register (write)
SERIAL_STATUS  .equ 80H ; its status register (read)
SERIAL_DATA    .equ 81H ; the character to send (write), the received one (read)
LEDS           .equ 00H ; the Digital I/O module

RESET_CHIP     .equ 03H ; the 68B50 has no RESET pin: a program resets it
SETTINGS       .equ 96H ; the clock divided by 64 (115200 baud), 8 bits, no parity, 1 stop bit, and an
                        ; interrupt for each received character
CAN_SEND       .equ 02H ; the status bit that says the chip takes a character

    .org 0000H

Start:
    ld sp,0000H         ; the stack grows down from the top of the RAM
    im 1                ; an interrupt calls 0038H
    jr Main

    .org 0038H

; A character has arrived; reading it ends the chip's request
Receive:
    push af
    in a,(SERIAL_DATA)
    out (LEDS),a
    call Send
    pop af
    ei
    ret

Main:
    ld a,RESET_CHIP
    out (SERIAL_CONTROL),a
    ld a,SETTINGS
    out (SERIAL_CONTROL),a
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
    in a,(SERIAL_STATUS)
    and CAN_SEND
    jr z,SendWait
    pop af
    out (SERIAL_DATA),a
    ret

Greeting:
    .defm "Hello from your own ROM! Type something."
    .defb 13, 10, 0
