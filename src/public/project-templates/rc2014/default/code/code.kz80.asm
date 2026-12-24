; An RC2014 program: it prints a line on the terminal and sends back every character you type. Enter
; ends it, and the Small Computer Monitor shows its prompt again.
;
; Run writes the program into the RAM and types G and its address at the monitor's prompt. The monitor
; stays in the ROM, and its functions do the input and output: put the function's number in C and
; use RST 30H.

    .model RC2014

GET_CHAR .equ 01H       ; waits for a character and gives it in A
PUT_CHAR .equ 02H       ; sends the character in A
PUT_TEXT .equ 06H       ; sends the text at DE, up to a zero byte
NEW_LINE .equ 07H       ; starts a new line

    .org 8000H

Start:
    ld de,Greeting
    ld c,PUT_TEXT
    rst 30H
    ld c,NEW_LINE
    rst 30H
Echo:
    ld c,GET_CHAR
    rst 30H
    cp 13
    jr z,Done
    ld c,PUT_CHAR
    rst 30H
    jr Echo
Done:
    ld c,NEW_LINE
    rst 30H
    ret                 ; back to the monitor

Greeting:
    .defm "Hello from the RC2014! Type something, then Enter."
    .defb 0
