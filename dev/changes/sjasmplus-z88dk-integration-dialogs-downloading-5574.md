---
type: fix
---

SJASMPLUS and z88dk integration dialogs: downloading an SJASMPLUS release that was already in the folder failed, showed only "Not tested", and disabled Test again. Klive now tests and offers the copy you have, and a failed download says so. SJASMPLUS downloads go to `~/sjasmplus` unless you pick another folder, a passed SJASMPLUS test is shown in green, and the Release rows of both dialogs are no longer crowded.
