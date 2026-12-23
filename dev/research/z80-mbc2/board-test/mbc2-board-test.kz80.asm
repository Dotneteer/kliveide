; Klive's test for a real Z80-MBC2: it answers Q2, Q3 and Q5 of the research pack (README.md, section 15).
;
; Load the HEX file with iLoad (boot mode 5). It prints one line per measurement and halts. It never writes to the SD card.
;
; How it measures: IOS's Systick interrupt comes every 100 ms of IOS's own time. Between two ticks the program counts how
; often it can run a piece of code. `decode.cjs` subtracts the piece's known T-states; what is left is the time IOS held
; the Z80. The interrupt routine does no I/O, so it cannot disturb an operation. A change to a piece of code, or to the
; loop in Measure, needs the same change in `decode.cjs`.

LF      .equ 10
CR      .equ 13
STACK   .equ 0f000h
VECTORS .equ 9000h          ; the IM 2 table, 257 bytes
LOW     .equ 0a0h           ; the two bytes the table is made of
HIGH    .equ 0b0h

  .org 8000h
Start:
  di
  ld sp,STACK
  ld a,0c3h                 ; JP Tick at 0038h
  ld (0038h),a
  ld hl,Tick
  ld (0039h),hl
  im 1
  ld hl,TxtTitle
  call Print

; --- Q3: the free space of the idle transmit buffer
  ld hl,TxtTx
  call Print
  call Pause
  ld a,88h
  out (1),a
  in a,(0)
  call PrintByte
  ld hl,TxtFlags
  call Print
  ld a,83h
  out (1),a
  in a,(0)
  call PrintByte
  call NewLine

; --- Q2: the times
  ld a,0fh                  ; SETTICK, 100 ms
  out (1),a
  ld a,100
  out (0),a
  ld a,0eh                  ; SETIRQ, Systick only
  out (1),a
  ld a,2
  out (0),a
  ei
  ld ix,Tests
  call RunTests

; --- The card, read only
  ld hl,TxtMount
  call Print
  ld a,87h                  ; SDMOUNT
  out (1),a
  in a,(0)
  ld c,a
  call PrintByte
  ld a,c
  or a
  jr nz,NoDisk
  ld hl,TxtDisk
  call Print
  call BodySelDisk
  call DiskError
  ld c,a
  call PrintByte
  ld a,c
  or a
  jr nz,NoDisk
  call NewLine
  call BodySelSector
  ld ix,DiskTests
  call RunTests
  jr Vector
NoDisk:
  ld hl,TxtNoDisk
  call Print

; --- Q5: the byte the Z80 reads as an IM 2 vector. It is last: if the board stops here, the rest is on the screen
Vector:
  ld hl,TxtVector
  call Print
  call Pause
  call FindVector
  call PrintByte
  ld a,' '
  call PutChar
  call FindVector
  call PrintByte
  ld hl,TxtEnd
  call Print
  di
  halt

; ------------------------------------------------------------------------------------------------------------------
; Measuring

; The IM 1 interrupt: counts the ticks
Tick:
  push af
  ld a,(Ticks)
  inc a
  ld (Ticks),a
  pop af
  ei
  ret

; IX: the tests. Each is the code's address, the number of ticks, the name, 0. An address of 0 ends the list.
RunTests:
  ld l,(ix+0)
  ld h,(ix+1)
  ld a,h
  or l
  ret z
  ld (MeasureCall+1),hl
  ld a,(ix+2)
  ld (MeasureTicks+1),a
  inc ix
  inc ix
  inc ix
  call Pause                ; until the line is quiet
  call Measure
  push hl
; --- The name comes after the measurement: TX's carriage returns would overwrite it
RunName:
  ld a,(ix+0)
  inc ix
  or a
  jr z,RunCount
  call PutChar
  jr RunName
RunCount:
  ld a,' '
  call PutChar
  pop hl
  ld a,h
  call PrintByte
  ld a,l
  call PrintByte
  ld a,' '
  call PutChar
  call DiskError            ; 13h outside the disk tests: nothing was opened yet
  call PrintByte
  call NewLine
  jr RunTests

; Returns HL: how often the code ran, FFFFh if it was too often to count
Measure:
  xor a
  ld (Ticks),a
MeasureEdge:
  ld a,(Ticks)
  or a
  jr z,MeasureEdge
  xor a
  ld (Ticks),a
  ld hl,0
MeasureLoop:                ; 80 T, with the code's RET
MeasureCall:
  call 0000h
  inc hl
  ld a,h
  or l
  jr z,MeasureFull
  ld a,(Ticks)
