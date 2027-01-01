import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";

const LOOK_EVERY = 200; // ms
const GIVE_UP = 1500; // ms until the text is shown without a highlighted place
const ROOM = 190; // px a text box needs above or below the place

const visible = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0; // right <= 0: the closed side menu
};
const onPage = (el) => !el.closest("header, aside, [data-tour]") && visible(el);
const squeeze = (s) => (s || "").replace(/\s+/g, " ").trim();

// "{a|b}" in texts and steps: b for warehouses
const keyFor = (key, isWarehouse) => {
  const [a, b] = key.split("|");
  return isWarehouse && b ? b : a;
};

// a page whose menu link this is, a tab that is open: nothing to press there
const onItsPage = (step) => typeof step === "string" && step.startsWith("@") && window.location.pathname.endsWith(`/${step.slice(1)}`);
const isOpenTab = (place) => place?.el.getAttribute("aria-pressed") === "true";

/** A title alone says little: together with its field or buttons, if they are a small block */
function withField(el) {
  if (el.matches("button, a, input, textarea") || el.querySelector("input")) return el;
  for (let up = el.parentElement, i = 0; up && i < 2; up = up.parentElement, i++) {
    if (up.querySelector("input, select, textarea, button")) return up.getBoundingClientRect().height <= 320 ? up : el;
  }
  return el;
}

/** Finds a step's place on the screen (see src/data/tours.js). null = not there now. */
function findPlace(step, t, isWarehouse) {
  if (step.startsWith("@")) {
    const link = [...document.querySelectorAll(`a[href$="/${step.slice(1)}"]`)].find(visible);
    if (link) return { el: link, name: squeeze(link.querySelector("span")?.textContent) };
    const menu = document.querySelector('header [aria-label="Open menu"]');
    return menu && visible(menu) ? { el: menu, menu: true } : null; // phone: the menu first
  }
  if (step.startsWith("#")) {
    const el = [...document.querySelectorAll(step.slice(1))].find(onPage);
    return el ? { el } : null;
  }
  const name = squeeze(t(keyFor(step, isWarehouse)));
  // a tab's text can be followed by its red number, a field's title by *
  const same = (text) => {
    const s = squeeze(text);
    return s.startsWith(name) && /^[\s\d+()*:]*$/.test(s.slice(name.length));
  };
  const control = [...document.querySelectorAll("button, a, input, textarea")].find(
    (el) => (same(el.textContent) || el.placeholder === name) && onPage(el)
  );
  if (control) return { el: control, name };
  const text = [...document.querySelectorAll("h1, h2, h3, h4, label, span, p, div")].find(
    (el) => el.childElementCount < 4 && same(el.textContent) && onPage(el)
  );
  return text ? { el: text.closest("button, label") || text, name } : null;
}

/** Inside the batch or location the user would have to pick: the tour goes on from there */
function firstStep({ steps }, t, isWarehouse) {
  const pick = steps.findIndex((s) => typeof s === "object");
  return pick > 0 && !onItsPage(steps[0]) && findPlace(steps[pick + 1], t, isWarehouse) ? pick + 1 : 0;
}

/**
 * Leads the user through a tour of src/data/tours.js. The page stays usable: the user
 * presses the highlighted place, or "Next" does it. Only places that open something are
 * pressed. Steps already done (the page or the tab is open) are skipped. At the end
 * nothing is pressed, except a tab or page that still has to be opened.
 */
