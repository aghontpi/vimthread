import { Editor, Node } from "@tiptap/core";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";

import { normalKey, visualKey } from "../src/index.js";
import { richBuffer } from "../src/tiptap.js";

const CustomList = Node.create({
  name: "customList",
  group: "block",
  content: "customItem+",
  addAttributes: () => ({ color: { default: "blue" } }),
  parseHTML: () => [{ tag: "section[data-custom-list]" }],
  renderHTML: ({ HTMLAttributes }) => ["section", { ...HTMLAttributes, "data-custom-list": "" }, 0],
});
const CustomItem = Node.create({
  name: "customItem",
  content: "paragraph block*",
  addAttributes: () => ({ priority: { default: 0 } }),
  parseHTML: () => [{ tag: "article[data-custom-item]" }],
  renderHTML: ({ HTMLAttributes }) => ["article", { ...HTMLAttributes, "data-custom-item": "" }, 0],
});
const CustomInline = Node.create({
  name: "customInline",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes: () => ({ id: { default: null } }),
  parseHTML: () => [{ tag: "span[data-custom-inline]" }],
  renderHTML: ({ HTMLAttributes }) => ["span", { ...HTMLAttributes, "data-custom-inline": "" }],
});
const extensions = [StarterKit, TaskList, TaskItem.configure({ nested: true }), CustomList, CustomItem, CustomInline];

function exercise(content, target, keys) {
  const editor = new Editor({ extensions, content });
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines.find((line) => line.text === target).start);
    const register = {};
    let pending = null;
    for (const key of keys) {
      const result = normalKey(buffer(), key, pending, register);
      pending = result === "normal" ? null : result;
    }
    return editor.getJSON();
  } finally {
    editor.destroy();
  }
}

describe("schema-defined Vim structures", () => {
  it.each(["yyp", "ddp"])("preserves ordered list items and numbering with %s", (keys) => {
    const doc = exercise(
      '<ol start="4"><li><p>one</p></li><li><p><strong>two</strong></p></li><li><p>three</p></li></ol>',
      "two",
      keys,
    );
    const list = doc.content[0];
    expect(list.type).toBe("orderedList");
    expect(list.attrs.start).toBe(4);
    const items = list.content.map((item) => item.content[0].content[0]);
    expect(items.map((text) => text.text)).toEqual(
      keys === "yyp" ? ["one", "two", "two", "three"] : ["one", "three", "two"],
    );
    expect(items.filter((text) => text.text === "two").every((text) => text.marks?.[0].type === "bold")).toBe(true);
  });

  it.each(["yyp", "ddp"])("preserves nested list items with %s", (keys) => {
    const doc = exercise(
      "<ul><li><p>one</p></li><li><p>two</p><ul><li><p>child</p></li></ul></li><li><p>three</p></li></ul>",
      "two",
      keys,
    );
    const items = doc.content[0].content;
    const copies = items.filter((item) => item.content[0].content[0].text === "two");
    expect(copies).toHaveLength(keys === "yyp" ? 2 : 1);
    expect(copies.every((item) => item.content[1].type === "bulletList")).toBe(true);
    expect(copies.every((item) => item.content[1].content[0].content[0].content[0].text === "child")).toBe(true);
  });

  it.each([
    ["<p>one</p><h2>two</h2><p>three</p>", "heading", { level: 2 }],
    ["<p>one</p><blockquote><p>two</p></blockquote><p>three</p>", "blockquote", undefined],
  ])("preserves a whole %s block with yyp", (html, type, attrs) => {
    const doc = exercise(html, "two", "yyp");
    expect(doc.content.map((node) => node.type)).toEqual(["paragraph", type, type, "paragraph"]);
    expect(doc.content[2]).toEqual(doc.content[1]);
    if (attrs) expect(doc.content[2].attrs).toMatchObject(attrs);
  });

  it.each(["yyp", "ddp"])("preserves custom item and container attributes with %s", (keys) => {
    const doc = exercise(
      '<section data-custom-list color="red"><article data-custom-item priority="3"><p>one</p></article><article data-custom-item priority="7"><p>two</p></article><article data-custom-item><p>three</p></article></section>',
      "two",
      keys,
    );
    const list = doc.content[0];
    expect(list.type).toBe("customList");
    expect(list.attrs.color).toBe("red");
    const copies = list.content.filter((item) => item.content[0].content[0].text === "two");
    expect(copies).toHaveLength(keys === "yyp" ? 2 : 1);
    expect(copies.map((item) => [item.type, item.attrs])).toEqual(
      Array.from({ length: keys === "yyp" ? 2 : 1 }, () => ["customItem", { priority: 7 }]),
    );
  });
});

it("deletes and restores multiple complete list items", () => {
  const doc = exercise("<ul><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li></ul>", "one", "djp");
  expect(doc.content[0].content.map((item) => item.content[0].content[0].text)).toEqual(["three", "one", "two"]);
});

it("pastes a custom item into a paragraph with its original container attributes", () => {
  const editor = new Editor({
    extensions,
    content:
      '<section data-custom-list color="red"><article data-custom-item priority="7"><p>two</p></article></section><p>notes</p>',
  });
  const register = {};
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines.find((line) => line.text === "two").start);
    normalKey(buffer(), "y", null, register);
    normalKey(buffer(), "y", "y", register);
    buffer().move(buffer().lines.find((line) => line.text === "notes").start);
    normalKey(buffer(), "p", null, register);
    const blocks = editor.getJSON().content;
    expect(blocks[2]).toEqual(blocks[0]);
    expect(editor.state.selection.$from.parent.textContent).toBe("two");
  } finally {
    editor.destroy();
  }
});

it.each(["ddp", "Vyp", "v$yp"])("preserves a custom item with %s", (keys) => {
  const editor = new Editor({
    extensions,
    content:
      '<section data-custom-list><article data-custom-item priority="7"><p>two</p></article><article data-custom-item><p>three</p></article></section>',
  });
  const register = {};
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines[0].start);
    let pending = null;
    let visual = null;
    for (const key of keys) {
      if (visual || key === "V" || key === "v") visual = visualKey(buffer(), key, visual, register);
      else {
        const result = normalKey(buffer(), key, pending, register);
        pending = result === "normal" ? null : result;
      }
    }
    const items = editor.getJSON().content[0].content;
    const copied = items.filter((item) => item.content[0].content[0].text === "two");
    expect(copied).toHaveLength(1 + Number(keys !== "ddp"));
    expect(copied.every((item) => item.attrs.priority === 7)).toBe(true);
  } finally {
    editor.destroy();
  }
});

it("preserves inline marks and custom inline atoms in a characterwise register", () => {
  const editor = new Editor({
    extensions,
    content: '<p><strong>a</strong><span data-custom-inline id="42"></span>b</p>',
  });
  const register = {};
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines[0].start);
    let visual = null;
    for (const key of "vly") visual = visualKey(buffer(), key, visual, register);
    normalKey(buffer(), "$", null, register);
    normalKey(buffer(), "p", null, register);
    const content = editor.getJSON().content[0].content;
    expect(content.filter((node) => node.type === "customInline").map((node) => node.attrs.id)).toEqual([42, 42]);
    expect(content.filter((node) => node.marks?.some((mark) => mark.type === "bold"))).toHaveLength(2);
  } finally {
    editor.destroy();
  }
});