MeasureTicks:
  cp 10
  jr c,MeasureLoop
  ret
MeasureFull:
  dec hl
  ret

; ------------------------------------------------------------------------------------------------------------------
; The pieces of code. They keep HL and IX.

BodyCpu:                    ; 3330 T, no I/O: shows the clock and the tick
  ld b,0
BodyCpuLoop:
  djnz BodyCpuLoop
  ret

BodyStore:                  ; 51 T, 4 STOREs
  ld a,0ffh
  out (1),a
  out (1),a
  out (1),a
  out (1),a
  ret

BodyRx:                     ; 507 T, 1 SERIAL RX. The delay lets a tick in: a SERIAL RX read cancels one that waits
  in a,(1)
  ld b,38
BodyRxLoop:
  djnz BodyRxLoop
  ret

BodyLed:                    ; 72 T, 2 STOREs, 2 writes: off
  ld a,0
  out (1),a
  ld a,0
  out (0),a
  ld a,0
  out (1),a
  ld a,0
  out (0),a
  ret

BodyBank:                   ; 72 T, 2 STOREs, 2 writes: OS bank 0, the one in use
  ld a,0dh
  out (1),a
  ld a,0
  out (0),a
  ld a,0dh
  out (1),a
  ld a,0
  out (0),a
  ret

ReadTwice: .macro(code)     ; 58 T, 2 STOREs, 2 reads
  ld a,{{code}}
  out (1),a
  in a,(0)
  ld a,{{code}}
  out (1),a
  in a,(0)
  ret
  .endm

BodyKey:
  ReadTwice(80h)
BodyFlags:
  ReadTwice(83h)
BodyTxFree:
  ReadTwice(88h)
BodyIrq:
  ReadTwice(89h)
BodyGpio:
  ReadTwice(81h)

BodyClock:                  ; 95 T, 1 STORE, 7 reads
  ld a,84h
  out (1),a
  in a,(0)
  in a,(0)
  in a,(0)
  in a,(0)
  in a,(0)
  in a,(0)
  in a,(0)
  ret

BodyTx:                     ; 1026 T, 1 STORE, 1 write. The delay lets the line send each CR (87 us at 115200)
  ld a,1
  out (1),a
  ld a,CR
  out (0),a
  ld b,76
BodyTxLoop:
  djnz BodyTxLoop
  ret

BodySelDisk:                ; 36 T, 1 STORE, 1 write: disk 0 of the current Disk Set
  ld a,9
  out (1),a
  ld a,0
  out (0),a
  ret

BodySelSector:              ; 90 T, 2 STOREs, 3 writes: track 1, sector 0
  ld a,0ah
  out (1),a
  ld a,1
  out (0),a
  ld a,0
  out (0),a
  ld a,0bh
  out (1),a
  ld a,0
  out (0),a
  ret

ReadBytes: .macro(count)    ; 20 + 24 * count T, 1 STORE, count reads. Leaving READSECT early is allowed
  ld a,86h
  out (1),a
  ld b,{{count}}
ReadLoop:
  in a,(0)
  djnz ReadLoop
  ret
  .endm

BodyRead1:
  ReadBytes(1)
BodyRead32:
  ReadBytes(32)
BodyRead33:
  ReadBytes(33)

BodyRead512:                ; 12310 T, 1 STORE, 512 reads
  ld a,86h
  out (1),a
  ld b,0
BodyReadA:
  in a,(0)
  djnz BodyReadA
  ld b,0
BodyReadB:
  in a,(0)
  djnz BodyReadB
  ret

; ------------------------------------------------------------------------------------------------------------------
; The vector

; Returns A: the byte on the bus in an IM 2 acknowledge. Each of 8 rounds finds one bit: the table holds LOW where the
; bit of the index is 0 and HIGH where it is 1, so the routine's address, whose low byte is the table's at the vector,
; tells the bit. The high byte is LOW or HIGH too, so there are four routines.
FindVector:
  di
  ld hl,0a0a0h
  xor a
  call MakeHandler
  ld hl,0b0a0h
  xor a
  call MakeHandler
  ld hl,0a0b0h
  ld a,1
  call MakeHandler
  ld hl,0b0b0h
  ld a,1
  call MakeHandler
  ld a,VECTORS >> 8
  ld i,a
  ld d,1                    ; the bit
  ld e,0                    ; the vector
VectorBit:
  ld hl,VECTORS
VectorFill:
  ld (hl),LOW
  ld a,l
  and d
  jr z,VectorNext
  ld (hl),HIGH
