import type { Editor } from "@tiptap/core";
import { isSelectionCommand, normalKey, visualKey, type VimRegister, type VisualState } from "vimthread";
import { rawBuffer } from "vimthread/textarea";
import { copyTaskSelection, pasteTaskClipboard, richBuffer } from "vimthread/tiptap";

declare const input: HTMLTextAreaElement;
declare const editor: Editor;
const register: VimRegister = {};
const raw = rawBuffer(input, (value) => console.log(value));
const rich = richBuffer(editor);
const pending = normalKey(raw, "e", null, register);
let visual: VisualState | "insert" | null = visualKey(rich, "v", null, register);
if (visual !== "insert") visual = visualKey(rich, "e", visual, register);
isSelectionCommand(raw, "v");
normalKey(raw, "d", pending, register);
void visual;

declare const event: ClipboardEvent;
copyTaskSelection(editor.view, event);
pasteTaskClipboard(editor.view, event);
register.lines?.[0].structure?.markdown;
