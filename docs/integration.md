# OpenTasks integration

Vimthread originated in OpenTasks's Vim editor. Its API matches the original command functions and buffer factories so the application can keep its existing mode state, keyboard capture, settings, and escape sequences.

## Install and replace the local module

Install the published package with `pnpm add --save-exact vimthread@0.3.1` in the OpenTasks frontend and commit the updated lockfile.

Replace the implementation of the application's `TiptapEditor/vim.js` with these re-exports, retaining the local import path while migrating.

```js
export { isSelectionCommand, normalKey, visualKey, vimRegister } from "vimthread";
export { rawBuffer } from "vimthread/textarea";
export { richBuffer, copyTaskSelection, pasteTaskClipboard } from "vimthread/tiptap";
```

The existing editor component can continue calling `normalKey`, `visualKey`, `isSelectionCommand`, `rawBuffer`, and `richBuffer`. Keep the application's current keyboard capture, mode indicator, mobile preferences, and Insert-mode escape sequences. Install matching Tiptap peer versions and run the application's frontend tests and production build.

## Keys added after 0.3.1

The new commands need some help from the host's keyboard handler:

- Pass `Ctrl-r` to `normalKey` as the key `"Ctrl-r"` and call `preventDefault()`, which stops the browser from reloading the page.
- Pass the pending result as the third argument of `isSelectionCommand`, so that the `v` in `fv` or `rv` is not read as Visual mode.
- Call `endInsert(buffer, register)` when Insert mode ends, so that `.` can type the same text again.
- `visualKey` now returns `"insert"` after `c`. Enter Insert mode and clear the stored Visual state when it does. A state still keeps Visual mode and `null` still returns to Normal mode.

`normalKey` returns the unfinished command, such as `"d2"`, `"cf"` or `"di"`, until it has every key. Store whatever it returns and pass it back.

With a native or mouse selection, `isSelectionCommand` now also claims `c`, `p`, `r`, `J`, `~`, `>` and `<`, so those keys act on the selection.

## Custom adapters

`rawBuffer` and `richBuffer` provide these optional methods. A custom adapter works without them, with the difference noted.

- `snapshot()` returns a fresh buffer. Without it, `p` in Visual mode does nothing when the register holds whole lines.
- `transform(from, to, map)` rewrites text and keeps its formatting. Without it, `~` and Visual `r` use `replace`.
- `shift(rows, levels)` indents or outdents rows and returns `false` to leave them to the engine, which adds or removes two spaces per level. `richBuffer` uses it to nest and lift list items.

## Registers and positions

The default unnamed register is shared by all consumers of the same module instance. Pass an explicit register object as the fourth argument to `normalKey` or `visualKey` to isolate sessions. A register can hold a serialized ProseMirror slice, which allows formatting to survive a rich-text yank and paste. The adapters use the editor’s Markdown parser and serializer when available for structured transfers. Registers are in memory and do not read or write the system clipboard.

Adapters return snapshots. Recreate the buffer after editing or moving the caret. Tiptap positions follow ProseMirror's document coordinates. Textarea positions are UTF-16 offsets, and motions avoid splitting surrogate pairs.

The adapter uses native textarea editing commands when available and falls back to `setRangeText` plus the update callback. Browser undo behavior varies. Applications should test their supported browsers and keep their existing save and undo policies.

## Source synchronization

OpenTasks PR #87 (merge commit `32c74f2adecfe6c26a368344721c61998316c1f2`) adds complete task deletion, schema-aware paste and optional clipboard handlers.

The original command engine and adapters match the Vim implementation merged into OpenTasks main in PR #86, merge commit `723f719ecce33a5adab098399657c7d19e5aea82`. The source includes the structured line-paste fix from `0f21016be1a440afd90d452b3ce91adde9c01f2c`.

The package separates the original module into `index.js`, `lines.js`, `textarea.js`, and `tiptap.js`, with later commands in the other files under `src/`. The register, word-end, and structured-paste regression tests cover the extracted behavior. OpenTasks retains the React keyboard integration and its component tests.

When syncing future changes, compare the merged Vim module and its tests with these files, port the relevant changes, and run both the package checks and the app's frontend tests. Existing release tags remain immutable.
