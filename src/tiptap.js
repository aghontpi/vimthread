import { DOMSerializer, Fragment, DOMParser as ProseMirrorDOMParser, Slice } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";

import { appendLines } from "./lines.js";

// Identify a repeated, schema-defined item by its position in its container.
// This also works for extensions that use their own item and list names.
function structureAt(doc, row) {
  const $pos = doc.resolve(row.start);
  if (!$pos.parent.isTextblock || row.start !== $pos.start() || row.end !== $pos.end()) return null;
  const depth = $pos.depth - 1;
  if (depth > 1) {
    const node = $pos.node(depth);
    const container = $pos.node(depth - 1);
    const match = container.type.contentMatch.matchType(node.type);
    if (node.firstChild?.isTextblock && match?.matchType(node.type) && $pos.index(depth) === 0) {
      return {
        kind: "item",
        node,
        container,
        index: $pos.index(depth - 1),
        start: $pos.before(depth),
        end: $pos.after(depth),
        containerStart: $pos.before(depth - 1),
        containerEnd: $pos.after(depth - 1),
      };
    }
  }
  return blockAt($pos, row);
}

function blockAt($pos, row) {
  if ($pos.depth >= 1) {
    const node = $pos.node(1);
    if (node.type.name === "paragraph") return null;
    const start = $pos.before(1);
    let textblocks = 0;
    let textStart = node.isTextblock ? start + 1 : null;
    if (node.isTextblock) textblocks = 1;
    else
      node.descendants((child, pos) => {
        if (child.isTextblock) {
          textblocks++;
          textStart = start + 2 + pos;
          return false;
        }
      });
    if (textblocks === 1 && textStart === row.start) {
      return { kind: "block", node, start, end: $pos.after(1), offset: row.start - start };
    }
  }
  return null;
}

function describeStructure(unit, serializer) {
  if (!unit) return null;
  let markdown;
  if (serializer) {
    try {
      const attrs = unit.container ? { ...unit.container.attrs } : null;
      if (unit.container?.type.name === "orderedList" && typeof attrs.start === "number") attrs.start += unit.index;
      const node = unit.container ? unit.container.type.create(attrs, unit.node) : unit.node;
      markdown = serializer.serialize(Fragment.from(node));
    } catch {
      // An extension may provide a ProseMirror node without a Markdown serializer.
    }
  }
  return {
    kind: unit.kind,
    node: unit.node.toJSON(),
    container: unit.container ? { type: unit.container.type.name, attrs: unit.container.attrs } : null,
    end: unit.end,
    offset: unit.offset ?? 2,
    markdown,
  };
}

function parseRawStructure(schema, parser, text) {
  if (!parser || !text.trim()) return null;
  const body = new window.DOMParser().parseFromString(parser.parse(text), "text/html").body;
  const doc = ProseMirrorDOMParser.fromSchema(schema).parse(body);
  if (doc.childCount !== 1 || doc.firstChild?.type.name === "paragraph") return null;
  let row;
  doc.descendants((node, pos) => {
    if (row) return false;
    if (node.isTextblock) {
      row = { start: pos + 1, end: pos + 1 + node.content.size };
      return false;
    }
  });
  return row ? describeStructure(structureAt(doc, row)) : null;
}

function deletionRanges(units) {
  const ranges = [];
  for (let i = 0; i < units.length; ) {
    const unit = units[i++];
    let { start, end } = unit;
    let count = 1;
    while (
      i < units.length &&
      unit.kind === "item" &&
      units[i].containerStart === unit.containerStart &&
      units[i].index === unit.index + count
    ) {
      end = units[i++].end;
      count++;
    }
    if (unit.kind === "item" && count === unit.container.childCount) {
      start = unit.containerStart;
      end = unit.containerEnd;
    }
    ranges.push({ start, end });
  }
  return ranges;
}

function deletionCursor(units, fallback) {
  const first = units[0];
  const last = units.at(-1);
  if (last.kind === "item" && last.index + 1 < last.container.childCount) {
    return { target: last.end + 2, direction: 1 };
  }
  if (first.kind === "item" && first.index > 0) {
    const previous = first.container.child(first.index - 1);
    return { target: first.start - previous.nodeSize + 2, direction: -1 };
  }
  return { target: fallback, direction: 1 };
}

function removeStructures(editor, doc, rows) {
  const units = [];
  let coveredUntil = -1;
  for (const row of rows) {
    if (row.start < coveredUntil) continue;
    const unit = structureAt(doc, row);
    if (!unit) return false;
    units.push(unit);
    coveredUntil = unit.end;
  }
  if (!units.length) return false;
  const ranges = deletionRanges(units);
  const { target, direction } = deletionCursor(units, ranges[0].start);
  const tr = editor.state.tr;
  for (const range of ranges.reverse()) tr.deleteRange(range.start, range.end);
  const mapped = Math.min(tr.mapping.map(target, direction), tr.doc.content.size);
  tr.setSelection(TextSelection.near(tr.doc.resolve(mapped), direction));
  editor.view.dispatch(tr);
  return true;
}