VectorNext:
  inc l
  jr nz,VectorFill
  inc h
  ld (hl),LOW
  ld a,0ffh
  ld (Bit),a
  im 2
  ei
  ld bc,0
VectorWait:
  ld a,(Bit)
  inc a
  jr nz,VectorCame
  dec bc
  ld a,b
  or c
  jr nz,VectorWait
  di
  im 1
  ld hl,TxtNoInt
  call Print
  xor a
  ret
VectorCame:
  di
  ld a,(Bit)
  or a
  jr z,VectorShift
  ld a,e
  or d
  ld e,a
VectorShift:
  sla d
  jr nz,VectorBit
  im 1
  ld a,e
  ret

; HL: where; A: the bit. LD A,bit; LD (Bit),A; RET, with interrupts left off
MakeHandler:
  ld (hl),3eh
  inc hl
  ld (hl),a
  inc hl
  ld (hl),32h
  inc hl
  ld (hl),Bit & 0ffh
  inc hl
  ld (hl),Bit >> 8
  inc hl
  ld (hl),0c9h
  ret

; ------------------------------------------------------------------------------------------------------------------
; Helpers

DiskError:                  ; A: ERRDISK
  ld a,85h
  out (1),a
  in a,(0)
  ret

Pause:                      ; 1.7M T: 0.2 or 0.4 s
  ld bc,0
PauseLoop:
  dec bc
  ld a,b
  or c
  jr nz,PauseLoop
  ret

PutChar:                    ; keeps everything but the flags
  push af
  ld a,1
  out (1),a
  pop af
  out (0),a
  ret

Print:                      ; HL: text, 0
  ld a,(hl)
  or a
  ret z
  inc hl
  call PutChar
  jr Print

NewLine:
  ld a,CR
  call PutChar
  ld a,LF
  jr PutChar

PrintByte:                  ; A, as two hex digits
  push af
  rrca
  rrca
  rrca
  rrca
  call PrintDigit
  pop af
PrintDigit:
  and 0fh
  add a,90h
  daa
  adc a,40h
  daa
  jr PutChar

; ------------------------------------------------------------------------------------------------------------------
; Data

Tests:
  .defw BodyCpu
  .defb 10
  .defm "CPU"
  .defb 0
  .defw BodyStore
  .defb 10
  .defm "STORE"
  .defb 0
  .defw BodyRx
  .defb 10
  .defm "RX"
  .defb 0
  .defw BodyLed
  .defb 10
  .defm "LED"
  .defb 0
  .defw BodyBank
  .defb 10
  .defm "BANK"
  .defb 0
  .defw BodyKey
  .defb 10
  .defm "KEY"
  .defb 0
  .defw BodyFlags
  .defb 10
  .defm "FLAGS"
  .defb 0
  .defw BodyTxFree
  .defb 10
  .defm "TXFREE"
  .defb 0
  .defw BodyIrq
  .defb 10
  .defm "IRQ"
  .defb 0
  .defw BodyGpio
  .defb 10
  .defm "GPIO"
  .defb 0
  .defw BodyClock
  .defb 10
  .defm "CLOCK"
  .defb 0
  .defw BodyTx
  .defb 10
  .defm "TX"
  .defb 0
  .defw 0

DiskTests:
  .defw BodyRead1
  .defb 20
  .defm "READ1"
  .defb 0
  .defw BodyRead32
  .defb 20
  .defm "READ32"
  .defb 0
  .defw BodyRead33
  .defb 20
  .defm "READ33"
  .defb 0
  .defw BodyRead512
  .defb 50
  .defm "READ512"
  .defb 0
  .defw BodySelSector
  .defb 10
  .defm "SECTOR"
  .defb 0
  .defw BodySelDisk
  .defb 20
  .defm "DISK"
  .defb 0
  .defw 0

TxtTitle:
  .defb CR,LF,CR,LF
  .defm "Klive board test 1 - takes about 40 seconds"
  .defb CR,LF,0
TxtTx:
  .defm "TXBUF "
  .defb 0
TxtFlags:
  .defm " SYSFLAGS "
  .defb 0
TxtMount:
  .defm "MOUNT "
  .defb 0
TxtDisk:
  .defm " OPEN "
  .defb 0
TxtNoDisk:
  .defm " (no disk, skipped)"
  .defb CR,LF,0
TxtVector:
  .defm "VECTOR "
  .defb 0
TxtNoInt:
  .defm "(no interrupt)"
  .defb 0
TxtEnd:
  .defb CR,LF
  .defm "Done. Please copy everything from the boot screen to here."
  .defb CR,LF,0

Ticks:
  .defb 0
Bit:
  .defb 0
