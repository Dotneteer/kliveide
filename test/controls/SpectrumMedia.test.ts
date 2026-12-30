import { describe, expect, it } from "vitest";
import {
  describeC64Media,
  describeVic20Media,
  describeSpectrumMedia,
  mediaFileName
} from "@renderer/appEmu/machines/spectrumMedia";
import { decodeCbmDriveStatus, encodeCbmDriveStatus } from "@common/commodore/driveStatus";
import { decodeCbmTapeStatus, encodeCbmTapeStatus, tapeTimeText, type CbmTapeStatus } from "@common/commodore/tapeStatus";
import { machineEmuToolRegistry } from "@renderer/appEmu/tool-registry";
import {
  MEDIA_INFO_MACHINE_IDS,
  MI_SPECTRUM_128,
  MI_SPECTRUM_3E,
  MI_SPECTRUM_48,
  MI_TIMEX,
  MI_HT1080Z, MI_TVC, MI_SAM_COUPE, MI_C64, MI_VIC20,
  MI_SCORPION,
  MI_Z88
} from "@common/machines/constants";
import { SETTING_EMU_SHOW_MEDIA_INFO } from "@common/settings/setting-const";
import { KliveGlobalSettings } from "@common/settings/setting-definitions";

describe("Spectrum media strip", () => {
  it("takes the file name from either separator", () => {
    expect(mediaFileName("/home/me/games/manic.tzx")).toBe("manic.tzx");
    expect(mediaFileName("C:\\games\\jsw.tap")).toBe("jsw.tap");
    expect(mediaFileName("plain.tap")).toBe("plain.tap");
  });

  it("shows only the tape for a model without drives", () => {
    const cards = describeSpectrumMedia({ tape: "/x/manic.tzx" }, 0);
    expect(cards).toEqual([
      {
        mediaId: "tape",
        title: "Tape",
        fileName: "manic.tzx", fullPath: "/x/manic.tzx",
        emptyText: "(no tape)"
      }
    ]);
  });

  it("adds the cartridge card on a Timex 2068 (the DOCK), empty or inserted", () => {
    const empty = describeSpectrumMedia({ tape: "" }, 0, true);
    expect(empty.map((c) => c.mediaId)).toEqual(["tape", "dock"]);
    expect(empty[1]).toMatchObject({ title: "Cartridge", emptyText: "(no cartridge)", fileName: undefined });
    const inserted = describeSpectrumMedia({ dock: "/carts/chess.dck" }, 0, true);
    expect(inserted[1]).toMatchObject({ fileName: "chess.dck", fullPath: "/carts/chess.dck" });
    // --- Not without a DOCK
    expect(describeSpectrumMedia({ dock: "/carts/chess.dck" }, 0).map((c) => c.mediaId)).toEqual(["tape"]);
  });

  it("treats an ejected tape and missing media state as empty", () => {
    expect(describeSpectrumMedia({ tape: "" }, 0)[0].fileName).toBeUndefined();
    expect(describeSpectrumMedia(undefined, 0)[0].fileName).toBeUndefined();
  });

  it("adds one card per floppy drive with write protection", () => {
    const cards = describeSpectrumMedia(
      {
        diskA: { diskFile: "/d/one.dsk", writeProtected: true },
        diskB: {}
      },
      2
    );
    expect(cards.map((c) => c.title)).toEqual(["Tape", "Drive A", "Drive B"]);
    expect(cards.map((c) => c.mediaId)).toEqual(["tape", "diskA", "diskB"]);
    expect(cards[1]).toMatchObject({ fileName: "one.dsk", writeProtected: true });
    expect(cards[2]).toMatchObject({ fileName: undefined, emptyText: "(no disk)" });
    expect(cards[2].writeProtected).toBeUndefined();
  });

  it("adds the Interface 1's two Microdrives, with write protection and the running motor", () => {
    const cards = describeSpectrumMedia(
      { tape: "", microdrive1: { diskFile: "/c/games.mdr", writeProtected: true }, microdrive2: {} },
      0,
      false,
      { motors: 0x01 }
    );
    expect(cards.map((c) => [c.mediaId, c.title, c.driveLetter, c.fileName, c.writeProtected, c.motorOn])).toEqual([
      ["tape", "Tape", undefined, undefined, undefined, undefined],
      ["microdrive1", "Microdrive 1", "1", "games.mdr", true, true],
      ["microdrive2", "Microdrive 2", "2", undefined, undefined, false]
    ]);
    expect(cards[2].emptyText).toBe("(no cartridge)");
    expect(describeSpectrumMedia({ microdrive1: { diskFile: "/c/games.mdr" } }, 0).map((c) => c.mediaId)).toEqual(["tape"]);
  });

  it("shows only drive A on a one-drive +3E", () => {
    expect(describeSpectrumMedia({}, 1).map((c) => c.title)).toEqual(["Tape", "Drive A"]);
  });

  it("registers a switchable strip for the Spectrum models, the HT-1080Z, the TVC, the SAM Coupé, the C64 and the VIC-20, and keeps the Z88 strip fixed", () => {
    expect(MEDIA_INFO_MACHINE_IDS).toEqual([MI_SPECTRUM_48, MI_SPECTRUM_128, MI_SPECTRUM_3E, MI_TIMEX, MI_SCORPION, MI_HT1080Z, MI_TVC, MI_SAM_COUPE, MI_C64, MI_VIC20]);
    for (const id of MEDIA_INFO_MACHINE_IDS) {
      const entry = machineEmuToolRegistry.find((t) => t.machineId === id);
      expect(entry?.visibilitySetting).toBe(SETTING_EMU_SHOW_MEDIA_INFO);
    }
    expect(machineEmuToolRegistry.find((t) => t.machineId === MI_Z88)?.visibilitySetting)
      .toBeUndefined();
    expect(KliveGlobalSettings[SETTING_EMU_SHOW_MEDIA_INFO]?.type).toBe("boolean");
    // --- On unless the user turns it off
    expect(KliveGlobalSettings[SETTING_EMU_SHOW_MEDIA_INFO]?.defaultValue).toBe(true);
  });

  it("packs a Commodore drive's status into one number and back", () => {
    const status = { attached: true, motor: true, led: false, halfTrack: 35 };
    expect(encodeCbmDriveStatus(status)).toBe(0x2305);
    expect(decodeCbmDriveStatus(encodeCbmDriveStatus(status))).toEqual(status);
    expect(decodeCbmDriveStatus(0)).toEqual({ attached: false, motor: false, led: false, halfTrack: 0 });
  });

  it("packs a Datasette's status into one number and back; times read m:ss, h:mm:ss from an hour", () => {
    const status: CbmTapeStatus = { held: true, motor: true, recording: false, seconds: 75, totalSeconds: 3725 };
    expect(decodeCbmTapeStatus(encodeCbmTapeStatus(status))).toEqual(status);
    expect(decodeCbmTapeStatus(0)).toEqual({ held: false, motor: false, recording: false, seconds: 0, totalSeconds: 0 });
    // --- Whole seconds: a report a second while the tape moves
    expect(encodeCbmTapeStatus({ ...status, seconds: 75.9 })).toBe(encodeCbmTapeStatus(status));
    expect(tapeTimeText(0)).toBe("0:00");
    expect(tapeTimeText(75)).toBe("1:15");
    expect(tapeTimeText(3725)).toBe("1:02:05");
  });

  const noTape: CbmTapeStatus = { held: false, motor: false, recording: false, seconds: 0, totalSeconds: 0 };

  it("shows the VIC-20's Datasette and drive 8 as the C64's, and its own cartridge", () => {
    const drive = { attached: true, motor: true, led: false, halfTrack: 36 };
    const tape = { held: true, motor: true, recording: false, seconds: 65, totalSeconds: 190 };
    const media = { tape: "/t/game.tap", diskA: { diskFile: "/d/game.d64" }, c64Cartridge: "/c/c64.crt", vic20Cartridge: "/c/omega.crt" };
    const cards = describeVic20Media(media, drive, tape);
    expect(cards.map((c) => c.mediaId)).toEqual(["tape", "diskA", "vic20Cartridge"]);
    expect(cards.slice(0, 2)).toEqual(describeC64Media(media, drive, tape).slice(0, 2));
    expect(cards[2]).toMatchObject({ title: "Cartridge", fileName: "omega.crt", emptyText: "(no cartridge)" });
  });

  it("shows the C64's Datasette, then drive 8 with its motor, LED and track", () => {
    const busy = describeC64Media(
      { diskA: { diskFile: "/d/game.d64", writeProtected: true } },
      { attached: true, motor: true, led: true, halfTrack: 35 },
      noTape
    );
    expect(busy).toEqual([
      {
        mediaId: "tape",
        title: "Datasette",
        fileName: undefined,
        fullPath: undefined,
        emptyText: "(no tape)",
        motorOn: false,
        motorLamp: undefined,
        counter: undefined
      },
      {
        mediaId: "diskA",
        title: "Drive 8",
        driveLetter: "8",
        fileName: "game.d64",
        fullPath: "/d/game.d64",
        emptyText: "(no disk)",
        writeProtected: true,
        motorOn: true,
        led: true,
        track: "18.5"
      },
      {
        mediaId: "c64Cartridge",
        title: "Cartridge",
        fileName: undefined,
        fullPath: undefined,
        emptyText: "(no cartridge)"
      }
    ]);
    // --- Off the bus: no track, the LED dark, and the card says so when empty
    const off = describeC64Media({}, { attached: false, motor: true, led: true, halfTrack: 34 }, noTape);
    expect(off[1]).toMatchObject({ fileName: undefined, emptyText: "Drive off", motorOn: false, led: false, track: undefined });
  });

  it("shows only the ports the C64 model has (8c)", () => {
    const drive = { attached: true, motor: false, led: false, halfTrack: 36 };
    const ids = (modelId?: string) => describeC64Media({}, drive, noTape, modelId).map((c) => c.mediaId);
    expect(ids()).toEqual(["tape", "diskA", "c64Cartridge"]);
    expect(ids("c64c-ntsc")).toEqual(["tape", "diskA", "c64Cartridge"]);
    expect(ids("sx64")).toEqual(["diskA", "c64Cartridge"]);
    expect(ids("c64gs")).toEqual(["c64Cartridge"]);
  });

  it("shows the tape in the Datasette with its motor lamp and counter, and a blank tape while recording", () => {
    const drive = { attached: true, motor: false, led: false, halfTrack: 36 };
    const playing = describeC64Media(
      { tape: "/t/game.tap" },
      drive,
      { held: true, motor: true, recording: false, seconds: 65, totalSeconds: 190 }
    );
    expect(playing[0]).toMatchObject({
      fileName: "game.tap",
      fullPath: "/t/game.tap",
      motorOn: true,
      motorLamp: true,
      counter: "1:05 / 3:10"
    });
    // --- PLAY held, the motor stopped by the C64: the lamp is dark, not missing
    const stopped = describeC64Media({ tape: "/t/game.tap" }, drive, { held: true, motor: false, recording: false, seconds: 0, totalSeconds: 190 });
    expect(stopped[0]).toMatchObject({ motorOn: false, motorLamp: false, counter: "0:00 / 3:10" });
    // --- RECORD & PLAY on a blank: no file yet, the time recorded so far
    const recording = describeC64Media({}, drive, { held: true, motor: true, recording: true, seconds: 12, totalSeconds: 0 });
    expect(recording[0]).toMatchObject({ fileName: "Blank tape", fullPath: undefined, motorLamp: true, counter: "0:12" });
  });

  it("shows the cartridge in the expansion port (step 7n)", () => {
    const drive = { attached: true, motor: false, led: false, halfTrack: 36 };
    const noTape = { held: false, motor: false, recording: false, seconds: 0, totalSeconds: 0 };
    const cards = describeC64Media({ c64Cartridge: "/c/game.crt" }, drive, noTape);
    expect(cards.map((card) => card.mediaId)).toEqual(["tape", "diskA", "c64Cartridge"]);
    expect(cards[2]).toEqual({
      mediaId: "c64Cartridge",
      title: "Cartridge",
      fileName: "game.crt",
      fullPath: "/c/game.crt",
      emptyText: "(no cartridge)"
    });
  });
});