// Rewrite text node by node so that every piece keeps its own marks.
function transformText(editor, from, to, map) {
  const { doc, schema, tr } = editor.state;
  const edits = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return;
    const start = Math.max(from, pos);
    const end = Math.min(to, pos + node.nodeSize);
    const text = node.text.slice(start - pos, end - pos);
    const next = map(text);
    if (next !== text) edits.push({ start, end, content: schema.text(next, node.marks) });
  });
  // Apply from the end so that earlier positions stay valid.
  for (const { start, end, content } of edits.reverse()) tr.replaceWith(start, end, content);
  editor.view.dispatch(tr);
}

function isNestedItem($pos, type) {
  for (let depth = $pos.depth; depth > 2; depth--) {
    if ($pos.node(depth).type === type) return $pos.node(depth - 2).type === type;
  }
  return false;
}

// A list is indented by nesting its items. Other rows are left to the engine.
function shiftItems(editor, doc, rows, levels) {
  const unit = structureAt(doc, rows[0]);
  if (unit?.kind !== "item" || !unit.container.type.isInGroup("list")) return false;
  const { type } = unit.node;
  editor.commands.setTextSelection({ from: rows[0].start, to: rows.at(-1).end });
  for (let i = 0; i < Math.abs(levels); i++) {
    if (levels > 0) editor.commands.sinkListItem(type.name);
    // Like Vim, < stops at the margin instead of leaving the list.
    else if (isNestedItem(editor.state.selection.$from, type)) editor.commands.liftListItem(type.name);
  }
  editor.commands.setTextSelection(editor.state.selection.from);
  return true;
}

function leafText(node) {
  if (node.type.name === "hardBreak") return "\n";
  if (node.type.name === "mention") return "@" + (node.attrs.label || node.attrs.id);
  return "\uFFFC";
}

function textSlice(schema, entry) {
  if (entry.slice) return Slice.fromJSON(schema, entry.slice);
  const parts = entry.text.split("\n");
  if (parts.length === 1) return new Slice(Fragment.from(schema.text(entry.text)), 0, 0);
  const paragraphs = parts.map((part) => schema.nodes.paragraph.create(null, part ? schema.text(part) : null));
  return new Slice(Fragment.fromArray(paragraphs), 1, 1);
}

function inlineContent(schema, line) {
  if (line.slice) return Slice.fromJSON(schema, line.slice).content;
  return line.text ? Fragment.from(schema.text(line.text)) : Fragment.empty;
}

// Keep positions in the editor's own coordinate system. Inline atoms (mentions)
// occupy one ProseMirror position regardless of their displayed label.
export function richBuffer(editor) {
  const { doc, selection } = editor.state;
  const lines = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return;
    const text = node.textBetween(0, node.content.size, "", (leaf) =>
      leaf.type.name === "hardBreak" ? "\n" : "\uFFFC",
    );
    appendLines(lines, text, pos + 1);
    return false;
  });
  return {
    lines,
    cursor: selection.head,
    snapshot: () => richBuffer(editor),
    from: selection.from,
    to: selection.to,
    select: (from, to) => editor.commands.setTextSelection({ from, to }),
    move: (pos) => editor.commands.setTextSelection(pos),
    remove: (from, to) => editor.commands.deleteRange({ from, to }),
    replace: (from, to, text) => editor.view.dispatch(editor.state.tr.insertText(text, from, to)),
    transform: (from, to, map) => transformText(editor, from, to, map),
    position: () => editor.state.selection.head,
    removeStructures: (rows) => removeStructures(editor, doc, rows),
    shift: (rows, levels) => shiftItems(editor, doc, rows, levels),
    open: () => editor.commands.splitBlock(),
    undo: () => editor.commands.undo(),
    redo: () => editor.commands.redo(),
    read: (from, to) => {
      return {
        structure: describeStructure(structureAt(doc, { start: from, end: to }), editor.storage.markdown?.serializer),
        text: doc.textBetween(from, to, "\n", leafText),
        slice: doc.slice(from, to).toJSON(),
      };
    },
    pasteText: (pos, entry) => {
      const schema = doc.type.schema;
      const slice = textSlice(schema, entry);
      const tr = editor.state.tr.replaceRange(pos, pos, slice);
      const end = tr.mapping.map(pos, 1);
      editor.view.dispatch(tr);
      return end;
    },
    pasteLines: (row, entry, before) => {
      const pos = before ? row.start : row.end;
      const resolved = doc.resolve(pos);
      const destination = structureAt(doc, row);
      const inserted = pasteStructure(editor, entry, resolved, destination, before);
      if (inserted !== undefined) return inserted;
      if (resolved.parent.type.name === "codeBlock") {
        const tr = editor.state.tr.insertText(before ? entry.text + "\n" : "\n" + entry.text, pos);
        editor.view.dispatch(tr);
        return before ? pos : pos + 1;
      }

      const listPosition = pasteList(editor, entry, resolved, destination, before);
      if (listPosition !== undefined) return listPosition;
      return pasteParagraphs(editor, row, entry, before);
    },
  };
}

