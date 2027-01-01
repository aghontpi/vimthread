import { BulletList, ListItem } from "@tiptap/extension-list";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";

import { makeEditor } from "./helpers.js";

describe.each(["raw", "rich"])("Find, replace and join in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it.each([
    ["fa", 0, 2],
    ["2fa", 0, 4],
    ["ta", 0, 1],
    ["fa;", 0, 4],
    ["ta;", 0, 3],
    ["fa;,", 0, 2],
    ["Fa", 6, 4],
    ["Ta", 6, 5],
    ["Ta;", 6, 3],
    ["fq", 1, 1],
    ["^", 5, 0],
  ])("moves with %s from column %i", (keys, column, expected) => {
    open(["xxayaza"]);
    app.move(0, column);
    // xxayaza has "a" at columns 2, 4 and 6.
    app.key(keys);
    expect(app.position()).toEqual([0, expected]);
  });

  it("goes to the first non-blank character", () => {
    open(["   indented"]);
    app.move(0, 7);
    app.key("^");
    expect(app.position()).toEqual([0, 3]);
    app.key("d^");
    expect(app.lines()).toEqual(["   indented"]);
  });

  it.each([
    ["dfe", 0, " two", "normal"],
    ["dte", 0, "e two", "normal"],
    ["cfe", 0, " two", "insert"],
    ["dFo", 6, "one two".slice(6), "normal"],
    ["cfq", 0, "one two", "normal"],
  ])("applies %s from column %i", (keys, column, line, mode) => {
    open(["one two"]);
    app.move(0, column);
    app.key(keys);
    expect(app.lines()).toEqual([line]);
    expect(app.mode()).toBe(mode);
  });

  it("finds characters that are also commands", () => {
    open(["a v d"]);
    app.key("fv");
    expect(app.position()).toEqual([0, 2]);
    app.key("vfdd");
    expect(app.lines()).toEqual(["a "]);
  });

  it("replaces characters without entering Insert mode", () => {
    open(["abcd"]);
    app.key("3rx");
    expect(app.lines()).toEqual(["xxxd"]);
    expect(app.position()).toEqual([0, 2]);
    expect(app.mode()).toBe("normal");
    app.key("9ry");
    expect(app.lines()).toEqual(["xxxd"]);
    app.key(["r", "Enter"]);
    expect(app.lines()).toEqual(["xxxd"]);
  });

  it.each([
    ["J", ["one", "  two", "three"], ["one two", "three"], 3],
    ["3J", ["one", "two", "three"], ["one two three"], 7],
    ["J", ["one ", "two"], ["one two"], 4],
    ["J", ["", "two"], ["two"], 0],
    ["3J", ["a", "", "b"], ["a b"], 1],
    ["J", ["only"], ["only"], 0],
  ])("joins with %s", (keys, rows, lines, column) => {
    open(rows);
    app.key(keys);
    expect(app.lines()).toEqual(lines);
    expect(app.position()).toEqual([0, column]);
  });
});

describe("Rich text replace and join", () => {
  let app;
  afterEach(() => app.destroy());

  it("keeps marks when replacing a character", () => {
    app = makeEditor("rich", ["<strong>bold</strong>"]);
    app.key("rg");
    expect(app.editor.getHTML()).toBe("<p><strong>gold</strong></p>");
  });

  it("joins list items into one item", () => {
    app = makeEditor("rich", { html: "<ul><li><p>one</p></li><li><p>two</p></li></ul>" }, [
      StarterKit.configure({ bulletList: false, listItem: false, trailingNode: false }),
      BulletList,
      ListItem,
    ]);
    app.move(0);
    app.key("J");
    expect(app.editor.getHTML()).toBe("<ul><li><p>one two</p></li></ul>");
  });
});
