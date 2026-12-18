; Counts to 10 in Counter, then stops at Done: the Southern Cross flow waits for the monitor's key read,
; writes the program at 2000h and its address to ADRESS, and presses Fn 0 (GO)
; (`common/southernCross/codePlacement.ts`)
    .model SouthernCross
Start:
    ld b,10
    xor a
Count:
    inc a
    ld (Counter),a
    djnz Count
Done:
    jr Done
Counter:
    .defb 0
