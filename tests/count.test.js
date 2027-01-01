import { afterEach, describe, expect, it, vi } from "vitest";

import { normalKey } from "../src/index.js";
import { makeEditor } from "./helpers.js";

describe.each(["raw", "rich"])("Counts in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());
  const words = ["one two three four", "five", "six", "seven"];

  it.each([
    ["3l", [0, 3]],
    ["99l", [0, 17]],
    ["2j", [2, 0]],
    ["99j", [3, 0]],
    ["3w", [0, 14]],
    ["2e", [0, 6]],
    ["3G", [2, 0]],
    ["3gg", [2, 0]],
    ["2$", [1, 3]],
    ["10l", [0, 10]],
    ["G2k", [1, 0]],
    ["$3b", [0, 4]],
  ])("moves with %s", (keys, position) => {
    open(words);
    app.key(keys);
    expect(app.position()).toEqual(position);
  });

  it.each([
    ["2dd", ["six", "seven"]],
    ["d2d", ["six", "seven"]],
    ["d2j", ["seven"]],
    ["99dd", [""]],
    ["d3G", ["seven"]],
    ["d2w", ["three four", "five", "six", "seven"]],
    ["2dw", ["three four", "five", "six", "seven"]],
    ["d2e", [" three four", "five", "six", "seven"]],
    ["3x", [" two three four", "five", "six", "seven"]],
    ["99x", ["", "five", "six", "seven"]],
    ["2D", ["", "six", "seven"]],
  ])("edits with %s", (keys, lines) => {
    open(words);
    app.key(keys);
    expect(app.lines()).toEqual(lines);
  });

  it("changes two words and keeps the following space", () => {
    open(["one two three"]);
    app.key("c2w");
    expect(app.lines()).toEqual([" three"]);
    expect(app.mode()).toBe("insert");
  });

  it("stops dw at the end of the last counted word's line", () => {
    open(["one two", "three"]);
    app.key("d2w");
    expect(app.lines()).toEqual(["", "three"]);
  });

  it("yanks and pastes repeatedly", () => {
    open(["a", "b"]);
    app.key("yy2p");
    expect(app.lines()).toEqual(["a", "a", "a", "b"]);
  });

  it("repeats a character paste", () => {
    open(["ab"]);
    app.key("ylx3p");
    expect(app.lines()).toEqual(["baaa"]);
    expect(app.position()).toEqual([0, 3]);
  });

  it("extends a Visual selection by a count", () => {
    open(["abcdef"]);
    app.key("v3ld");
    expect(app.lines()).toEqual(["ef"]);
  });
});

describe("Counts for undo", () => {
  it("parses a very long pending count quickly", () => {
    const buffer = { lines: [{ start: 0, end: 0, text: "" }], cursor: 0 };
    const started = performance.now();
    expect(normalKey(buffer, "q", "9".repeat(100_000) + "x")).toBe("normal");
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it("repeats undo and redo", () => {
    const buffer = { lines: [{ start: 0, end: 0, text: "" }], cursor: 0, undo: vi.fn(), redo: vi.fn() };
    const press = (keys) => {
      let pending = null;
      for (const key of keys) pending = normalKey(buffer, key, pending);
    };
    press(["3", "u"]);
    press(["2", "Ctrl-r"]);
    expect(buffer.undo).toHaveBeenCalledTimes(3);
    expect(buffer.redo).toHaveBeenCalledTimes(2);
  });
});
