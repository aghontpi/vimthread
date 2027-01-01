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

describe.each(["raw", "rich"])("Quote objects in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it.each([
    ['di"', 7, 'say "" now', "hi you"],
    ['di"', 4, 'say "" now', "hi you"],
    ['di"', 11, 'say "" now', "hi you"],
    ['di"', 0, 'say "" now', "hi you"],
    ['da"', 7, "say now", '"hi you" '],
    ['d2i"', 7, "say  now", '"hi you"'],
  ])("%s at column %i", (keys, column, line, text) => {
    open(['say "hi you" now']);
    app.move(0, column);
    app.key(keys);
    expect(app.lines()).toEqual([line]);
    expect(app.register.text).toBe(text);
  });

  it("takes the space before a string at the end of a line", () => {
    open(["a 'b'"]);
    app.move(0, 3);
    app.key("da'");
    expect(app.lines()).toEqual(["a"]);
  });

  it("skips escaped quotes and fails without a pair", () => {
    open(['"a\\"b" "', "x"]);
    app.move(0, 1);
    app.key('di"');
    expect(app.lines()).toEqual(['"" "', "x"]);
    app.move(1);
    app.key('ci"');
    expect(app.mode()).toBe("normal");
  });

  it("changes the text inside quotes and repeats it", () => {
    open(['a = "one"', 'b = "two"']);
    app.key('ci"');
    app.type("3");
    app.escape();
    app.move(1);
    app.key(".");
    expect(app.lines()).toEqual(['a = "3"', 'b = "3"']);
  });

  it("types inside an empty string", () => {
    open(['x ""']);
    app.key('ci"');
    expect(app.mode()).toBe("insert");
    expect(app.position()).toEqual([0, 3]);
  });

  it("selects inside quotes", () => {
    open(['say "hi" now']);
    app.key('vi"d');
    expect(app.lines()).toEqual(['say "" now']);
  });
});

describe.each(["raw", "rich"])("Bracket objects in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it.each([
    ["di(", 5, "f(a, ()) x", "b"],
    ["dib", 2, "f() x", "a, (b)"],
    ["di)", 8, "f() x", "a, (b)"],
    ["d2i(", 5, "f() x", "a, (b)"],
    ["da(", 5, "f(a, ) x", "(b)"],
    ["da(", 1, "f x", "(a, (b))"],
    ["yi(", 5, "f(a, (b)) x", "b"],
  ])("%s at column %i", (keys, column, line, text) => {
    open(["f(a, (b)) x"]);
    app.move(0, column);
    app.key(keys);
    expect(app.lines()).toEqual([line]);
    expect(app.register.text).toBe(text);
  });

  it("does nothing outside brackets or without a closing one", () => {
    open(["a (b"]);
    app.key("di(");
    app.move(0, 3);
    app.key("ci(");
    expect(app.lines()).toEqual(["a (b"]);
    expect(app.mode()).toBe("normal");
  });

  it("crosses lines", () => {
    open(["f(a,", "b) x"]);
    app.move(1);
    app.key("di(");
    expect(app.lines()).toEqual(["f() x"]);
  });

  it("deletes the lines between braces that stand alone", () => {
    open(["if {", "  a", "  b", "}"]);
    app.move(2, 2);
    app.key("di{");
    expect(app.lines()).toEqual(["if {", "}"]);
    expect(app.register).toMatchObject({ text: "  a\n  b", linewise: true });
  });

  it("leaves a line to type on with ci{", () => {
    open(["{", "  a", "}"]);
    app.move(1, 2);
    app.key("ciB");
    expect(app.lines()).toEqual(["{", "", "}"]);
    expect(app.mode()).toBe("insert");
    expect(app.position()).toEqual([1, 0]);
  });

  it("has nothing inside braces on consecutive lines", () => {
    open(["{", "}"]);
    app.key("di}");
    expect(app.lines()).toEqual(["{", "}"]);
  });

  it("takes the next block out when asked again", () => {
    open(["((a))"]);
    app.move(0, 2);
    app.key("vi(i(d");
    expect(app.lines()).toEqual(["()"]);
  });

  it("selects around braces", () => {
    open(["a {b} c"]);
    app.move(0, 3);
    app.key("va{d");
    expect(app.lines()).toEqual(["a  c"]);
  });
});

describe.each(["raw", "rich"])("Paragraph objects in %s mode", (kind) => {
  let app;
  const open = () => (app = makeEditor(kind, ["a", "b", "", "c", "", "d"]));
  afterEach(() => app.destroy());

  it.each([
    ["dip", 1, ["", "c", "", "d"]],
    ["dip", 2, ["a", "b", "c", "", "d"]],
    ["d2ip", 0, ["c", "", "d"]],
    ["dap", 0, ["c", "", "d"]],
    ["dap", 2, ["a", "b", "", "d"]],
    ["dap", 5, ["a", "b", "", "c"]],
    ["d2ap", 0, ["d"]],
    ["vipd", 0, ["", "c", "", "d"]],
  ])("%s on line %i", (keys, row, lines) => {
    open();
    app.move(row);
    app.key(keys);
    expect(app.lines()).toEqual(lines);
  });

  it("yanks a paragraph and pastes it", () => {
    open();
    app.move(1);
    app.key("yip");
    expect(app.register).toMatchObject({ text: "a\nb", linewise: true });
    expect(app.position()).toEqual([0, 0]);
    app.move(5);
    app.key("p");
    expect(app.lines()).toEqual(["a", "b", "", "c", "", "d", "a", "b"]);
  });

  it("changes a paragraph", () => {
    open();
    app.key("cip");
    expect(app.lines()).toEqual(["", "", "c", "", "d"]);
    expect(app.mode()).toBe("insert");
  });
});
