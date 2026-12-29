import { DOMSerializer, Fragment, DOMParser as ProseMirrorDOMParser, Slice } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";

// Identify a repeated, schema-defined item by its position in its container.
// This also works for extensions that use their own item and list names.

import { appendLines } from "./lines.js";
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
    from: selection.from,
    to: selection.to,
    select: (from, to) => editor.commands.setTextSelection({ from, to }),
    move: (pos) => editor.commands.setTextSelection(pos),
    remove: (from, to) => editor.commands.deleteRange({ from, to }),
    removeStructures: (rows) => {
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
      const first = units[0];
      const last = units.at(-1);
      const previous = first.kind === "item" && first.index > 0;
      const next = last.kind === "item" && last.index + 1 < last.container.childCount;
      const target = next
        ? last.end + 2
        : previous
          ? first.start - first.container.child(first.index - 1).nodeSize + 2
          : ranges[0].start;
      const forward = Boolean(next || !previous);
      const tr = editor.state.tr;
      for (const range of ranges.reverse()) tr.deleteRange(range.start, range.end);
      const mapped = Math.min(tr.mapping.map(target, forward ? 1 : -1), tr.doc.content.size);
      tr.setSelection(TextSelection.near(tr.doc.resolve(mapped), forward ? 1 : -1));
      editor.view.dispatch(tr);
      return true;
    },
    open: () => editor.commands.splitBlock(),
    undo: () => editor.commands.undo(),
    read: (from, to) => {
      return {
        structure: describeStructure(structureAt(doc, { start: from, end: to }), editor.storage.markdown?.serializer),
        text: doc.textBetween(from, to, "\n", (node) =>
          node.type.name === "hardBreak"
            ? "\n"
            : node.type.name === "mention"
              ? "@" + (node.attrs.label || node.attrs.id)
              : "\uFFFC",
        ),
        slice: doc.slice(from, to).toJSON(),
      };
    },
    pasteText: (pos, entry) => {
      const schema = doc.type.schema;
      const parts = entry.text.split("\n");
      const slice = entry.slice
        ? Slice.fromJSON(schema, entry.slice)
        : parts.length > 1
          ? new Slice(
              Fragment.fromArray(
                parts.map((part) => schema.nodes.paragraph.create(null, part ? schema.text(part) : null)),
              ),
              1,
              1,
            )
          : new Slice(Fragment.from(schema.text(entry.text)), 0, 0);
      const tr = editor.state.tr.replaceRange(pos, pos, slice);
      const end = tr.mapping.map(pos, 1);
      editor.view.dispatch(tr);
      return end;
    },
    pasteLines: (row, entry, before) => {
      const schema = doc.type.schema;
      const paragraph = schema.nodes.paragraph;
      const pos = before ? row.start : row.end;
      const resolved = doc.resolve(pos);
      const destination = structureAt(doc, row);
      const units = entry.lines.map(
        (line) =>
          line.structure ?? (line.raw ? parseRawStructure(schema, editor.storage.markdown?.parser, line.text) : null),
      );
      let structuredNodes;
      if (units.length && units.every(Boolean)) {
        try {
          structuredNodes = units.map((unit) => schema.nodeFromJSON(unit.node));
        } catch {
          // The register can come from an editor with a different schema.
        }
      }
      if (structuredNodes && units.every((unit) => unit.kind === units[0].kind)) {
        if (units[0].kind === "item" && units.every((unit) => unit.container.type === units[0].container.type)) {
          if (destination?.kind === "item" && destination.container.type.name === units[0].container.type) {
            const at = before ? destination.start : destination.end;
            editor.view.dispatch(editor.state.tr.insert(at, Fragment.fromArray(structuredNodes)));
            return at + 2;
          }
          const wrapper = schema.nodes[units[0].container.type];
          if (wrapper && wrapper.validContent(Fragment.fromArray(structuredNodes))) {
            const at = before ? resolved.before(1) : resolved.after(1);
            editor.view.dispatch(editor.state.tr.insert(at, wrapper.create(units[0].container.attrs, structuredNodes)));
            return at + 3;
          }
        }
        if (units[0].kind === "block" && resolved.depth >= 1) {
          const at = before ? resolved.before(1) : resolved.after(1);
          editor.view.dispatch(editor.state.tr.insert(at, Fragment.fromArray(structuredNodes)));
          return at + units[0].offset;
        }
      }
      const inline = (line) =>
        line.slice
          ? Slice.fromJSON(schema, line.slice).content
          : line.text
            ? Fragment.from(schema.text(line.text))
            : Fragment.empty;

      if (resolved.parent.type.name === "codeBlock") {
        const tr = editor.state.tr.insertText(before ? entry.text + "\n" : "\n" + entry.text, pos);
        editor.view.dispatch(tr);
        return before ? pos : pos + 1;
      }

      const item = resolved.depth > 1 ? resolved.node(resolved.depth - 1) : null;
      const taskList = schema.nodes.taskList;
      const taskItem = schema.nodes.taskItem;
      const isTask = (line) => line.item?.type === "taskItem";
      const makeTask = (line) => {
        if (line.item?.node) return schema.nodeFromJSON(line.item.node);
        if (line.item?.raw) {
          const parser = editor.storage.markdown?.parser;
          if (parser) {
            const html = parser.parse(line.item.markdown.trim());
            const body = new window.DOMParser().parseFromString(html, "text/html").body;
            const parsed = ProseMirrorDOMParser.fromSchema(schema).parse(body);
            const task = parsed.firstChild?.type === taskList ? parsed.firstChild.firstChild : null;
            if (task) return task;
          }
          return taskItem.create(
            line.item.attrs,
            paragraph.create(null, line.item.title ? schema.text(line.item.title) : null),
          );
        }
        return taskItem.create(line.item?.attrs, paragraph.create(null, inline(line)));
      };

      // A task pasted into a paragraph or a bullet list must retain its
      // taskList wrapper. Insert alongside the containing block or list.
      if (taskList && taskItem && entry.lines.some(isTask) && item?.type.name !== "taskItem") {
        const blocks = [];
        for (let index = 0; index < entry.lines.length; ) {
          const line = entry.lines[index];
          if (!isTask(line)) {
            blocks.push(paragraph.create(null, inline(line)));
            index++;
          } else {
            const tasks = [];
            while (index < entry.lines.length && isTask(entry.lines[index])) tasks.push(makeTask(entry.lines[index++]));
            blocks.push(taskList.create(null, Fragment.fromArray(tasks)));
          }
        }
        const depth = item?.type.name === "listItem" ? resolved.depth - 2 : resolved.depth;
        const insertAt = before ? resolved.before(depth) : resolved.after(depth);
        editor.view.dispatch(editor.state.tr.insert(insertAt, Fragment.fromArray(blocks)));
        return insertAt + (isTask(entry.lines[0]) ? 3 : 1);
      }
      if (destination?.kind === "item") {
        const item = destination.node;
        const insertAt = before ? destination.start : destination.end;
        const items = entry.lines.map((line) =>
          item.type.name === "taskItem" && isTask(line)
            ? makeTask(line)
            : item.type.create(
                line.item?.type === item.type.name ? line.item.attrs : null,
                paragraph.create(null, inline(line)),
              ),
        );
        editor.view.dispatch(editor.state.tr.insert(insertAt, Fragment.fromArray(items)));
        return insertAt + 2;
      }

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
    },
  };
}

// Preserve a complete task when using the system clipboard. ProseMirror's
// default text selection serializes only the paragraph inside the task item.
export function copyTaskSelection(view, event, serializer) {
  const { selection, schema } = view.state;
  const { $from, $to } = selection;
  const clipboard = event.clipboardData;
  if (
    !clipboard ||
    selection.empty ||
    !$from.sameParent($to) ||
    !$from.parent.isTextblock ||
    $from.parentOffset !== 0 ||
    $to.parentOffset !== $from.parent.content.size ||
    $from.depth < 2
  )
    return false;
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
export function pasteTaskClipboard(view, event, parser) {
  let html = event.clipboardData?.getData("text/html");
  const { schema, selection } = view.state;
  const taskList = schema.nodes.taskList;
  if (!taskList) return false;
  if (!html) {
    const text = event.clipboardData?.getData("text/plain");
    const taskLines = text?.trim().split("\n");
    if (
      !parser ||
      selection.$from.parent.type.name === "codeBlock" ||
      !taskLines?.length ||
      !taskLines.every((line) => /^\s*[-*+] \[([ xX])\](?:\s|$)/.test(line))
    )
      return false;
    html = parser.parse(text.trim());
  }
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
