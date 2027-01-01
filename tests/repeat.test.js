import { afterEach, describe, expect, it } from "vitest";

import { makeEditor } from "./helpers.js";

describe.each(["raw", "rich"])("Repeat in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it.each([
    ["x.", ["e two three four"]],
    ["dw.", ["three four"]],
    ["2x.", [" two three four"].map((line) => line.slice(1))],
    ["x3.", [" two three four".slice(1)]],
    ["dw2.", ["four"]],
    ["rz$.", ["zne two three fouz"]],
    ["df .", ["three four"]],
  ])("repeats with %s", (keys, lines) => {
    open(["one two three four"]);
    app.key(keys);
    expect(app.lines()).toEqual(lines);
  });

  it("repeats a line delete and a paste", () => {
    open(["a", "b", "c", "d"]);
    app.key("dd.");
    expect(app.lines()).toEqual(["c", "d"]);
    app.key("yyp.");
    expect(app.lines()).toEqual(["c", "c", "c", "d"]);
  });

  it("types the replacement again after a change", () => {
    open(["one two three"]);
    app.key("cw");
    app.type("1");
    app.type("0");
    app.escape();
    app.move(0, 3);
    app.key(".");
    expect(app.lines()).toEqual(["10 10 three"]);
    expect(app.mode()).toBe("normal");
    expect(app.position()).toEqual([0, 4]);
  });

  it("repeats an insertion on a new line", () => {
    open(["a"]);
    app.key("o");
    app.type("b");
    app.escape();
    app.key(".");
    expect(app.lines()).toEqual(["a", "b", "b"]);
  });

  it("keeps the last change after motions, yanks and failed commands", () => {
    open(["abcdef"]);
    app.key("xlywdfqfq.");
    expect(app.lines()).toEqual(["bdef"]);
  });

  it("does nothing before the first change", () => {
    open(["abc"]);
    app.key(".");
    expect(app.lines()).toEqual(["abc"]);
  });

  it("treats a period as a character for f and r", () => {
    open(["a.b"]);
    app.key("f.");
    expect(app.position()).toEqual([0, 1]);
    app.key("0r.");
    expect(app.lines()).toEqual(["..b"]);
  });
});
