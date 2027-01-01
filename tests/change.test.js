import { afterEach, describe, expect, it } from "vitest";

import { makeEditor } from "./helpers.js";

describe.each(["raw", "rich"])("Change commands in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it.each([
    ["cw", 0, [" two three"], "one"],
    ["cw", 2, ["on two three"], "e"],
    ["cw", 3, ["onetwo three"], " "],
    ["ce", 0, [" two three"], "one"],
    ["c$", 4, ["one "], "two three"],
    ["C", 4, ["one "], "two three"],
    ["cb", 4, ["two three"], "one "],
  ])("applies %s from column %i and enters Insert mode", (keys, column, lines, text) => {
    open(["one two three"]);
    app.move(0, column);
    app.key(keys);
    expect(app.lines()).toEqual(lines);
    expect(app.register).toMatchObject({ text, linewise: false });
    expect(app.mode()).toBe("insert");
  });

  it("types the replacement where the word was", () => {
    open(["one two"]);
    app.key("cw");
    app.type("uno");
    expect(app.lines()).toEqual(["uno two"]);
  });

  it("clears a line with cc and keeps the row", () => {
    open(["a", "middle", "last"]);
    app.move(1, 2);
    app.key("cc");
    expect(app.lines()).toEqual(["a", "", "last"]);
    expect(app.register).toMatchObject({ text: "middle", linewise: true });
    expect(app.position()).toEqual([1, 0]);
    expect(app.mode()).toBe("insert");
  });

  it("changes several lines into one with cj", () => {
    open(["a", "middle", "last"]);
    app.key("cj");
    app.type("x");
    expect(app.lines()).toEqual(["x", "last"]);
    expect(app.register).toMatchObject({ text: "a\nmiddle", linewise: true });
  });

  it("enters Insert mode for C on an empty line", () => {
    open([""]);
    app.key("C");
    expect(app.mode()).toBe("insert");
    expect(app.lines()).toEqual([""]);
  });

  it("deletes to the end of the line with D", () => {
    open(["one two", "next"]);
    app.move(0, 3);
    app.key("D");
    expect(app.lines()).toEqual(["one", "next"]);
    expect(app.register).toMatchObject({ text: " two" });
    expect(app.mode()).toBe("normal");
  });
});
