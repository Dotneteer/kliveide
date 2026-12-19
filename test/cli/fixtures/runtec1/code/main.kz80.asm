; Counts to 10 in Counter, then stops at Done: the TEC-1 flow waits for MON-1B's key loop (the TEC-1D's 2732 with
; MON SELECT high), writes the program at 0800h and its address to ADDRESS, and presses GO
; (`common/tec1/monitors.ts`, `common/tec1/codePlacement.ts`)
    .model TEC1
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