export default function GuidedTour({ tour, onClose }) {
  const { t, i18n } = useTranslation();
  const tc = (key, opts) => t(`helpChat.tour.${key}`, opts);
  const isWarehouse = window.location.pathname.startsWith("/warehouse");
  const [index, setIndex] = useState(() => firstStep(tour, t, isWarehouse));
  const [shown, setShown] = useState(null); // { top…, name, menu, end } (no top = no place to show)
  const current = useRef(null);

  const step = tour.steps[index];
  const next = tour.steps[index + 1];
  const last = !next;
  const waits = typeof step === "object"; // the user picks something themselves
  const target = waits ? step.wait : step;

  useEffect(() => {
    const began = Date.now();
    let seen = false;
    current.current = null;

    const show = (place, end = false) => {
      const r = place?.el.getBoundingClientRect();
      const value = place // a wide table row can go past the screen's edge
        ? { end, name: place.name, menu: place.menu, top: r.top, left: Math.max(r.left, 8), right: Math.min(r.right, window.innerWidth - 8), bottom: r.bottom }
        : { end };
      setShown((prev) => (JSON.stringify(prev) === JSON.stringify(value) ? prev : value));
    };
    const look = () => {
      if (waits && seen && findPlace(typeof next === "object" ? next.wait : next, t, isWarehouse)) {
        setIndex(index + 1);
        return;
      }
      if (onItsPage(target)) return last ? show(null, true) : setIndex(index + 1);
      let place = findPlace(target, t, isWarehouse);
      if (!place) {
        current.current = null;
        if (Date.now() - began > GIVE_UP) show(null, last);
        return;
      }
      if (!waits && isOpenTab(place)) {
        current.current = null;
        return last ? show(null, true) : setIndex(index + 1); // the text is about the page, not the tab
      }
      const end = last && !target.startsWith("@") && !place.el.hasAttribute("aria-pressed");
      if (end) place = { ...place, el: withField(place.el) };
      if (place.el !== current.current?.el) {
        place.el.scrollIntoView({ block: seen ? "nearest" : "center", inline: "nearest" });
      }
      seen = true;
      current.current = { ...place, end };
      show(place, end);
    };
    const follow = () => current.current?.el.isConnected && show(current.current, current.current.end);
    const onClick = (e) => {
      const place = current.current;
      if (!last && !waits && place && !place.menu && place.el.contains(e.target)) setIndex(index + 1);
    };

    setShown(null);
    // not at once: the press that brought us here hasn't changed the page yet, and the old
    // tab can have a button with the same text
    const timer = setInterval(look, LOOK_EVERY);
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    document.addEventListener("click", onClick, true);
    return () => {
      clearInterval(timer);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
      document.removeEventListener("click", onClick, true);
    };
  }, [index, target, next, last, waits, t, isWarehouse]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!shown) return null;
  const found = shown.top !== undefined;

  // {key} in a text becomes that button's text, in bold
  const rich = (text) =>
    text.split(/\{([^}]+)\}/).map((part, i) =>
      i % 2 ? <strong key={i}>{squeeze(t(keyFor(part, isWarehouse)).replace(/\(?\{\{.*?\}\}\)?/g, ""))}</strong> : part
    );
  const end = shown.end;
  const own = end ? tour.end : waits ? step : null;
  const message = own
    ? rich(own[i18n.language] || own.uz)
    : found
      ? shown.menu ? tc("menu") : <>{tc("press")} <strong>{shown.name}</strong></>
      : tc("missing");

  const width = Math.min(330, window.innerWidth - 24);
  const box = { width, left: Math.max(12, (window.innerWidth - width) / 2), bottom: 12 };
  // while the user picks from a list the box stays at the bottom, off its first rows
  if (found && !waits) {
    box.left = Math.min(Math.max(12, shown.left), window.innerWidth - width - 12);
    if (window.innerHeight - shown.bottom > ROOM) {
      box.top = shown.bottom + 14;
      delete box.bottom;
    } else if (shown.top > ROOM) {
      box.bottom = window.innerHeight - shown.top + 14;
    }
  }

  return createPortal(
    <div data-tour>
      {found && (
        <div
          className="pointer-events-none fixed z-[80] rounded-xl ring-4 ring-amber-400"
          style={{
            top: shown.top - 4,
            left: shown.left - 4,
            width: shown.right - shown.left + 8,
            height: shown.bottom - shown.top + 8,
            // no shade while the user looks for something on the page, or reads about it at the end
            boxShadow: waits || end ? undefined : "0 0 0 4px #fbbf24, 0 0 0 9999px rgba(0,0,0,.45)",
          }}
        />
      )}
      <div
        role="dialog"
        aria-label={t("helpChat.title")}
        className="fixed z-[81] rounded-2xl border border-neutral-200 bg-white p-4 text-neutral-900 shadow-2xl"
        style={box}
      >
        <div className="flex items-start gap-2">
          <p className="flex-1 text-[15px] leading-snug" aria-live="polite">{message}</p>
          <button onClick={onClose} aria-label={t("common.close")} className="-mr-1 -mt-1 rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-3 flex items-center justify-end">
          {end ? (
            <button onClick={onClose} className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800">
              {tc("done")}
            </button>
          ) : (
            !waits && found && (
              <button
                onClick={() => current.current?.el.click()}
                className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800"
              >
                {tc("next")}
              </button>
            )
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
