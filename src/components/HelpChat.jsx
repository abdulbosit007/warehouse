import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowUp, ChevronRight, History, Loader2, Mic, Play, Sparkles, Square, SquarePen, Trash2, X } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import useBackGuard from "../hooks/useBackGuard";
import GuidedTour from "./GuidedTour";
import answerLines from "../utils/answerLines";
import { putChat, readChats } from "../utils/helpChats";
import useVoiceRecorder, { MAX_SECONDS } from "../hooks/useVoiceRecorder";

const CORNER = { right: 24, bottom: 24 }; // where the button is until it is moved
const PLACES_KEY = "help_chat_places";
const MAX_QUESTION = 1000; // the Edge Function refuses a longer one

// { button, window }: distances from the bottom right corner. The window opens at the button until it is moved.
function readPlaces() {
  try {
    const { button, window } = JSON.parse(localStorage.getItem(PLACES_KEY));
    const ok = (p) => Number.isFinite(p?.right) && Number.isFinite(p?.bottom);
    return { button: ok(button) ? button : CORNER, window: ok(window) ? window : null };
  } catch {
    return { button: CORNER, window: null };
  }
}

const Rich = ({ text }) =>
  text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold">{part}</strong> : part));

const Answer = ({ text }) =>
  answerLines(text).map((l, i) =>
    l.kind === "gap" ? (
      <div key={i} className="h-2" />
    ) : l.kind === "text" ? (
      <p key={i}><Rich text={l.text} /></p>
    ) : (
      <div key={i} className={`flex items-start gap-2.5 py-1 ${l.value ? "border-b border-neutral-100 last:border-0" : ""}`}>
        {l.n ? (
          <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-indigo-50 px-1 text-[11px] font-semibold text-indigo-700">{l.n}</span>
        ) : (
          <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-400" />
        )}
        <span className="min-w-0 flex-1"><Rich text={l.text} /></span>
        {l.value && <span className="whitespace-nowrap font-semibold tabular-nums">{l.value}</span>}
      </div>
    )
  );

const Avatar = ({ big }) => (
  <span className={`flex shrink-0 items-center justify-center bg-gradient-to-br from-indigo-600 to-violet-600 text-white ${big ? "h-14 w-14 rounded-2xl shadow-lg shadow-indigo-600/25" : "h-8 w-8 rounded-xl"}`}>
    <Sparkles className={big ? "h-7 w-7" : "h-4 w-4"} />
  </span>
);

const Dots = ({ label }) => (
  <div className="flex items-center gap-2.5 text-sm text-neutral-500">
    <Avatar />
    <span className="flex gap-1" aria-hidden="true">
      {[0, 150, 300].map((ms) => (
        <span key={ms} className="h-2 w-2 rounded-full bg-indigo-400 motion-safe:animate-bounce" style={{ animationDelay: `${ms}ms` }} />
      ))}
    </span>
    {label}
  </div>
);

/**
 * Moving the nearest [data-movable] with the mouse or a finger, on everything larger than a phone.
 * Its place is the distance from the bottom right corner, so it stays there in any window.
 */
function useDrag(onMove) {
  const drag = useRef(null); // { x, y, right, bottom, maxRight, maxBottom, moved }
  return {
    wasMoved: () => drag.current?.moved,
    handlers: {
      onPointerDown(e) {
        drag.current = null;
        if (e.button !== 0 || window.innerWidth < 768) return;
        if (e.target.closest("button") !== e.currentTarget.closest("button")) return; // a button inside the moved part
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = e.currentTarget.closest("[data-movable]").getBoundingClientRect(); // where it is seen: a smaller window pushes it in
        const { clientWidth, clientHeight } = document.documentElement;
        drag.current = {
          x: e.clientX,
          y: e.clientY,
          right: clientWidth - r.right,
          bottom: clientHeight - r.bottom,
          maxRight: clientWidth - r.width - 8,
          maxBottom: clientHeight - r.height - 8,
        };
      },
      onPointerMove(e) {
        const d = drag.current;
        if (!d || !e.buttons) return;
        const dx = e.clientX - d.x;
        const dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(dx, dy) < 6) return; // a press with a shaky hand
        d.moved = true;
        const keepIn = (v, max) => Math.round(Math.max(8, Math.min(v, max)));
        onMove({ right: keepIn(d.right - dx, d.maxRight), bottom: keepIn(d.bottom - dy, d.maxBottom) });
      },
    },
  };
}

