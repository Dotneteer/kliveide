; Sample: A List of Jobs
; Chapter: The Stack, "Moving SP on Purpose"
;
; SP points to a list of addresses, and each ret starts the next job. Nobody calls the jobs. Interrupts
; are off, because an interrupt would write its return address into the list.

.module AListOfJobs
title: .defb "A List of Jobs", $FF

run:
  ld (old_sp),sp
  di
  ld sp,jobs
  ret             ; start with the first job
jobs:
  .defw clear, draw_sky, draw_ground, finished

clear:
  ld hl,$4000
clear_next:
  ld (hl),0
  inc hl
  ld a,h
  cp $58
  jr nz,clear_next
  ret             ; on to the next job

draw_sky:
  ld hl,$5800
  ld a,%01101000  ; bright cyan
sky_next:
  ld (hl),a
  inc l
  jr nz,sky_next
  inc h
sky_more:
  ld (hl),a
  inc l
  jr nz,sky_more
  ret

draw_ground:
  ld hl,$5A00
  ld a,%00100000  ; green
ground_next:
  ld (hl),a
  inc l
  jr nz,ground_next
  ret

finished:
  ld sp,(old_sp)
  ei
  ret

old_sp:
  .defw 0
.endmodule
