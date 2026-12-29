# Vimthread in plain HTML

Save [textarea.html](./textarea.html) as a local file and open it in a modern browser. The example loads the command engine and textarea adapter from jsDelivr using browser ES modules. It needs internet access for the imports.

To embed the example in an existing page, copy the module script from the example and change `#editor` to the selector for your textarea. Keep the script type set to `module`. The browser resolves these imports directly.

```html
<textarea id="editor" rows="8" cols="48"></textarea>
<script type="module">
  import { isSelectionCommand, normalKey, visualKey } from "https://cdn.jsdelivr.net/npm/vimthread@0.3.1/src/index.js";
  import { rawBuffer } from "https://cdn.jsdelivr.net/npm/vimthread@0.3.1/src/textarea.js";
  // Copy the keydown handler and its state from textarea.html here.
</script>
```

The example starts in Normal mode. Press `i` to type and `Escape` to return to Normal mode. Press `yy` then `p` to duplicate a line or `dd` then `p` to move it. Use `v` for character selection and `V` for line selection.

Keep a separate register and mode state per textarea. Recreate the buffer on each keypress so it reflects the current text and cursor. For a controlled editor, pass a callback to `rawBuffer` that saves the updated value and listen for native `input` events.

For offline use, copy the package's `src/index.js`, `src/textarea.js` and `src/lines.js` into the same directory on your site. Replace the two CDN URLs with relative paths and serve the page over HTTP. The textarea adapter imports `lines.js` relative to itself.
