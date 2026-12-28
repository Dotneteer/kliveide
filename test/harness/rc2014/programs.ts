/** Klive's own ROM programs for the Classic II, used by several suites */

/** Sets the 68B50 to /64 and 8N1, says "Klive RC2014", then echoes every character by polling */
export const ECHO = `
  .org 0
Start:
  ld sp,0
  ld a,3
  out (80h),a
  ld a,16h
  out (80h),a
  ld hl,Text
Send:
  ld a,(hl)
  or a
  jr z,Echo
  call Out
  inc hl
  jr Send
Echo:
  in a,(80h)
  rrca
  jr nc,Echo
  in a,(81h)
  call Out
  jr Echo
Out:
  ld b,a
Wait:
  in a,(80h)
  and 2
  jr z,Wait
  ld a,b
  out (81h),a
  ret
Text:
  .defm "Klive RC2014"
  .defb 13,10,">",0
`;

/** Echoes from the receive interrupt, in IM 1; the main program waits in HALT */
export const ECHO_IM1 = `
  .org 0
  ld sp,0
  im 1
  ld a,3
  out (80h),a
  ld a,96h
  out (80h),a
  jr Main
  .org 38h
  push af
  in a,(81h)
  out (81h),a
  pop af
  ei
  ret
Main:
  ei
  halt
  jr Main
`;
