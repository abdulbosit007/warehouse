// Builds supabase/functions/ai-assistant/knowledge.ts from the help articles and the
// app's own texts, and the list of guided tours from src/data/tours.js.
// Run it after changing an article, a tour or a button's text:
//   node scripts/build-ai-help.mjs
// then deploy the function again. Stops if an article or a tour names a text that
// doesn't exist, or a tour points at a button that decides something.
//
// In an article {nav.home} is the button's text in the user's language;
// {a.b|c.d} is a.b for branch and owner, c.d for warehouse.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { TOURS } from "../src/data/tours.js";

const DIR = "supabase/functions/ai-assistant";
const LANGS = ["uz", "uzc", "ru", "en"];
const TOKEN = /\{([\w.]+)(?:\|([\w.]+))?\}/g;

const articles = readdirSync(`${DIR}/help`).filter((f) => f.endsWith(".md")).sort()
  .map((f) => readFileSync(`${DIR}/help/${f}`, "utf8").replace(/\r\n/g, "\n").trim()).join("\n\n");

const keys = new Set([...articles.matchAll(TOKEN)].flatMap((m) => [m[1], m[2]]).filter(Boolean));
const missing = [];
const textIn = (texts, key) => key.split(".").reduce((o, k) => o?.[k], texts);
const labels = Object.fromEntries(LANGS.map((lang) => {
  const texts = JSON.parse(readFileSync(`src/i18n/locales/${lang}.json`, "utf8"));
  return [lang, Object.fromEntries([...keys].sort().map((key) => {
    const text = textIn(texts, key);
    if (typeof text !== "string") missing.push(`${lang}: ${key}`);
    return [key, String(text).replace(/\s*\(\{\{.*?\}\}\)/g, "").replace(/\{\{.*?\}\}/g, "…")];
  }))];
}));

// ── guided tours ──
// A tour may open things, never decide them. Tabs and opening buttons whose text starts
// like that are allowed here by name.
const DECIDES = /^(approve|reject|accept|receive|sell|send|submit|commit|confirm|save|delete|cancel|revoke|resend|return|start audit|create batch|close audit)/i;
const OPENS = ["stockTransfers.tabs.send", "ownerIncomingBatches.buttons.createBatch"];
const nav = readFileSync("src/data/navLinks.jsx", "utf8");
const ids = new Set();
const allTexts = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(readFileSync(`src/i18n/locales/${l}.json`, "utf8"))]));
for (const { id, roles, when, steps, end } of TOURS) {
  const bad = (what) => missing.push(`tour ${id}: ${what}`);
  if (ids.has(id) || !/^[a-z_]+$/.test(id)) bad("id used twice or not a-z_");
  ids.add(id);
  if (!when || !roles?.length || !steps?.length) bad("when, roles or steps missing");
  if (typeof steps.at(-1) === "object") bad("can't end with a wait step");
  for (const step of steps) {
    const place = step.wait ?? step;
    if (place.startsWith("@")) {
      for (const role of roles) {
        const link = role === "branch" ? "`${base}/" : `"/${role}/`;
        if (!nav.includes(`to: ${link}${place.slice(1)}`)) bad(`${role} has no menu link ${place}`);
      }
    } else if (!place.startsWith("#")) {
      for (const key of place.split("|")) {
        for (const l of LANGS) if (typeof textIn(allTexts[l], key) !== "string") bad(`${l}: ${key}`);
        if (!OPENS.includes(key) && DECIDES.test(textIn(allTexts.en, key) ?? "")) bad(`points at a deciding button: ${key}`);
      }
    }
  }
  for (const text of [end, ...steps.filter((s) => s.wait)]) for (const l of LANGS) {
    if (!text[l]) bad(`${l} text missing`);
    for (const m of (text[l] ?? "").matchAll(TOKEN)) for (const key of [m[1], m[2]].filter(Boolean))
      if (typeof textIn(allTexts[l], key) !== "string") bad(`${l}: ${key}`);
  }
}

if (missing.length) {
  console.error(`Texts that don't exist:\n  ${missing.join("\n  ")}`);
  process.exit(1);
}

writeFileSync(`${DIR}/knowledge.ts`,
  "// Made by scripts/build-ai-help.mjs from help/*.md, src/data/tours.js and src/i18n/locales. Don't edit.\n" +
  `export const ARTICLES = ${JSON.stringify(articles)};\n` +
  `export const LABELS: Record<string, Record<string, string>> = ${JSON.stringify(labels, null, 1)};\n` +
  `export const TOURS: { id: string; roles: string[]; when: string }[] = ${JSON.stringify(TOURS.map(({ id, roles, when }) => ({ id, roles, when })), null, 1)};\n`);
console.log(`${keys.size} button texts in ${LANGS.length} languages, ${articles.length} characters of articles, ${TOURS.length} tours`);
