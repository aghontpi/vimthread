import { afterEach, describe, expect, it } from "vitest";

import { visualKey } from "../src/index.js";
import { makeEditor } from "./helpers.js";

describe.each(["raw", "rich"])("Visual mode operators in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it("changes a character selection", () => {
    open(["one two"]);
    app.key("vec");
    expect(app.lines()).toEqual([" two"]);
    expect(app.register).toMatchObject({ text: "one", linewise: false });
    expect(app.mode()).toBe("insert");
    expect(app.visual()).toBeNull();
    app.type("1");
    expect(app.lines()).toEqual(["1 two"]);
  });

  it("changes whole lines with V", () => {
    open(["one", "two", "three"]);
    app.key("Vjc");
    expect(app.lines()).toEqual(["", "three"]);
    expect(app.register).toMatchObject({ text: "one\ntwo", linewise: true });
    expect(app.mode()).toBe("insert");
    expect(app.position()).toEqual([0, 0]);
  });

  it("changes a selection that crosses lines", () => {
    open(["abc", "def"]);
    app.move(0, 1);
    app.key("vjc");
    expect(app.lines()).toEqual(["af"]);
    expect(app.position()).toEqual([0, 1]);
  });

  it("changes a native selection", () => {
    open(["abcd"]);
    const current = app.buffer();
    current.select(current.lines[0].start + 1, current.lines[0].start + 3);
    app.key("c");
    expect(app.lines()).toEqual(["ad"]);
    expect(app.mode()).toBe("insert");
  });

  it("repeats a change over the same number of characters", () => {
    open(["one two", "six ten"]);
    app.key("vec");
    app.type("1");
    app.escape();
    app.move(1);
    app.key(".");
    expect(app.lines()).toEqual(["1 two", "1 ten"]);
    expect(app.mode()).toBe("normal");
  });

  it("repeats a delete over the same size", () => {
    open(["abcdefgh"]);
    app.key("vld.");
    expect(app.lines()).toEqual(["efgh"]);
  });

  it("repeats a delete over the same number of lines", () => {
    open(["a", "b", "c", "d", "e"]);
    app.key("Vjd.");
    expect(app.lines()).toEqual(["e"]);
  });

  it("repeats a delete that crosses lines", () => {
    open(["abc", "def", "ghi", "jkl"]);
    app.move(0, 1);
    app.key("vjd");
    expect(app.lines()).toEqual(["af", "ghi", "jkl"]);
    app.move(1, 1);
    app.key(".");
    expect(app.lines()).toEqual(["af", "gl"]);
  });

  it("keeps the last change after a Visual yank", () => {
    open(["abcdef"]);
    app.key("xvly.");
    expect(app.lines()).toEqual(["cdef"]);
  });

  it("returns insert from visualKey for c", () => {
    open(["ab"]);
    const state = visualKey(app.buffer(), "v", null, app.register);
    expect(visualKey(app.buffer(), "c", state, app.register)).toBe("insert");
  });
});
