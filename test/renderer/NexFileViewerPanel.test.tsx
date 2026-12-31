import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@renderer/controls/Icon", () => ({ Icon: () => null }));

import { NexExtraDataSection } from "@renderer/appIde/DocumentPanels/Next/NexExtraDataSection";
import { loadNexFileContents } from "@renderer/appIde/DocumentPanels/Next/nexFileLoader";

const HEADER_SIZE = 512;
const BANK_SIZE = 0x4000;

describe("NexFileViewerPanel", () => {
  it("reads bank data using NEX file order and actual bank flags", () => {
    const contents = new Uint8Array(HEADER_SIZE + BANK_SIZE * 3);

    contents.set([0x4e, 0x65, 0x78, 0x74], 0); // Next
    contents.set([0x56, 0x31, 0x2e, 0x32], 4); // V1.2
    contents[9] = 3;
    contents[18 + 0] = 1;
    contents[18 + 2] = 1;
    contents[18 + 5] = 1;

    contents[HEADER_SIZE] = 0x55;
    contents[HEADER_SIZE + BANK_SIZE] = 0x22;
    contents[HEADER_SIZE + BANK_SIZE * 2] = 0x00;

    const result = loadNexFileContents(contents);

    expect(result.error).toBeUndefined();
    expect(result.fileInfo?.header.bankFlags[0]).toBe(true);
    expect(result.fileInfo?.header.bankFlags[2]).toBe(true);
    expect(result.fileInfo?.header.bankFlags[5]).toBe(true);
    expect(result.fileInfo?.bankData.map(([bank]) => bank)).toEqual([5, 2, 0]);
    expect(result.fileInfo?.bankData.map(([, data]) => data[0])).toEqual([
      0x55,
      0x22,
      0x00
    ]);
  });

  describe("extra data", () => {
    /** Banks 5 and 2, a ULA screen, and what follows */
    const nexWith = (extra: Uint8Array) => {
      const end = HEADER_SIZE + 0x1b00 + BANK_SIZE * 2;
      const contents = new Uint8Array(end + extra.length);
      contents.set([0x4e, 0x65, 0x78, 0x74, 0x56, 0x31, 0x2e, 0x32], 0);
      contents[9] = 2;
      contents[10] = 0x82;
      contents[18 + 2] = 1;
      contents[18 + 5] = 1;
      contents.set(extra, end);
      return { contents, end };
    };
    const show = (contents: Uint8Array, onOpen = () => {}) =>
      render(
        <NexExtraDataSection
          extraData={loadNexFileContents(contents).fileInfo!.extraData}
          expanded
          onExpandedChange={() => {}}
          onOpen={onOpen}
        />
      );

    it("is read with its offset, and the banks stay the same", () => {
      const { contents, end } = nexWith(new Uint8Array([7, 8, 9]));
      const info = loadNexFileContents(contents).fileInfo!;
      expect(info.extraData).toEqual({ offset: end, data: new Uint8Array([7, 8, 9]) });
      expect(info.bankData.map(([bank]) => bank)).toEqual([5, 2]);
      expect(info.header.numOfExtraBytes).toBe(0);
    });

    it("shows the offset and the size, and opens the bytes", () => {
      const onOpen = vi.fn();
      const { contents } = nexWith(new Uint8Array(1883));
      show(contents, onOpen);
      expect(screen.getByText("Extra Data")).toBeInTheDocument();
      expect(screen.getByText("$009D00 (40192)")).toBeInTheDocument();
      expect(screen.getByText("1,883 bytes")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Open the extra data as its own document" }));
      expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it("shows nothing for a file that ends with its last bank", () => {
      const { contents } = nexWith(new Uint8Array(0));
      expect(loadNexFileContents(contents).fileInfo!.extraData).toBeUndefined();
      expect(show(contents).container).toBeEmptyDOMElement();
    });
  });
});
