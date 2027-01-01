import { afterEach, describe, expect, it } from "vitest";

import { isSelectionCommand } from "../src/index.js";
import { makeEditor } from "./helpers.js";

describe.each(["raw", "rich"])("Word objects in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it.each([
    ["diw", 5, "one  three", "two"],
    ["daw", 5, "one three", "two "],
    ["diw", 3, "onetwo three", " "],
    ["daw", 3, "one three", " two"],
    ["daw", 9, "one two", " three"],
    ["2diw", 0, "two three", "one "],
    ["d2aw", 0, "three", "one two "],
  ])("%s at column %i", (keys, column, line, text) => {
    open(["one two three"]);
    app.move(0, column);
    app.key(keys);
    expect(app.lines()).toEqual([line]);
    expect(app.register).toMatchObject({ text, linewise: false });
    expect(app.mode()).toBe("normal");
  });

  it("keeps indentation and separates punctuation", () => {
    open(["  one", "a.b"]);
    app.move(0, 3);
    app.key("daw");
    expect(app.lines()).toEqual(["  ", "a.b"]);
    app.move(1, 2);
    app.key("diw");
    expect(app.lines()).toEqual(["  ", "a."]);
  });

  it("changes and yanks a word from its middle", () => {
    open(["one two"]);
    app.move(0, 5);
    app.key("yiw");
    expect(app.register.text).toBe("two");
    expect(app.position()).toEqual([0, 4]);
    app.key("ciw");
    expect(app.mode()).toBe("insert");
    app.type("2");
    app.escape();
    expect(app.lines()).toEqual(["one 2"]);
    app.move(0, 1);
    app.key(".");
    expect(app.lines()).toEqual(["2 2"]);
  });

  it("does nothing on an empty line or for an unknown object", () => {
    open(["", "a"]);
    app.key("ciw");
    expect(app.mode()).toBe("normal");
    app.move(1);
    app.key("diz");
    expect(app.lines()).toEqual(["", "a"]);
  });

  it("repeats with a count", () => {
    open(["a b c d"]);
    app.key("daw2.");
    expect(app.lines()).toEqual(["d"]);
  });

  it.each([
    ["viwd", "one  three"],
    ["vawd", "one three"],
    ["viwiwd", "one three"],
    ["viwiwiwd", "one "],
    ["vhiwd", "oneo three"],
  ])("selects with %s", (keys, line) => {
    open(["one two three"]);
    app.move(0, 5);
    app.key(keys);
    expect(app.lines()).toEqual([line]);
  });

  it("cancels an object with Escape and keeps the selection", () => {
    open(["abc"]);
    app.key(["v", "i", "Escape", "d"]);
    expect(app.lines()).toEqual(["bc"]);
  });

  it("reads the object name as part of the command", () => {
    open(["abc"]);
    const current = app.buffer();
    current.select(current.lines[0].start, current.lines[0].start + 2);
    expect(isSelectionCommand(app.buffer(), "p", "di")).toBe(false);
  });
});
