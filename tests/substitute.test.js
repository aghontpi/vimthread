import { afterEach, describe, expect, it } from "vitest";

import { makeEditor } from "./helpers.js";

describe.each(["raw", "rich"])("s, S, X, Y and ~ in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it.each([
    ["s", 1, "acdef", "b"],
    ["3s", 1, "aef", "bcd"],
    ["9s", 1, "a", "bcdef"],
  ])("%s deletes characters and enters Insert mode", (keys, column, line, text) => {
    open(["abcdef"]);
    app.move(0, column);
    app.key(keys);
    expect(app.lines()).toEqual([line]);
    expect(app.register).toMatchObject({ text, linewise: false });
    expect(app.mode()).toBe("insert");
  });

  it("enters Insert mode with s on an empty line", () => {
    open(["", "b"]);
    app.key("s");
    expect(app.lines()).toEqual(["", "b"]);
    expect(app.mode()).toBe("insert");
  });

  it("changes whole lines with S and a count", () => {
    open(["one", "two", "three"]);
    app.move(0, 2);
    app.key("2S");
    expect(app.lines()).toEqual(["", "three"]);
    expect(app.register).toMatchObject({ text: "one\ntwo", linewise: true });
    expect(app.mode()).toBe("insert");
    expect(app.position()).toEqual([0, 0]);
  });

  it.each([
    ["X", "abdef", "c", 2],
    ["2X", "adef", "bc", 1],
    ["9X", "def", "abc", 0],
  ])("%s deletes before the cursor", (keys, line, text, column) => {
    open(["abcdef"]);
    app.move(0, 3);
    app.key(keys);
    expect(app.lines()).toEqual([line]);
    expect(app.register.text).toBe(text);
    expect(app.position()).toEqual([0, column]);
  });

  it("does nothing with X at the start of a line", () => {
    open(["ab", "cd"]);
    app.move(1);
    app.key("X");
    expect(app.lines()).toEqual(["ab", "cd"]);
    expect(app.register.text).toBeUndefined();
  });

  it("yanks lines with Y without moving", () => {
    open(["one", "two", "three"]);
    app.move(0, 2);
    app.key("2Y");
    expect(app.register).toMatchObject({ text: "one\ntwo", linewise: true });
    expect(app.position()).toEqual([0, 2]);
    expect(app.lines()).toEqual(["one", "two", "three"]);
  });

  it.each([
    ["~", "ABc 1é", 1],
    ["3~", "AbC 1é", 3],
    ["9~", "AbC 1É", 5],
  ])("%s switches case and moves on", (keys, line, column) => {
    open(["aBc 1é"]);
    app.key(keys);
    expect(app.lines()).toEqual([line]);
    expect(app.position()).toEqual([0, column]);
    expect(app.register.text).toBeUndefined();
  });

  it("switches case around emoji and stays on an empty line", () => {
    open(["🙂a", ""]);
    app.key("2~");
    expect(app.lines()).toEqual(["🙂A", ""]);
    app.key("j~");
    expect(app.lines()).toEqual(["🙂A", ""]);
  });

  it("repeats ~ and X with .", () => {
    open(["a1bcdefg"]);
    app.key("~..");
    expect(app.lines()).toEqual(["A1Bcdefg"]);
    app.key("$X.");
    expect(app.lines()).toEqual(["A1Bcdg"]);
  });

  it("repeats s and S with the typed text", () => {
    open(["abcd", "efgh"]);
    app.key("2s");
    app.type("X");
    app.escape();
    app.move(0, 1);
    app.key(".");
    expect(app.lines()).toEqual(["XX", "efgh"]);
    app.key("jS");
    app.type("new");
    app.escape();
    app.move(0);
    app.key(".");
    expect(app.lines()).toEqual(["new", "new"]);
  });
});

describe("~ in rich text", () => {
  it("keeps the marks of each character", () => {
    const app = makeEditor("rich", { html: "<p><strong>ab</strong><em>cd</em></p>" });
    try {
      app.key("4~");
      expect(app.editor.getHTML()).toBe("<p><strong>AB</strong><em>CD</em></p>");
    } finally {
      app.destroy();
    }
  });
});
