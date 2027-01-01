import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import StarterKit from "@tiptap/starter-kit";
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

describe.each(["raw", "rich"])("Visual p in %s mode", (kind) => {
  let app;
  const open = (rows) => (app = makeEditor(kind, rows));
  afterEach(() => app.destroy());

  it("swaps the selection for yanked characters", () => {
    open(["one two"]);
    app.key("yewvep");
    expect(app.lines()).toEqual(["one one"]);
    expect(app.register).toMatchObject({ text: "two", linewise: false });
    expect(app.position()).toEqual([0, 6]);
  });

  it("pastes a counted number of times", () => {
    open(["ab"]);
    app.key("ylfbv3p");
    expect(app.lines()).toEqual(["aaaa"]);
  });

  it("puts characters in place of whole lines", () => {
    open(["one", "two", "three", "x"]);
    app.move(3);
    app.key("yl");
    app.move(0);
    app.key("Vjp");
    expect(app.lines()).toEqual(["x", "three", "x"]);
    expect(app.register).toMatchObject({ text: "one\ntwo", linewise: true });
  });

  it.each([
    [0, ["three", "two", "three"]],
    [1, ["one", "three", "three"]],
    [2, ["one", "two", "three"]],
  ])("replaces line %i with a yanked line", (row, lines) => {
    open(["one", "two", "three"]);
    app.move(2);
    app.key("yy");
    app.move(row);
    app.key("Vp");
    expect(app.lines()).toEqual(lines);
    expect(app.position()).toEqual([row, 0]);
    expect(app.register.linewise).toBe(true);
  });

  it("replaces every line", () => {
    open(["one", "two"]);
    app.key("yyVjp");
    expect(app.lines()).toEqual(["one"]);
  });

  it("splits a line around yanked lines", () => {
    open(["new", "abcd"]);
    app.key("yyj");
    app.move(1, 1);
    app.key("vlp");
    expect(app.lines()).toEqual(["new", "a", "new", "d"]);
    expect(app.register).toMatchObject({ text: "bc", linewise: false });
    expect(app.position()).toEqual([2, 0]);
  });

  it("does nothing with an empty register", () => {
    open(["abc"]);
    app.key("vlp");
    expect(app.lines()).toEqual(["abc"]);
    expect(app.visual()).toBeNull();
  });

  it("pastes over a native selection", () => {
    open(["one two"]);
    app.key("yw");
    const current = app.buffer();
    current.select(current.lines[0].start + 4, current.lines[0].start + 7);
    app.key("p");
    expect(app.lines()).toEqual(["one one "]);
  });

  it("repeats a paste over the same size", () => {
    open(["ab cd ef"]);
    app.key("ylwvp");
    expect(app.lines()).toEqual(["ab ad ef"]);
    // The register now holds the replaced "c", which . pastes over "e".
    app.key("w.");
    expect(app.lines()).toEqual(["ab ad cf"]);
  });
});

describe("Visual p in a task list", () => {
  const task = (text, checked) => `<li data-type="taskItem" data-checked="${checked}"><p>${text}</p></li>`;
  const extensions = [StarterKit, TaskList, TaskItem];

  it.each([0, 1])("keeps the checkbox when pasting over item %i", (row) => {
    const html = `<ul data-type="taskList">${task("a", false)}${task("b", true)}</ul>`;
    const app = makeEditor("rich", { html }, extensions);
    try {
      app.move(1);
      app.key("yy");
      app.move(row);
      app.key("Vp");
      expect(app.lines().slice(0, 2)).toEqual(row === 0 ? ["b", "b"] : ["a", "b"]);
      const items = app.editor.getJSON().content[0].content;
      expect(items.map((item) => item.attrs.checked)).toEqual(row === 0 ? [true, true] : [false, true]);
    } finally {
      app.destroy();
    }
  });
});
