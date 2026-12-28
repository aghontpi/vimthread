export function appendLines(lines, value, start) {
  for (const text of value.split("\n")) {
    lines.push({ start, text, end: start + text.length });
    start += text.length + 1;
  }
}
