import { useRef, useState } from "react";
import { isSelectionCommand, normalKey, visualKey } from "vimthread";
import { rawBuffer } from "vimthread/textarea";

export default function VimTextarea({ initialText = "", onTextChange }) {
  const register = useRef({});
  const pending = useRef(null);
  const visual = useRef(null);
  const [mode, setMode] = useState("Normal");

  function handleKeyDown(event) {
    const { key, currentTarget } = event;
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;

    if (mode === "Insert") {
      if (key === "Escape") {
        event.preventDefault();
        setMode("Normal");
      }
      return;
    }

    if (key.length !== 1 && !["Escape", "Delete", "Backspace"].includes(key)) return;
    event.preventDefault();
    const buffer = rawBuffer(currentTarget, onTextChange ?? (() => {}));

    if (visual.current || isSelectionCommand(buffer, key)) {
      visual.current = visualKey(buffer, key, visual.current, register.current);
      pending.current = null;
      setMode(visual.current ? "Visual" : "Normal");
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