function pasteStructure(editor, entry, resolved, destination, before) {
  const schema = editor.state.schema;
  const units = entry.lines.map(
    (line) =>
      line.structure ?? (line.raw ? parseRawStructure(schema, editor.storage.markdown?.parser, line.text) : null),
  );
  if (!units.length || !units.every(Boolean)) return;
  if (!units.every((unit) => unit.kind === units[0].kind)) return;
  let nodes;
  try {
    nodes = units.map((unit) => schema.nodeFromJSON(unit.node));
  } catch {
    // The register can come from an editor with a different schema.
    return;
  }
  if (units[0].kind === "item") return pasteItems(editor, units, nodes, resolved, destination, before);
  if (resolved.depth >= 1) {
    const at = before ? resolved.before(1) : resolved.after(1);
    editor.view.dispatch(editor.state.tr.insert(at, Fragment.fromArray(nodes)));
    return at + units[0].offset;
  }
}

function pasteItems(editor, units, nodes, resolved, destination, before) {
  const { type, attrs } = units[0].container;
  if (!units.every((unit) => unit.container.type === type)) return;
  const content = Fragment.fromArray(nodes);
  if (destination?.kind === "item" && destination.container.type.name === type) {
    const at = before ? destination.start : destination.end;
    editor.view.dispatch(editor.state.tr.insert(at, content));
    return at + 2;
  }
  const wrapper = editor.state.schema.nodes[type];
  if (!wrapper?.validContent(content)) return;
  const at = before ? resolved.before(1) : resolved.after(1);
  editor.view.dispatch(editor.state.tr.insert(at, wrapper.create(attrs, content)));
  return at + 3;
}

function taskNode(editor, line) {
  const { schema } = editor.state;
  const { taskList, taskItem, paragraph } = schema.nodes;
  const { item } = line;
  if (item?.node) return schema.nodeFromJSON(item.node);
  if (!item?.raw) return taskItem.create(item?.attrs, paragraph.create(null, inlineContent(schema, line)));
  const parser = editor.storage.markdown?.parser;
  if (parser) {
    const html = parser.parse(item.markdown.trim());
    const body = new window.DOMParser().parseFromString(html, "text/html").body;
    const parsed = ProseMirrorDOMParser.fromSchema(schema).parse(body);
    if (parsed.firstChild?.type === taskList && parsed.firstChild.firstChild) return parsed.firstChild.firstChild;
  }
  return taskItem.create(item.attrs, paragraph.create(null, item.title ? schema.text(item.title) : null));
}

function isTask(line) {
  return line.item?.type === "taskItem";
}

function taskBlocks(editor, lines) {
  const { schema } = editor.state;
  const blocks = [];
  for (let index = 0; index < lines.length; ) {
    const line = lines[index];
    if (!isTask(line)) {
      blocks.push(schema.nodes.paragraph.create(null, inlineContent(schema, line)));
      index++;
      continue;
    }
    const tasks = [];
    while (index < lines.length && isTask(lines[index])) tasks.push(taskNode(editor, lines[index++]));
    blocks.push(schema.nodes.taskList.create(null, Fragment.fromArray(tasks)));
  }
  return blocks;
}

function pasteList(editor, entry, resolved, destination, before) {
  const schema = editor.state.schema;
  const item = resolved.depth > 1 ? resolved.node(resolved.depth - 1) : null;
  if (schema.nodes.taskList && schema.nodes.taskItem && entry.lines.some(isTask) && item?.type.name !== "taskItem") {
    return pasteTaskBlocks(editor, entry.lines, resolved, item, before);
  }
  if (destination?.kind !== "item") return;
  const insertAt = before ? destination.start : destination.end;
  const items = entry.lines.map((line) => listItem(editor, destination.node, line));
  editor.view.dispatch(editor.state.tr.insert(insertAt, Fragment.fromArray(items)));
  return insertAt + 2;
}

// Preserve the taskList wrapper when pasting beside a paragraph or bullet list.
function pasteTaskBlocks(editor, lines, resolved, item, before) {
  const blocks = taskBlocks(editor, lines);
  const depth = item?.type.name === "listItem" ? resolved.depth - 2 : resolved.depth;
  const at = before ? resolved.before(depth) : resolved.after(depth);
  editor.view.dispatch(editor.state.tr.insert(at, Fragment.fromArray(blocks)));
  return at + (isTask(lines[0]) ? 3 : 1);
}

