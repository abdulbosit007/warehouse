// The help assistant's chats, as kept on this device, newest first:
// [{ id, title, at, messages: [{ role: "user" | "model", text, tour? }] }]
const KEEP_CHATS = 30;
const KEEP_MESSAGES = 40;

export function readChats(text) {
  try {
    const saved = JSON.parse(text || "[]");
    if (!Array.isArray(saved)) return [];
    return saved[0]?.role ? putChat([], 1, saved) : saved; // before the list there was one chat: its messages
  } catch {
    return [];
  }
}

// The chat with these messages goes first; with no messages it is taken out
export function putChat(chats, id, messages, at = Date.now()) {
  const others = chats.filter((c) => c.id !== id);
  if (!messages.length) return others;
  const title = chats.find((c) => c.id === id)?.title ?? messages[0].text;
  return [{ id, title, at, messages: messages.slice(-KEEP_MESSAGES) }, ...others].slice(0, KEEP_CHATS);
}
