import { Editor } from "@tiptap/core";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";

import { normalKey } from "../src/index.js";
import { richBuffer } from "../src/tiptap.js";

function run(html, keys, extensions = [StarterKit]) {
  const editor = new Editor({ extensions, content: html });
  try {
    editor.commands.setTextSelection(richBuffer(editor).lines[1].start);
    const register = {};
    let pending = null;
    for (const key of keys) {
      const result = normalKey(richBuffer(editor), key, pending, register);
      pending = result === "normal" ? null : result;
    }
    return editor.getJSON();
  } finally {
    editor.destroy();
  }
}

describe("linewise paste in structured rich text", () => {
  it.each(["yyp", "ddp"])("keeps bullet items separate with %s", (keys) => {
    const doc = run("<ul><li><p>one</p></li><li><p>two</p></li><li><p>three</p></li></ul>", keys);
    const list = doc.content[0];
    expect(list.type).toBe("bulletList");
    const items = list.content.map((item) => item.content[0].content[0].text);
    expect(items).toEqual(keys === "yyp" ? ["one", "two", "two", "three"] : ["one", "three", "two"]);
    expect(list.content.every((item) => item.type === "listItem" && item.content.length === 1)).toBe(true);
  });

  it("keeps task items and their checked state when yanking and pasting", () => {
    const html =
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>one</p></li><li data-type="taskItem" data-checked="true"><p>two</p></li></ul>';
    const doc = run(html, "yyp", [StarterKit, TaskList, TaskItem.configure({ nested: true })]);
    const items = doc.content[0].content;
    expect(items.map((item) => item.type)).toEqual(["taskItem", "taskItem", "taskItem"]);
    expect(items[2].attrs.checked).toBe(true);
  });

  it.each([
    ["<p>one<br>two<br>three</p>", "paragraph", "one\ntwo\ntwo\nthree"],
    ["<pre><code>one\ntwo\nthree</code></pre>", "codeBlock", "one\ntwo\ntwo\nthree"],
  ])("keeps %s within its text block", (html, type, expected) => {
    const doc = run(html, "yyp");
    const block = doc.content[0];
    expect(block.type).toBe(type);
    const text = block.content.map((node) => (node.type === "hardBreak" ? "\n" : node.text)).join("");
    expect(text).toBe(expected);
  });
});