function listItem(editor, item, line) {
  if (item.type.name === "taskItem" && isTask(line)) return taskNode(editor, line);
  const { schema } = editor.state;
  const attrs = line.item?.type === item.type.name ? line.item.attrs : null;
  return item.type.create(attrs, schema.nodes.paragraph.create(null, inlineContent(schema, line)));
}

function pasteParagraphs(editor, row, entry, before) {
  const { doc, schema } = editor.state;
  const paragraph = schema.nodes.paragraph;
  const pos = before ? row.start : row.end;
  const inline = (line) => inlineContent(schema, line);
  const hardBreak = schema.nodes.hardBreak;
  if (
    hardBreak &&
    (doc.resolve(row.start).nodeBefore?.type === hardBreak || doc.resolve(row.end).nodeAfter?.type === hardBreak)
  ) {
    let content = Fragment.empty;
    if (!before) content = content.append(Fragment.from(hardBreak.create()));
    entry.lines.forEach((line, index) => {
      if (index) content = content.append(Fragment.from(hardBreak.create()));
      content = content.append(inline(line));
    });
    if (before) content = content.append(Fragment.from(hardBreak.create()));
    editor.view.dispatch(editor.state.tr.insert(pos, content));
    return before ? pos : pos + 1;
  }

  const nodes = entry.lines.map((line) => paragraph.create(null, inline(line)));
  if (before) nodes.push(paragraph.create());
  else nodes.unshift(paragraph.create());
  const tr = editor.state.tr.replaceRange(pos, pos, new Slice(Fragment.fromArray(nodes), 1, 1));
  editor.view.dispatch(tr);
  return before ? pos : pos + 2;
}

// Preserve a complete task when using the system clipboard. ProseMirror's
// default text selection serializes only the paragraph inside the task item.
function isFullTextblock({ empty, $from, $to }) {
  return (
    !empty &&
    $from.sameParent($to) &&
    $from.parent.isTextblock &&
    $from.parentOffset === 0 &&
    $to.parentOffset === $from.parent.content.size &&
    $from.depth >= 2
  );
}

export function copyTaskSelection(view, event, serializer) {
  const { selection, schema } = view.state;
  const { $from } = selection;
  const clipboard = event.clipboardData;
  if (!clipboard || !isFullTextblock(selection)) return false;
  const item = $from.node($from.depth - 1);
  const taskList = schema.nodes.taskList;
  if (item.type.name !== "taskItem" || !taskList || $from.index($from.depth - 1) !== 0) return false;
  const list = taskList.create(null, item);
  const container = document.createElement("div");
  container.appendChild(DOMSerializer.fromSchema(schema).serializeNode(list));
  clipboard.setData("text/html", container.innerHTML);
  const markdown =
    serializer?.serialize(Fragment.from(list)) ??
    "- [" + (item.attrs.checked ? "x" : " ") + "] " + $from.parent.textContent;
  clipboard.setData("text/plain", markdown);
  event.preventDefault();
  return true;
}

// Clipboard slices normally open the task wrapper and merge its text into the
// destination paragraph. Paste a closed task list so it remains a task.
function taskMarkdownHtml(clipboard, selection, parser) {
  if (!parser || selection.$from.parent.type.name === "codeBlock") return "";
  const text = clipboard?.getData("text/plain")?.trim();
  if (!text || !text.split("\n").every((line) => /^\s*[-*+] \[([ xX])\](?:\s|$)/.test(line))) return "";
  return parser.parse(text);
}

export function pasteTaskClipboard(view, event, parser) {
  let html = event.clipboardData?.getData("text/html");
  const { schema, selection } = view.state;
  const taskList = schema.nodes.taskList;
  if (!taskList) return false;
  if (!html) html = taskMarkdownHtml(event.clipboardData, selection, parser);
  if (!/data-type=["']taskList["']/.test(html)) return false;
  const body = new window.DOMParser().parseFromString(html, "text/html").body;
  const parsed = ProseMirrorDOMParser.fromSchema(schema).parse(body);
  if (parsed.childCount !== 1 || parsed.firstChild?.type !== taskList) return false;
  const list = parsed.firstChild;
  const { $from, $to } = selection;
  let tr;
  if (selection.empty && $from.depth > 1 && $from.node($from.depth - 1).type.name === "taskItem") {
    tr = view.state.tr.insert($from.after($from.depth - 1), list.content);
  } else {
    tr = view.state.tr.replaceRange($from.pos, $to.pos, new Slice(Fragment.from(list), 0, 0));
  }
  if (!tr.docChanged) return false;
  event.preventDefault();
  view.dispatch(tr.scrollIntoView());
  return true;
}
