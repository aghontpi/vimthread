import { afterEach, describe, expect, it, vi } from "vitest";

import { normalKey } from "../src/index.js";
import { makeEditor } from "./helpers.js";

describe("Redo", () => {
  let app;
  afterEach(() => app?.destroy());

  it("reverses an undo in the rich editor", () => {
    app = makeEditor("rich", ["one two"]);
    app.key("dw");
    app.key("u");
    expect(app.lines()).toEqual(["one two"]);
    app.key(["Ctrl-r"]);
    expect(app.lines()).toEqual(["two"]);
  });

  it("asks the browser to redo in a textarea", () => {
    app = makeEditor("raw", ["one"]);
    document.execCommand = vi.fn(() => true);
    try {
      app.key(["Ctrl-r"]);
      expect(document.execCommand).toHaveBeenCalledWith("redo");
    } finally {
      delete document.execCommand;
    }
  });

  it("ignores redo for an adapter without it", () => {
    const buffer = { lines: [{ start: 0, end: 0, text: "" }], cursor: 0 };
    expect(normalKey(buffer, "Ctrl-r")).toBe("normal");
  });
});
