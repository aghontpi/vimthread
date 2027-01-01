import { useRef, useState } from "react";
import { endInsert, isSelectionCommand, normalKey, visualKey } from "vimthread";
import { rawBuffer } from "vimthread/textarea";

export default function VimTextarea({ initialText = "", onTextChange }) {
  const register = useRef({});
  const pending = useRef(null);
  const visual = useRef(null);
  const [mode, setMode] = useState("Normal");

  function handleKeyDown(event) {
    const { currentTarget } = event;
    // Ctrl-r is redo; leave every other shortcut to the browser.
    const redo = mode !== "Insert" && event.ctrlKey && event.key === "r";
    if (event.nativeEvent.isComposing || (event.ctrlKey && !redo) || event.metaKey || event.altKey) return;
    const key = redo ? "Ctrl-r" : event.key;

    if (mode === "Insert") {
      if (key === "Escape") {
        event.preventDefault();
        endInsert(rawBuffer(currentTarget, onTextChange ?? (() => {})), register.current);
        setMode("Normal");
      }
      return;
    }

    if (!redo && key.length !== 1 && !["Escape", "Delete", "Backspace"].includes(key)) return;
    event.preventDefault();
    const buffer = rawBuffer(currentTarget, onTextChange ?? (() => {}));

    if (visual.current || isSelectionCommand(buffer, key, pending.current)) {
      const next = visualKey(buffer, key, visual.current, register.current);
      const inserting = next === "insert";
      visual.current = inserting ? null : next;
      pending.current = null;
      if (inserting) setMode("Insert");
      else setMode(next ? "Visual" : "Normal");
      return;
    }

    if (key === "Escape") {
      pending.current = null;
      return;
    }

    const result = normalKey(buffer, key, pending.current, register.current);
    pending.current = result === "normal" || result === "insert" ? null : result;
    if (result === "insert") setMode("Insert");
  }

  return (
    <div>
      <label>
        Editor
        <textarea
          rows={8}
          defaultValue={initialText}
          onKeyDown={handleKeyDown}
          onChange={(event) => onTextChange?.(event.currentTarget.value)}
        />
      </label>
      <output>{mode}</output>
    </div>
  );
}
