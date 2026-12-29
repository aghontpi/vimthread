import { Editor } from "@tiptap/core";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";

import { normalKey, visualKey } from "../src/index.js";
import { richBuffer } from "../src/tiptap.js";

const content =
  '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Ship release</p></li></ul><p>Notes</p>';

describe("pasting a copied task", () => {
  it.each(["yy", "Vy", "v$y"])("keeps a task as a checked task after %s and p in a paragraph", (keys) => {
    const editor = new Editor({ extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true })], content });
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
      buffer().move(buffer().lines.find((line) => line.text === "Notes").start);
      normalKey(buffer(), "p", null, register);
      const blocks = editor.getJSON().content;
      expect(blocks.map((block) => block.type)).toEqual(["taskList", "paragraph", "taskList", "paragraph"]);
      expect(blocks[2].content[0].type).toBe("taskItem");
      expect(blocks[2].content[0].attrs.checked).toBe(true);
      expect(blocks[2].content[0].content[0].content[0].text).toBe("Ship release");
    } finally {
      editor.destroy();
    }
  });
});

it("preserves nested tasks when copying a whole task", () => {
  const html =
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Parent</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Child</p></li></ul></li></ul><p>Notes</p>';
  const editor = new Editor({
    extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true })],
    content: html,
  });
  const register = {};
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines[0].start);
    normalKey(buffer(), "y", null, register);
    normalKey(buffer(), "y", "y", register);
    buffer().move(buffer().lines.find((line) => line.text === "Notes").start);
    normalKey(buffer(), "P", null, register);
    const tasks = editor.getJSON().content.filter((block) => block.type === "taskList");
    expect(tasks).toHaveLength(2);
    expect(tasks[0]).toEqual(tasks[1]);
  } finally {
    editor.destroy();
  }
});

it("keeps nested tasks when yanking multiple task lines", () => {
  const html =
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Parent</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Child</p></li></ul></li><li data-type="taskItem" data-checked="false"><p>Sibling</p></li></ul><p>Notes</p>';
  const editor = new Editor({
    extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true })],
    content: html,
  });
  const register = {};
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines[0].start);
    let visual = null;
    for (const key of "Vjjy") visual = visualKey(buffer(), key, visual, register);
    buffer().move(buffer().lines.find((line) => line.text === "Notes").start);
    normalKey(buffer(), "p", null, register);
    const lists = editor.getJSON().content.filter((block) => block.type === "taskList");
    expect(lists).toHaveLength(2);
    expect(lists[1]).toEqual(lists[0]);
  } finally {
    editor.destroy();
  }
});

it("deletes and pastes a checked task without transferring its state to a sibling", () => {
  const html =
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>First</p></li><li data-type="taskItem" data-checked="true"><p>Target</p></li><li data-type="taskItem" data-checked="false"><p>Last</p></li></ul>';
  const editor = new Editor({
    extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true })],
    content: html,
  });
  const register = {};
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines.find((line) => line.text === "Target").start + 2);
    normalKey(buffer(), "d", null, register);
    normalKey(buffer(), "d", "d", register);
    expect(editor.state.selection.$from.parent.textContent).toBe("Last");
    normalKey(buffer(), "P", null, register);
    const items = editor.getJSON().content[0].content;
    expect(items.map((item) => [item.content[0].content[0].text, item.attrs.checked])).toEqual([
      ["First", false],
      ["Target", true],
      ["Last", false],
    ]);
  } finally {
    editor.destroy();
  }
});

it("deletes a parent task with its nested tasks", () => {
  const html =
    '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Parent</p><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Child</p></li></ul></li><li data-type="taskItem" data-checked="false"><p>Sibling</p></li></ul><p>Notes</p>';
  const editor = new Editor({
    extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true })],
    content: html,
  });
  const register = {};
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines.find((line) => line.text === "Parent").start);
    normalKey(buffer(), "d", null, register);
    normalKey(buffer(), "d", "d", register);
    expect(editor.getJSON().content[0].content.map((item) => item.content[0].content[0].text)).toEqual(["Sibling"]);
    expect(editor.state.selection.$from.parent.textContent).toBe("Sibling");
    normalKey(buffer(), "P", null, register);
    expect(editor.getJSON().content[0].content[0].content[1].content[0].content[0].content[0].text).toBe("Child");
  } finally {
    editor.destroy();
  }
});

it("removes the task list when its only task is deleted", () => {
  const editor = new Editor({ extensions: [StarterKit, TaskList, TaskItem.configure({ nested: true })], content });
  try {
    const buffer = () => richBuffer(editor);
    buffer().move(buffer().lines[0].start);
    normalKey(buffer(), "d", null);
    normalKey(buffer(), "d", "d");
    expect(editor.getJSON().content.map((node) => node.type)).toEqual(["paragraph"]);
    expect(editor.state.selection.$from.parent.textContent).toBe("Notes");
  } finally {
    editor.destroy();
  }
});
