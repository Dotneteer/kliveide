import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@renderer/appIde/services/DocumentServiceProvider", () => {
  const hub = { setDocumentViewState: vi.fn() };
  return { useDocumentHubService: () => hub };
});
vi.mock("@renderer/appIde/services/AppServicesProvider", () => {
  const services = { projectService: {} };
  return { useAppServices: () => services };
});
vi.mock("@renderer/controls/layout/Panel", () => ({ Panel: ({ children }: any) => <div>{children}</div> }));
// --- Like the real editor, it takes the sheet when it mounts and keeps it
vi.mock("@renderer/features/sprite-editor/SpriteEditor", () => ({
  SpriteEditor: ({ context }: any) => {
    const [first] = useState(() => context.fileInfo.sprites[0][0]);
    return <span data-testid="pixel">{first}</span>;
  }
}));

import { createSprFileEditorPanel } from "@renderer/features/sprite-editor/SprFileEditorPanel";

const sheet = (value: number) => new Uint8Array(256).fill(value);
const document = { id: "/p/a.spr" } as any;

describe("the sprite editor of a file changed on disk", () => {
  it("shows the new sheet", () => {
    const panel = (contents: Uint8Array) => createSprFileEditorPanel({ document, contents, viewState: {} });
    const { rerender } = render(panel(sheet(1)));
    expect(screen.getByTestId("pixel").textContent).toBe("1");
    rerender(panel(sheet(2)));
    expect(screen.getByTestId("pixel").textContent).toBe("2");
  });
});
