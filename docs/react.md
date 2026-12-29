# Vimthread in React

Install `vimthread` in your existing React project and copy [VimTextarea.jsx](./VimTextarea.jsx) into your source directory. In a framework with server components, add `"use client";` at the top of the component file.

```jsx
import { useState } from "react";
import VimTextarea from "./VimTextarea.jsx";

export default function App() {
  const [draft, setDraft] = useState("First line\nSecond line");
  return <VimTextarea initialText={draft} onTextChange={setDraft} />;
}
```

Click in the editor. Press `i` to type, `Escape` to return to Normal mode, `yy` then `p` to duplicate a line, or `dd` then `p` to move it. Press `v` or `V` to select characters or lines.

## State and saving

The textarea uses `defaultValue`, so `initialText` sets the starting content only. To load a different document, give the component a new React `key` based on its document ID. This also resets its register and mode.

React refs keep pending commands, Visual selection and the register across renders. The mode uses state so the label updates. The handler creates a fresh buffer on each key because the selection and text may have changed.

`onTextChange` receives the current string through React's `onChange` for native edits and through the `rawBuffer` callback when the adapter uses its fallback. Pass your own save function or keep the latest draft in state.

## Tiptap in React

For an editor created with `useEditor` from `@tiptap/react`, use `richBuffer(editor)` from `vimthread/tiptap` in place of the textarea buffer. Attach the handler to `EditorContent` with `onKeyDownCapture` so Vim commands run before Tiptap's default keyboard handlers. Check that `editor` exists before editing. Use Tiptap's `onUpdate` to save changes. See the [integration guide](integration.md) for the clipboard helpers and register behavior.