function FloatingButton({ corner, onMove, onClick, label }) {
  const { wasMoved, handlers } = useDrag(onMove);
  return (
    <button
      data-movable
      {...handlers}
      onClick={(e) => {
        if (e.detail === 0 || !wasMoved()) onClick(); // detail 0: pressed with the keyboard
      }}
      title={label}
      aria-label={label}
      style={{ right: `min(${corner.right}px, calc(100% - 64px))`, bottom: `min(${corner.bottom}px, calc(100% - 64px))` }}
      className="fixed z-40 hidden h-14 w-14 touch-none items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xl shadow-indigo-600/30 transition-[transform,box-shadow] hover:scale-105 hover:shadow-2xl hover:shadow-indigo-600/40 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-300 active:cursor-grabbing md:flex"
    >
      <Sparkles className="h-6 w-6" />
    </button>
  );
}

const iconButton = "rounded-xl p-2 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-40";

const when = (at) => {
  const d = new Date(at);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })
    : d.toLocaleDateString();
};

/** The list of chats: open one, start a new one, delete one (asked once more in its row) */
function ChatList({ chats, currentId, onOpen, onNew, onDelete, t }) {
  const [deleting, setDeleting] = useState(null);
  return (
    <div className="flex-1 space-y-2 overflow-y-auto overscroll-contain p-3">
      <button
        onClick={onNew}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
      >
        <SquarePen className="h-4 w-4" />
        {t("helpChat.newChat")}
      </button>
      {chats.map((c) => (
        <div
          key={c.id}
          className={`flex items-center gap-1 rounded-2xl border bg-white pr-2 transition-colors hover:border-indigo-300 ${
            c.id === currentId ? "border-indigo-400" : "border-neutral-200"
          }`}
        >
          <button onClick={() => onOpen(c.id)} aria-current={c.id === currentId || undefined} className="min-w-0 flex-1 rounded-2xl px-4 py-3 text-left">
            <span className="block truncate text-sm font-medium">{c.title}</span>
            <span className="text-xs text-neutral-500">{when(c.at)}</span>
          </button>
          {deleting === c.id ? (
            <>
              <button onClick={() => setDeleting(null)} className="rounded-xl px-2.5 py-2 text-xs font-medium text-neutral-600 hover:bg-neutral-100">
                {t("common.cancel")}
              </button>
              <button onClick={() => onDelete(c.id)} autoFocus className="rounded-xl bg-red-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-red-700">
                {t("common.delete")}
              </button>
            </>
          ) : (
            <button onClick={() => setDeleting(c.id)} title={t("helpChat.deleteChat")} aria-label={`${t("helpChat.deleteChat")}: ${c.title}`} className={iconButton}>
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      ))}
      <p className="px-4 py-2 text-center text-xs text-neutral-500">{t(chats.length ? "helpChat.chatsHere" : "helpChat.noChats")}</p>
    </div>
  );
}

const toBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const NONE = [];

// Signing out on one device ends this account's sign-in on all of them. The pages still
// work until the old key runs out, but the Edge Function refuses it at once.
const signedOut = (error) => error?.context?.status === 401;

/**
 * "How do I…" help: a button (in the top bar on phones, floating and movable on larger
 * screens) and the chat it opens. The answers come
 * from the Edge Function ai-assistant; the chats themselves are kept only on this device.
 * An answer can offer a guided tour ("Show me").
 * A question can be spoken: its text comes into the box, to be checked and sent.
 */
export default function HelpChat({ userId }) {
  const { t, i18n } = useTranslation();
  const tc = (key) => t(`helpChat.${key}`);
  const storageKey = `help_chat:${userId}`;
  const [open, setOpen] = useState(false);
  const [chats, setChats] = useState(() => readChats(localStorage.getItem(storageKey)));
  const [chatId, setChatId] = useState(chats[0]?.id); // one not in the list is a new chat: it is listed with its first question
  const [listOpen, setListOpen] = useState(false);
  const messages = chats.find((c) => c.id === chatId)?.messages ?? NONE;
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [hearing, setHearing] = useState(false); // a recording is being turned into text
  const [error, setError] = useState("");
  const [tour, setTour] = useState(null); // the guided tour on the screen
  const endTour = useCallback(() => setTour(null), []);
  const endRef = useRef(null);
  const boxRef = useRef(null);
  const [places, setPlaces] = useState(readPlaces);
  const corner = places.window ?? places.button;
  const { handlers: dragWindow } = useDrag((window) => setPlaces((p) => ({ ...p, window })));
  const voice = useVoiceRecorder(writeDown);
  const { recording, cancel } = voice;
  const busy = waiting || hearing || recording;

  useBackGuard(open, () => {
    if (listOpen) {
      setListOpen(false);
      return false;
    }
    setOpen(false);
    return true;
  });

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(chats));
    } catch (e) {
      console.error("Failed to keep the help chat", e);
    }
  }, [storageKey, chats]);

  useEffect(() => {
    // the app open in another tab has its own copy: without this the last one to write would erase the other's chats
    const onStorage = (e) => e.key === storageKey && setChats(readChats(e.newValue));
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(PLACES_KEY, JSON.stringify(places));
    } catch (e) {
      console.error("Failed to keep the help chat's place", e);
    }
  }, [places]);

  useEffect(() => {
    const box = boxRef.current; // grows with the text, also with a spoken one
    if (!box || recording) return;
    box.style.height = "auto";
    box.style.height = `${Math.min(box.scrollHeight, 128)}px`;
  }, [open, listOpen, draft, recording]);

  useEffect(() => {
    if (open) endRef.current?.scrollIntoView({ block: "end" });
  }, [open, listOpen, messages, waiting, hearing, error]);

  useEffect(() => {
    if (!open) cancel(); // closing the chat lets go of the microphone
  }, [open, cancel]);

  async function speak() {
    setError("");
    try {
      await voice.start();
    } catch (e) {
      console.error("[HelpChat] microphone", e);
      setError(tc("micBlocked"));
    }
  }

  async function writeDown(blob, mime, heard) {
    if (!heard) return setError(tc("noSpeech"));
    setHearing(true);
    let data;
    let failure = "voiceFailed";
    let code = ""; // shown with the message, so a screenshot says where it failed
    try {
      const audio = await toBase64(blob);
      const res = await supabase.functions.invoke("ai-assistant", { body: { audio, mime, lang: i18n.language } });
      if (res.error) {
        console.error("[HelpChat] speech", res.error);
        if (signedOut(res.error)) failure = "signInAgain";
        else code = ` (${res.error.context?.status || "network"}, ${mime}, ${Math.ceil(blob.size / 1024)} KB)`;
      }
      data = res.data;
    } catch (e) {
      console.error("[HelpChat] speech", e);
    }
    setHearing(false);
    if (data?.text) setDraft((prev) => [prev.trim(), data.text].filter(Boolean).join(" ").slice(0, MAX_QUESTION));
    else setError(tc(data?.text === "" ? "noSpeech" : data?.error === "limit" ? "voiceLimit" : failure) + code);
  }

  async function ask(text) {
    const question = text.trim();
    if (!question || busy) return;
    const history = messages.slice(-6);
    const id = chatId ?? Date.now();
    const asked = [...messages, { role: "user", text: question }];
    setChatId(id);
    setChats((prev) => putChat(prev, id, asked));
    setDraft("");
    setError("");
    setWaiting(true);
    const { data, error: callErr } = await supabase.functions.invoke("ai-assistant", {
      body: { question, lang: i18n.language, history },
    });
    setWaiting(false);
    if (data?.answer) {
      setChats((prev) => putChat(prev, id, [...asked, { role: "model", text: data.answer, tour: data.tour }]));
      return;
    }
    if (callErr) console.error("[HelpChat]", callErr);
    // no answer: the question goes back to the box, ready to send again
    setChats((prev) => putChat(prev, id, messages));
    setDraft(question);
    setError(tc(data?.error === "limit" ? "limit" : signedOut(callErr) ? "signInAgain" : "failed"));
  }

  function goTo(id) {
    setChatId(id);
    setError("");
    setListOpen(false);
  }

  async function showMe(id) {
    setError("");
    try {
      const { TOURS } = await import("../data/tours");
      const found = TOURS.find((x) => x.id === id);
      if (!found) throw new Error(`no tour ${id}`);
      setOpen(false);
      setTour(found);
    } catch (e) {
      console.error("[HelpChat] tour", e); // e.g. a new version is out and this page is the old one
      setError(tc("failed"));
    }
  }

  const openChat = () => {
    setTour(null);
    setOpen(true);
  };

  return (
    <>
      <button
        onClick={openChat}
        title={tc("title")}
        aria-label={tc("title")}
        className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/25 active:scale-95 md:hidden"
      >
        <Sparkles className="h-[18px] w-[18px]" />
      </button>
      {tour && <GuidedTour key={tour.id} tour={tour} onClose={endTour} />}
      {createPortal(
        <>
          {!open && !tour && <FloatingButton corner={places.button} onMove={(button) => setPlaces({ button, window: null })} onClick={openChat} label={tc("title")} />}

          {open && (
            <div
              role="dialog"
              data-movable
              aria-label={tc("title")}
              style={{ "--right": `${corner.right}px`, "--bottom": `${corner.bottom}px` }}
              className="fixed z-50 flex flex-col overflow-hidden bg-neutral-50 text-neutral-900 motion-safe:animate-[chat-in_.18s_ease-out] max-md:inset-0 md:bottom-[clamp(8px,var(--bottom),calc(100%-min(660px,100vh-32px)-8px))] md:right-[clamp(8px,var(--right),calc(100%-428px))] md:h-[min(660px,calc(100vh-32px))] md:w-[420px] md:rounded-3xl md:shadow-2xl md:ring-1 md:ring-black/10"
            >
              <div
                {...dragWindow}
                className="flex select-none items-center gap-3 border-b border-neutral-200/70 bg-white px-4 py-3 pt-[calc(env(safe-area-inset-top)+12px)] md:cursor-grab md:touch-none md:active:cursor-grabbing"
              >
                {listOpen ? (
                  <button onClick={() => setListOpen(false)} title={tc("back")} aria-label={tc("back")} className={`-ml-1 ${iconButton}`}>
                    <ArrowLeft className="h-5 w-5" />
                  </button>
                ) : (
                  <Avatar />
                )}
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-semibold leading-tight">{tc(listOpen ? "chats" : "title")}</h2>
                  {!listOpen && <p className="text-xs text-neutral-500">{tc("subtitle")}</p>}
                </div>
                <div className="flex items-center">
                  {!listOpen && (
                    <>
                      <button onClick={() => goTo(undefined)} disabled={busy || !messages.length} title={tc("newChat")} aria-label={tc("newChat")} className={iconButton}>
                        <SquarePen className="h-[18px] w-[18px]" />
                      </button>
                      <button onClick={() => setListOpen(true)} disabled={busy} title={tc("chats")} aria-label={tc("chats")} className={iconButton}>
                        <History className="h-[18px] w-[18px]" />
                      </button>
                    </>
                  )}
                  <button onClick={() => setOpen(false)} title={t("common.close")} aria-label={t("common.close")} className={iconButton}>
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {listOpen && (
                <ChatList
                  chats={chats}
                  currentId={chatId}
                  onOpen={goTo}
                  onNew={() => goTo(undefined)}
                  onDelete={(id) => {
                    setChats((prev) => putChat(prev, id, []));
                    if (id === chatId) setChatId(undefined);
                  }}
                  t={t}
                />
              )}

              <div className={`flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-5 ${listOpen ? "hidden" : ""}`} aria-live="polite">
                {messages.length === 0 && !waiting && (
                  <div className="flex min-h-full flex-col justify-center">
                    <div className="flex flex-col items-center gap-4 px-4 pb-6 text-center">
                      <Avatar big />
                      <p className="text-[15px] leading-relaxed text-neutral-600">{tc("intro")}</p>
                    </div>
                    <div className="space-y-2">
                      {["example1", "example2", "example3"].map((key) => (
                        <button
                          key={key}
                          onClick={() => ask(tc(key))}
                          disabled={busy}
                          className="group flex w-full items-center gap-3 rounded-2xl border border-neutral-200 bg-white px-4 py-3 text-left text-sm font-medium text-neutral-800 shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 disabled:opacity-50"
                        >
                          <span className="flex-1">{tc(key)}</span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-neutral-400 group-hover:text-indigo-600" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {messages.map((m, i) =>
                  m.role === "user" ? (
                    <div
                      key={i}
                      className="ml-auto w-fit max-w-[85%] whitespace-pre-line break-words rounded-2xl rounded-br-md bg-gradient-to-br from-indigo-600 to-violet-600 px-4 py-2.5 text-sm leading-relaxed text-white"
                    >
                      {m.text}
                    </div>
                  ) : (
                    <div key={i} className="flex items-start gap-2.5">
                      <Avatar />
                      <div className="min-w-0 max-w-[calc(100%-42px)] break-words rounded-2xl rounded-tl-md border border-neutral-200/70 bg-white px-4 py-3 text-sm leading-relaxed shadow-sm">
                        <Answer text={m.text} />
                        {m.tour && (
                          <button
                            onClick={() => showMe(m.tour)}
                            disabled={busy}
                            className="mt-3 flex items-center gap-2 rounded-xl bg-indigo-50 px-3.5 py-2 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-40"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            {tc("showMe")}
                          </button>
                        )}
                      </div>
                    </div>
                  )
                )}
                {waiting && <Dots label={tc("thinking")} />}
                {hearing && <Dots label={tc("hearing")} />}
                {error && <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
                <div ref={endRef} className="!mt-0 scroll-mb-5" />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(draft);
                }}
                className={`bg-neutral-50 px-3 pb-[calc(env(safe-area-inset-bottom)+12px)] pt-1 ${listOpen ? "hidden" : ""}`}
              >
                <div
                  className={`flex items-end gap-1.5 rounded-3xl border bg-white p-1.5 shadow-sm transition-shadow ${
                    recording ? "border-red-200 ring-4 ring-red-50" : "border-neutral-200 focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-100"
                  }`}
                >
                  {recording && (
                    <p role="status" className="flex min-h-10 flex-1 items-center gap-2.5 px-3 text-sm text-red-700">
                      <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-600" />
                      {tc("listening")}
                      <span className="ml-auto whitespace-nowrap tabular-nums" aria-hidden="true">
                        {clock(voice.seconds)} / {clock(MAX_SECONDS)}
                      </span>
                    </p>
                  )}
                  <textarea
                    ref={boxRef}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        ask(draft);
                      }
                    }}
                    rows={1}
                    maxLength={MAX_QUESTION}
                    autoFocus={window.innerWidth >= 768} // on a phone the keyboard would cover the examples
                    placeholder={tc("placeholder")}
                    aria-label={tc("placeholder")}
                    className={`min-h-10 min-w-0 flex-1 resize-none bg-transparent px-3 py-2 text-base leading-6 placeholder:text-neutral-500 focus:outline-none md:text-sm md:leading-6 ${recording ? "hidden" : ""}`}
                  />
                  {voice.supported && (
                    <button
                      type="button"
                      onClick={recording ? voice.stop : speak}
                      disabled={waiting || hearing}
                      title={tc(recording ? "stop" : "speak")}
                      aria-label={tc(recording ? "stop" : "speak")}
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-40 ${
                        recording ? "bg-red-600 text-white hover:bg-red-700" : "text-neutral-600 hover:bg-neutral-100 hover:text-indigo-700"
                      }`}
                    >
                      {hearing ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : recording ? (
                        <Square className="h-4 w-4 fill-current" />
                      ) : (
                        <Mic className="h-5 w-5" />
                      )}
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={busy || !draft.trim()}
                    title={tc("send")}
                    aria-label={tc("send")}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-violet-600 text-white transition-opacity hover:opacity-90 disabled:from-neutral-200 disabled:to-neutral-200 disabled:text-neutral-400"
                  >
                    <ArrowUp className="h-5 w-5" />
                  </button>
                </div>
              </form>
            </div>
          )}
        </>,
        document.body
      )}
    </>
  );
}
