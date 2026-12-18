import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { MemorySectionType } from "@abstractions/MemorySection";
import {
  parseZ88PartitionLabel,
  resolveZ88KeyboardLayout,
  resolveZ88RomName,
  Z88_DEFAULT_ROM,
  Z88_BASE_CLOCK_FREQUENCY,
  Z88_TACTS_IN_FRAME,
  Z88_UI_FRAME_FREQUENCY,
  z88DisassemblySections,
  z88LcdSizeRegisters,
  z88PartitionDescriptions,
  z88PartitionGroups,
  z88PartitionLabels,
  z88RomFlags
} from "@emu/machines/z88/z88MachineInfo";
import {
  z88CardSizeInBytes,
  z88CardSpec,
  z88ChipMaskForSize,
  z88InternalRamSizeInBytes,
  z88RomImageCardSpec,
  z88SlotHasCard,
  fitZ88CardImage
} from "@emu/machines/z88/z88CardCatalog";
import { CardIds } from "@emu/machines/z88/CardIds";
import { goldens } from "../wasm/z88/z88-goldens";

/*
 * The Z88 machine info and card catalog the machine and the renderer share (Step 0.1 of
 * `dev/plans/CAMBRIDGE_Z88_WASM_MIGRATION_PLAN.md`).
 */

describe("z88MachineInfo", () => {
  it("a frame is 5 ms of the 3.2768 MHz clock, and the UI refreshes every 8th frame", () => {
    expect(Z88_BASE_CLOCK_FREQUENCY).toBe(3_276_800);
    expect(Z88_TACTS_IN_FRAME).toBe(16_384);
    expect(Z88_TACTS_IN_FRAME / Z88_BASE_CLOCK_FREQUENCY).toBe(0.005);
    expect(Z88_UI_FRAME_FREQUENCY).toBe(8);
  });

  it.each([
    ["uk", "uk"],
    ["de", "de"],
    ["fr", "fr"],
    ["es", "es"],
    ["it", "it"],
    ["dk", "dk"],
    ["se", "se"],
    ["us", "uk"],
    [undefined, "uk"],
    [42, "uk"]
  ])("keyboard layout %s resolves to %s", (configured, expected) => {
    expect(resolveZ88KeyboardLayout(configured)).toBe(expected);
  });

  it.each([
    ["z88v50-r1f99aaae", "z88v50b"],
    ["z88v50b", "z88v50b"],
    ["z88v47", "z88v47"],
    ["/Users/me/roms/custom.rom", "/Users/me/roms/custom.rom"],
    ["toString", "toString"],
    [undefined, undefined]
  ])("ROM name %s resolves to %s", (configured, expected) => {
    expect(resolveZ88RomName(configured)).toBe(expected);
  });

  it("the default ROM is bundled", () => {
    expect(existsSync(join(__dirname, "../../src/public/roms", `${Z88_DEFAULT_ROM}.rom`))).toBe(true);
  });

  it("names all 256 banks with two hex digits", () => {
    const labels = z88PartitionLabels();
    expect(Object.keys(labels)).toHaveLength(256);
    expect(labels[0x00]).toBe("00");
    expect(labels[0x3f]).toBe("3F");
    expect(labels[0xff]).toBe("FF");
    expect(z88PartitionGroups()[0x80]).toBe("RAM Banks");
    expect(z88PartitionDescriptions()[0xc2]).toBe("Bank $C2");
  });

  it.each([
    ["0", 0x00],
    ["3f", 0x3f],
    ["FF", 0xff],
    ["100", undefined],
    ["G1", undefined],
    ["", undefined]
  ])("parses partition label '%s' as %s", (label, expected) => {
    expect(parseZ88PartitionLabel(label)).toBe(expected);
  });

  it("no 8K page is ROM", () => {
    expect(z88RomFlags()).toEqual(new Array(8).fill(false));
  });

  it("disassembles the whole 64K, whatever the view's (hidden) RAM and Screen options - F3", () => {
    // --- The Z88's 64K is four paged segments: no ROM/RAM/screen split as on the Spectrum. The
    // --- Spectrum ranges it used to answer left $4000-$5AFF out with the view's defaults (ram, no screen).
    const whole = [{ startAddress: 0, endAddress: 0xffff, sectionType: MemorySectionType.Disassemble }];
    for (const options of [{}, { ram: true }, { screen: true }, { ram: true, screen: true }]) {
      expect(z88DisassemblySections(options), JSON.stringify(options)).toEqual(whole);
    }
  });
});

describe("z88CardCatalog", () => {
  it.each([32, 64, 128, 256, 512, 1024])("a %dK card is %dK * 1024 bytes", (sizeK) => {
    expect(z88CardSizeInBytes(sizeK)).toBe(sizeK * 1024);
  });

  it.each([0, 16, 2048])("rejects a %dK card", (sizeK) => {
    expect(() => z88CardSizeInBytes(sizeK)).toThrow(`Invalid card size: ${sizeK}`);
  });

  it.each([
    [0x00_0000, 0x00],
    [0x00_8000, 0x01],
    [0x01_0000, 0x03],
    [0x02_0000, 0x07],
    [0x04_0000, 0x0f],
    [0x08_0000, 0x1f],
    [0x10_0000, 0x3f]
  ])("a card of %d bytes decodes chip mask %d", (size, mask) => {
    expect(z88ChipMaskForSize(size)).toBe(mask);
  });

  it("rejects a size no card has", () => {
    expect(() => z88ChipMaskForSize(0x1_2345)).toThrow("Invalid memory card size");
  });

  it.each([
    [0x00, 0x00_0000],
    [0x01, 0x00_8000],
    [0x03, 0x01_0000],
    [0x07, 0x02_0000],
    [0x0f, 0x04_0000],
    [0x1f, 0x08_0000],
    [undefined, 0x08_0000],
    [0x55, 0x08_0000]
  ])("internal RAM mask %s selects %d bytes", (mask, size) => {
    expect(z88InternalRamSizeInBytes(mask)).toBe(size);
  });
});

