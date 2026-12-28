import type { Editor } from "@tiptap/core";
import { isSelectionCommand, normalKey, visualKey, type VimRegister, type VisualState } from "modalstitch";
import { rawBuffer } from "modalstitch/textarea";
import { richBuffer } from "modalstitch/tiptap";

declare const input: HTMLTextAreaElement;
declare const editor: Editor;
const register: VimRegister = {};
const raw = rawBuffer(input, (value) => console.log(value));
const rich = richBuffer(editor);
const pending = normalKey(raw, "e", null, register);
let visual: VisualState | null = visualKey(rich, "v", null, register);
visual = visualKey(rich, "e", visual, register);
isSelectionCommand(raw, "v");
normalKey(raw, "d", pending, register);
void visual;
