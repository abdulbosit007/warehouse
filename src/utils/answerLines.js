// The assistant answers in plain text: **bold**, "1. " steps and "- " lists. One entry per
// line for the chat to draw: { kind: "step" | "item" | "text" | "gap", text, n?, value? }.
// value = the number at the end of a list line ("Mixer (3218): 12 pcs"), shown on the right.
const VALUE = /^(.*\S):\s+(\$?\d[^:]{0,15}|[^:]{0,3}\d[^:]{0,12})$/;

export default function answerLines(text) {
  return text.split("\n").map((line) => {
    const s = line.trim();
    if (!s) return { kind: "gap", text: "" };
    const [, n, step] = s.match(/^(\d{1,2})[.)]\s+(.+)$/) || [];
    const item = step || s.match(/^[-–•]\s+(.+)$/)?.[1];
    if (!item) return { kind: "text", text: s };
    // the bold marks around a number are not needed on the right side
    const [, name, value] = item.replace(/\*\*([^*]*\d[^*]*)\*\*$/, "$1").match(VALUE) || [];
    return { kind: n ? "step" : "item", ...(n && { n }), text: value ? name : item, ...(value && { value }) };
  });
}