describe("z88CardSpec / z88SlotHasCard / z88RomImageCardSpec (the slot rules)", () => {
  /*
   * What the TypeScript card factory (`createZ88MemoryCard`) made of every card id and size - the
   * card kind and size, or its error - recorded before it was removed
   * (`test/wasm/z88/goldens/z88-card-factory.json`, `dev/plans/CAMBRIDGE_Z88_TYPESCRIPT_REMOVAL_PLAN.md`).
   */
  const factory = goldens("z88-card-factory");

  it.each(Object.values(CardIds).flatMap((id) => [32, 128, 256, 512, 1024, 48].map((size) => [id, size] as const)))(
    "%s of %iK: the spec is the card the TypeScript factory made",
    (id, size) => {
      let spec: unknown;
      try {
        spec = z88CardSpec(id, size);
      } catch (e) {
        spec = { error: (e as Error).message };
      }
      factory.expect(`${id} ${size}K`, spec);
    }
  );

  it("the card dialog's 256K UV EPROM (EPROMUV256) is a 256K UV EPROM (F2)", () => {
    expect(z88CardSpec(CardIds.EPROMUV256, 256)).toEqual({ kind: "UV_EPROM", sizeInBytes: 0x4_0000 });
  });

  it.each([
    [undefined, false],
    [null, false],
    [{ cardType: "RAM32" }, false],
    [{ size: 32, cardType: "-" }, false],
    [{ size: 32, cardType: "RAM32" }, true],
    [{ size: 0, cardType: "ROM" }, true]
  ])("slot %j has a card: %s", (slot, expected) => {
    expect(z88SlotHasCard(slot as any)).toBe(expected);
  });

  it("a ROM image without a slot-0 configuration is a ROM card of the image's size", () => {
    expect(z88RomImageCardSpec(0x2_0000)).toEqual({ kind: "ROM", sizeInBytes: 0x2_0000 });
    expect(() => z88RomImageCardSpec(0x2_0001)).toThrow("Invalid memory card size");
    // --- A 512K image is an AMD flash chip, as OZvm loads it (OZ 4.5+ updates its ROM in slot 0)
    expect(z88RomImageCardSpec(0x8_0000)).toEqual({ kind: "AMD_FLASH_29F040B", sizeInBytes: 0x8_0000 });
    // --- Slot 0's ROM half is 512K; a longer image would overwrite the internal RAM at $080000
    expect(() => z88RomImageCardSpec(0x10_0000)).toThrow("at most 512K");
  });
});

describe("z88LcdSizeRegisters (the LCD size rule)", () => {
  // --- SCW is $FF on the Z88's own LCD (the real Blink has no SCW) and 80 on the larger ones, as
  // --- OZvm reports them (`dev/plans/Z88_OZVM_PARITY_PLAN.md` Phase 5.1)
  it.each([
    [undefined, 0xff, 8],
    ["640x64", 0xff, 8],
    // --- Issue #1743
    ["640x200", 80, 25],
    ["640x256", 80, 32],
    ["640x320", 80, 40],
    ["640x480", 80, 60],
    // --- The 800-pixel sizes were removed (issue #1385): a project that still names one gets 640x64
    ["800x320", 0xff, 8],
    ["800x480", 0xff, 8],
    ["1024x768", 0xff, 8]
  ])("%s: SCW %i, SCH %i", (size, scw, sch) => {
    expect(z88LcdSizeRegisters(size)).toEqual({ scw, sch });
  });
});

describe("fitZ88CardImage (an image smaller than its card)", () => {
  it("returns an image as long as the card unchanged", () => {
    const image = new Uint8Array(0x8000).fill(0x12);
    expect(fitZ88CardImage(image, 0x8000)).toBe(image);
  });

  it("puts a 16K image in the top bank of a 32K card and leaves the rest erased", () => {
    const image = new Uint8Array(0x4000).fill(0x5a);
    image[0x3fff] = 0x3c;
    const fitted = fitZ88CardImage(image, 0x8000);

    expect(fitted.length).toBe(0x8000);
    expect(fitted.subarray(0, 0x4000).every((b) => b === 0xff)).toBe(true);
    expect(fitted[0x4000]).toBe(0x5a);
    // --- The card header, at the top of the image, stays at the top of the card
    expect(fitted[0x7fff]).toBe(0x3c);
  });

  it("puts a 64K image in the top banks of a 128K card", () => {
    const image = new Uint8Array(0x1_0000).fill(0x77);
    const fitted = fitZ88CardImage(image, 0x2_0000);

    expect(fitted[0xffff]).toBe(0xff);
    expect(fitted[0x1_0000]).toBe(0x77);
    expect(fitted[0x1_ffff]).toBe(0x77);
  });

  it("refuses an image that is not a whole number of banks", () => {
    expect(() => fitZ88CardImage(new Uint8Array(100), 0x8000)).toThrow(
      "Invalid initial content size (100/32768)"
    );
    expect(() => fitZ88CardImage(new Uint8Array(0), 0x8000)).toThrow(
      "Invalid initial content size (0/32768)"
    );
  });

  it("refuses an image longer than the card", () => {
    expect(() => fitZ88CardImage(new Uint8Array(0x2_0000), 0x8000)).toThrow(
      "Invalid initial content size (131072/32768)"
    );
  });
});
