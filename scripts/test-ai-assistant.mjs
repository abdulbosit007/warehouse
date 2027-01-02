import { readFileSync } from "node:fs";
// Checks the Edge Function ai-assistant with a fake database and a fake Gemini
// (no key, no network):  node scripts/test-ai-assistant.mjs
import { build } from "esbuild";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const DAILY_LIMIT = Number(readFileSync("supabase/functions/ai-assistant/index.ts", "utf8").match(/DAILY_LIMIT = (\d+)/)[1]);
const out = await build({ entryPoints: ["supabase/functions/ai-assistant/index.ts"], bundle: true, write: false, format: "esm",
  plugins: [{ name: "mock", setup(b) {
    b.onResolve({ filter: /^jsr:/ }, () => ({ path: "sb", namespace: "m" }));
    b.onLoad({ filter: /.*/, namespace: "m" }, () => ({ contents: "export const createClient = () => globalThis.__sb;" }));
  } }] });
let handler, rows = [], user = { is_approved: true, roles: { name: "owner" } }, gem = [], calls = [], insertFails = false;
globalThis.Deno = { env: { get: (k) => ({ VERTEX_API_KEY: "KEY ", GCP_PROJECT: "my-project \n" }[k] ?? (k.startsWith("SUPA") ? "x" : undefined)) }, serve: (h) => { handler = h; } };
globalThis.__sb = { auth: { getUser: async (t) => ({ data: { user: t === "good" ? { id: "u1" } : null } }) }, rpc: async () => ({ data: [], error: null }), from: (table) => {
  const q = { op: "select", f: [] };
  const run = () => {
    if (table === "users_list") return { data: user, error: null };
    if (table === "locations") return { data: [{ id: "w1", location_name: "Ombor 1", kind: "warehouse", role_id: "rw" }, { id: "b1", location_name: "Filial 1", kind: "branch", role_id: "rb" }], error: null };
    if (table === "categories") return { data: [{ name: "Tumba" }], error: null };
    if (table === "product_list" || table === "products" || table === "product_links") return { data: [], error: null };
    if (q.op === "insert") { if (insertFails) return { data: null, error: { message: "no table" } }; const r = { id: rows.length + 1, answer_type: "PENDING", created_at: new Date().toISOString(), ...q.v }; rows.push(r); return { data: { id: r.id }, error: null }; }
    if (q.op === "update") { Object.assign(rows.find((r) => r.id === q.id), q.v); return { error: null }; }
    return { count: rows.filter((r) => q.f.every((ok) => ok(r))).length, error: null };
  };
  const p = { select: () => p, insert: (v) => (q.op = "insert", q.v = v, p), update: (v) => (q.op = "update", q.v = v, p), eq: (c, v) => (c === "id" ? (q.id = v) : q.f.push((r) => r[c] === v), p), gt: () => p, in: () => p, order: () => p, range: () => p, not: (c, _op, v) => (q.f.push((r) => !v.slice(1, -1).split(",").includes(r[c])), p), gte: () => p, single: async () => run(), maybeSingle: async () => run(), then: (a, b) => Promise.resolve(run()).then(a, b) };
  return p; } };
globalThis.fetch = async (url, o) => { calls.push({ url, ...o, body: JSON.parse(o.body) }); const g = gem.shift(); return new Response(typeof g.body === "string" ? g.body : JSON.stringify(g.body), { status: g.status ?? 200 }); };
const say = (obj, extra = {}) => ({ body: { candidates: [{ content: { parts: [{ text: typeof obj === "string" ? obj : JSON.stringify(obj) }] } }], usageMetadata: { promptTokenCount: 7000, candidatesTokenCount: 100, thoughtsTokenCount: 20 }, ...extra } });
const call = (name, args, extra = {}) => ({ functionCall: { name, args }, ...extra });
const parts = (...list) => ({ body: { candidates: [{ content: { role: "model", parts: list } }], usageMetadata: { promptTokenCount: 7000, candidatesTokenCount: 100, thoughtsTokenCount: 20 } } });
const answer = (obj) => parts(call("reply", obj));
const f = join(tmpdir(), "ai-assistant-test.mjs"); writeFileSync(f, out.outputFiles[0].text); await import(pathToFileURL(f).href);
console.error = () => {};
const post = (b, t = "good") => handler(new Request("http://x", { method: "POST", headers: { authorization: `Bearer ${t}` }, body: JSON.stringify(b) }));
const sys = () => calls.at(-1).body.systemInstruction.parts[0].text;
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log("ok -", name); };

await ok("preflight", async () => assert.equal((await handler(new Request("http://x", { method: "OPTIONS" }))).headers.get("access-control-allow-origin"), "*"));
await ok("no or bad sign-in: 401, nothing asked", async () => { assert.equal((await post({ question: "a" }, "bad")).status, 401); assert.equal(calls.length, 0); });
await ok("not approved: 403", async () => { user = { is_approved: false, roles: { name: "owner" } }; assert.equal((await post({ question: "a" })).status, 403); user = null; assert.equal((await post({ question: "a" })).status, 403); user = { is_approved: true, roles: { name: "owner" } }; });
await ok("empty or too long question: 400", async () => { assert.equal((await post({ question: " " })).status, 400); assert.equal((await post({ question: "x".repeat(1001) })).status, 400); assert.equal(rows.length, 0); });
await ok("answer, log, tokens, key only in the header", async () => {
  gem = [answer({ type: "ANSWER", answer: "**Bosh sahifa**" })];
  const r = await (await post({ question: "Qanday?", lang: "uz", history: [{ role: "model", text: "m" }, { role: "user", text: "u" }, { role: "model", text: "m2" }] })).json();
  assert.equal(r.answer, "**Bosh sahifa**");
  assert.deepEqual([rows[0].answer_type, rows[0].tokens_in, rows[0].tokens_out, rows[0].role], ["ANSWER", 7000, 120, "owner"]);
  assert.deepEqual(calls[0].body.contents.map((c) => c.role), ["user", "model", "user"]);
  assert.equal(calls[0].url, "https://aiplatform.googleapis.com/v1/projects/my-project/locations/global/publishers/google/models/gemini-3.1-flash-lite:generateContent");
  assert.ok(!calls[0].url.includes("KEY") && calls[0].headers["x-goog-api-key"] === "KEY");
});
await ok("\\n written as letters becomes a line break; a role sees only its own menu", async () => {
  gem = [answer({ type: "ANSWER", answer: "Jami 41:\\n- Ombor: 33\\n\n- Jomiy: 3" })]; rows = [];
  assert.equal((await (await post({ question: "q", lang: "uz" })).json()).answer, "Jami 41:\n- Ombor: 33\n\n- Jomiy: 3");
  assert.match(sys(), /menu has only: Bosh sahifa, Analitika/); assert.ok(!/menu has only:[^.]*(Operatsiyalar|undefined)/.test(sys()));
  const art = sys().split("END OF ARTICLES")[0]; // of other roles' articles only the titles: no steps to copy
  assert.ok(!/^roles: (?![^\n]*manager)/m.test(art)); assert.doesNotMatch(sys(), /\bowner\b/); assert.match(sys(), /role is: manager/); assert.match(art, /ONLY OTHER ROLES DO THIS, the manager cannot:\n[^]*- Make a sale \(who does it: branch\)/); assert.ok(!/Operatsiyalar|Yangi sotuv|Savat/.test(art));
  for (const name of ["warehouse", "branch-1"]) { user = { is_approved: true, roles: { name } }; gem = [answer({ type: "CHAT", answer: "x" })]; await post({ question: "q", lang: "ru" }); assert.ok(!/menu has only:[^.]*undefined/.test(sys())); }
  user = { is_approved: true, roles: { name: "owner" } }; rows = [];
});
await ok("every button name is filled in, in each language and role", async () => {
  for (const lang of ["uz", "uzc", "ru", "en"]) for (const name of ["owner", "warehouse", "Warehouse-2", "branch-9"]) {
    user = { is_approved: true, roles: { name } }; gem = [answer({ type: "CHAT", answer: "x" })]; rows = [];
    await post({ question: "q", lang });
    const text = sys().split("END OF ARTICLES")[0]; assert.ok(!/undefined|\{|\}/.test(text), `${lang} ${name}: ${text.match(/.{20}(undefined|\{|\}).{20}/)?.[0]}`);
  }
  assert.match(sys(), /role is: branch/);
});
await ok("warehouse gets its own labels (ru)", async () => {
  const get = async (name) => { user = { is_approved: true, roles: { name } }; gem = [answer({ type: "CHAT", answer: "x" })]; rows = []; await post({ question: "q", lang: "ru" }); return sys(); };
  assert.match(await get("warehouse"), /Мои заявки/); assert.match(await get("branch-1"), /Мои запросы/);
});
await ok("steps in one line are split, steps on their own lines stay as they are", async () => {
  const get = async (text) => { rows = []; gem = [answer({ type: "ANSWER", answer: text })]; return (await (await post({ question: "q" })).json()).answer; };
  assert.equal(await get("Do this: 1. Go to **A**. 2. Press **B**. Done."), "Do this:\n1. Go to **A**.\n2. Press **B**. Done.");
  assert.equal(await get("Do:\n1. Take 2. 3 pieces"), "Do:\n1. Take 2. 3 pieces");
});
await ok("something this role can't do: no steps, no tour", async () => {
  user = { is_approved: true, roles: { name: "owner" } }; const get = async (x) => { rows = []; gem = [answer({ type: "ANSWER", tour: "link_pair", ...x })]; return (await post({ question: "q" })).json(); };
  const text = "Only branches sell.\n\nSteps:\n1. Open **A**.\n2. Press **B**.\n\nYou see sales in **C**.";
  assert.deepEqual(await get({ allowed: "no", answer: text }), { answer: "Only branches sell.\n\nYou see sales in **C**.", tour: null }); assert.equal(rows[0].answer.includes("Press"), false);
  for (const [said, left] of [ // where the others do it is taken out too, where this user sees it stays
    ["Tovarni sotish faqat filiallar uchun. Filial xodimlari sotuvni o‘zlarining **Bosh sahifa** menyusi orqali amalga oshiradilar.", "Tovarni sotish faqat filiallar uchun."],
    ["Сиз савдо қила олмайсиз. Филиал ходимлари савдоларни ўзларининг **Бош саҳифа** бўлими орқали амалга оширишади.", "Сиз савдо қила олмайсиз."],
    ["Буни **филиаллар** қилади. Сиз эса қила олмайсиз.", "Буни **филиаллар** қилади. Сиз эса қила олмайсиз."], // bold, but no menu
    ["Филиаллар буни **Ўтказмалар** бўлимида қилади. Сиз ушбу бўлимда кузатасиз.", "Филиаллар буни **Ўтказмалар** бўлимида қилади. Сиз ушбу бўлимда кузатасиз."],
    ["Only a branch can sell. You can view all sales in **Analytics**.", "Only a branch can sell. You can view all sales in **Analytics**."],
    ["Продают филиалы. Вы видите продажи в **Аналитика**.", "Продают филиалы. Вы видите продажи в **Аналитика**."],
  ]) assert.equal((await get({ allowed: "no", answer: said })).answer, left);
  assert.deepEqual(await get({ allowed: "yes", answer: text }), { answer: text, tour: "link_pair" }); assert.equal((await get({ allowed: "no", answer: "1. Open **A**." })).answer, "1. Open **A**.");
});
await ok("busy once: tried again", async () => { rows = []; gem = [{ status: 503, body: "busy" }, answer({ type: "NO_INFO", answer: "bilmayman" })]; assert.equal((await (await post({ question: "q" })).json()).answer, "bilmayman"); assert.equal(rows[0].answer_type, "NO_INFO"); });
await ok("wrong key, cut-off or blocked answer: 502 and ERROR in the log", async () => {
  for (const g of [[{ status: 400, body: "bad key" }], [parts({ text: "no call" })], [{ body: { promptFeedback: {} } }], [answer({ type: "ANSWER", answer: " " })]]) { rows = []; gem = g; assert.equal((await post({ question: "q" })).status, 502); assert.equal(rows[0].answer_type, "ERROR"); assert.ok(rows[0].answer && !rows[0].answer.includes("KEY")); }
  assert.match(sys(), /CATEGORIES of products: "Tumba"\./);
});
await ok("one question too many: limit, Gemini not called, limit rows don't count", async () => {
  rows = Array.from({ length: DAILY_LIMIT }, (_, i) => ({ id: i + 1, user_id: "u1", answer_type: "ANSWER" })); const before = calls.length;
  assert.equal((await (await post({ question: "q" })).json()).error, "limit"); assert.equal((await (await post({ question: "q" })).json()).error, "limit");
  assert.equal(calls.length, before); assert.equal(rows[DAILY_LIMIT + 1].answer_type, "LIMIT");
});
await ok("tour: only one this role has, otherwise null", async () => {
  const get = async (name, tour) => { user = { is_approved: true, roles: { name } }; rows = []; gem = [answer({ type: "ANSWER", answer: "x", tour })]; return (await (await post({ question: "q" })).json()).tour; };
  assert.equal(await get("owner", "link_pair"), "link_pair"); assert.equal(await get("Warehouse-2", "link_pair"), null);
  assert.equal(await get("warehouse", "shelf_count"), "shelf_count"); assert.equal(await get("branch-1", "shelf_count"), null);
  assert.equal(await get("owner", "none"), null); assert.equal(await get("owner", undefined), null); assert.equal(await get("owner", "made_up"), null);
  const ids = calls.at(-1).body.tools[0].functionDeclarations.at(-1).parameters.properties.tour.enum; assert.ok(ids.includes("none") && ids.includes("link_pair") && !ids.includes("shelf_count"));
  assert.ok(sys().includes("link_pair: ") && !sys().includes("shelf_count: "));
});
await ok("recording: text comes back, logged without the sound", async () => {
  rows = []; gem = [say({ language: "uz", text: " Qarzni qanday yopaman? Yo‘lda nechta SKU 20005T bor, eng ko'p, o'chirish, yozish, Chorsu? " })];
  assert.deepEqual(await (await post({ audio: "QUJD", mime: "audio/webm", lang: "uzc" })).json(), { text: "Қарзни қандай ёпаман? Йўлда нечта SKU 20005T бор, энг кўп, ўчириш, ёзиш, Чорсу?" });
  assert.deepEqual(calls.at(-1).body.contents, [{ role: "user", parts: [{ inlineData: { mimeType: "audio/webm", data: "QUJD" } }] }]);
  assert.match(sys(), /Uzbek in the Cyrillic/); assert.ok(!sys().includes("HELP ARTICLES"));
  assert.deepEqual([rows[0].answer_type, rows[0].question, rows[0].tokens_in, rows[0].cost_usd], ["SPEECH", "Қарзни қандай ёпаман? Йўлда нечта SKU 20005T бор, энг кўп, ўчириш, ёзиш, Чорсу?", 7000, 0.00368]); assert.ok(!JSON.stringify(rows).includes("QUJD"));
});
await ok("recording: silence gives an empty text, a bad answer 502, a wrong type or size 400", async () => {
  gem = [say({ speech: false, text: "made up", language: "uz" })]; assert.deepEqual(await (await post({ audio: "QQ==", mime: "audio/mp4" })).json(), { text: "" });
  const heard = async (lang, language, text) => { gem = [say({ speech: true, language, text })]; return (await (await post({ audio: "QQ==", mime: "audio/mp4", lang })).json()).text; };
  assert.equal(await heard("uzc", "uz", "Smesitel brushed gold nechta qoldi, Ledeme?"), "Смесител brushed gold нечта қолди, Ledeme?");
  const languages = () => calls.at(-1).body.generationConfig.responseSchema.properties.language.enum;
  assert.ok(!languages().includes("en")); assert.match(sys(), /never an English sentence/); assert.match(sys(), /brushed, gold/);
  await heard("en", "en", "How much?"); assert.ok(languages().includes("en")); assert.doesNotMatch(sys(), /never an English sentence/);
  gem = [say({ language: "en", text: "How much?" })]; assert.deepEqual(await (await post({ audio: "QQ==", mime: "audio/mp4", lang: "uzc" })).json(), { text: "How much?" });
  gem = [say({ language: "uz", text: "" })]; assert.deepEqual(await (await post({ audio: "QQ==", mime: "audio/mp4" })).json(), { text: "" });
  rows = []; gem = [say("cut")]; assert.equal((await post({ audio: "QQ==", mime: "audio/mp4" })).status, 502); assert.equal(rows[0].answer_type, "SPEECH"); assert.match(rows[0].answer, /^ERROR SyntaxError/);
  const before = calls.length;
  assert.equal((await post({ audio: "QQ==", mime: "text/html" })).status, 400); assert.equal((await post({ audio: "A".repeat(4_000_001), mime: "audio/webm" })).status, 400); assert.equal(calls.length, before);
});
await ok("recordings and questions have separate limits", async () => {
  rows = Array.from({ length: 500 }, (_, i) => ({ id: i + 1, user_id: "u1", answer_type: "SPEECH" })); const before = calls.length;
  assert.equal((await (await post({ audio: "QQ==", mime: "audio/webm" })).json()).error, "limit"); assert.equal(calls.length, before);
  gem = [answer({ type: "CHAT", answer: "x" })]; assert.equal((await (await post({ question: "q" })).json()).answer, "x");
});
await ok("data: looked up, signature kept, all tokens and lookups logged", async () => {
  user = { is_approved: true, roles: { id: "ro", name: "owner" } }; rows = [];
  const first = call("stock", { search: ["tumba"] }, { thoughtSignature: "SIG" });
  gem = [parts(first, call("reply", { type: "DATA", answer: "too early" })), answer({ type: "DATA", answer: "0 dona", tour: "none" })];
  const before = calls.length;
  assert.equal((await (await post({ question: "nechta tumba" })).json()).answer, "0 dona");
  assert.equal(calls.length, before + 2);
  const sent = calls.at(-1).body; assert.deepEqual(sent.contents.at(-2).parts[0], first); // exactly as it came
  assert.deepEqual(sent.contents.at(-1).parts.map((p) => p.functionResponse.name), ["stock", "reply"]);
  assert.equal(sent.toolConfig.functionCallingConfig.mode, "ANY");
  assert.deepEqual([rows[0].answer_type, rows[0].tokens_in, rows[0].tokens_out, rows[0].model, rows[0].cost_usd], ["DATA", 14000, 240, "gemini-3.1-flash-lite", 0.00386]);
  assert.deepEqual(rows[0].lookups, [{ name: "stock", args: { search: ["tumba"] } }]);
});
await ok("data: endless lookups end in an answer, a lookup of another role is refused", async () => {
  user = { is_approved: true, roles: { id: "rb", name: "Branch-1" } }; rows = []; const before = calls.length;
  gem = [...Array.from({ length: 4 }, () => parts(call("restock", {}))), answer({ type: "DATA", answer: "x" })];
  assert.equal((await (await post({ question: "q" })).json()).answer, "x"); assert.equal(calls.length, before + 5);
  assert.deepEqual(calls.at(-1).body.toolConfig.functionCallingConfig.allowedFunctionNames, ["reply"]);
  assert.match(rows[0].lookups[0].error, /role/);
  const names = calls.at(-1).body.tools[0].functionDeclarations.map((d) => d.name); assert.ok(names.includes("sales") && !names.includes("restock") && !names.includes("incoming"));
  assert.match(sys(), /own location: Filial 1/);
});
await ok("an SKU goes in quotes: 8810-1 dekabrda is not the 1st of December", async () => {
  for (const [q, want] of [["8810-1 dekabrda nega kamaydi?", 'SKU "8810-1" dekabrda nega kamaydi?'], ["8856-5*6 bormi", 'SKU "8856-5*6" bormi'], ["2026-12-08 kuni", "2026-12-08 kuni"], ["1-dekabrda 90-123-45-67", "1-dekabrda 90-123-45-67"]]) {
    gem = [answer({ type: "CHAT", answer: "x" })]; await post({ question: q });
    assert.equal(calls.at(-1).body.contents.at(-1).parts[0].text, want);
  }
});
await ok("a broken call is asked for again", async () => {
  rows = []; gem = [{ body: { candidates: [{ finishReason: "MALFORMED_FUNCTION_CALL" }] } }, answer({ type: "CHAT", answer: "hi" })];
  assert.equal((await (await post({ question: "q" })).json()).answer, "hi");
});
await ok("table missing: 500, Gemini not called", async () => { insertFails = true; const before = calls.length; assert.equal((await post({ question: "q" })).status, 500); assert.equal(calls.length, before); });
await ok("the list of chats", async () => {
  const { putChat, readChats } = await import("../src/utils/helpChats.js");
  const q = (text) => ({ role: "user", text });
  const old = readChats(JSON.stringify([q("first"), { role: "model", text: "a" }])); // one chat, before the list
  assert.deepEqual([old.length, old[0].title, old[0].messages.length], [1, "first", 2]); assert.deepEqual(readChats(JSON.stringify(old)), old);
  assert.deepEqual([readChats(null), readChats("{}"), readChats("broken")], [[], [], []]);
  let all = putChat(old, 7, [q("second")], 5); assert.deepEqual(all.map((c) => c.title), ["second", "first"]);
  all = putChat(all, 1, Array.from({ length: 50 }, (_, i) => q(`m${i}`)), 6); // goes first, keeps its name, loses the oldest messages
  assert.deepEqual([all.map((c) => c.title), all[0].messages.length, all[0].messages.at(-1).text], [["first", "second"], 40, "m49"]);
  assert.deepEqual(putChat(all, 1, []).map((c) => c.id), [7]);
  for (let i = 100; i < 140; i++) all = putChat(all, i, [q("x")]); assert.equal(all.length, 30);
});
await ok("the chat draws steps, lists and numbers", async () => {
  const { default: lines } = await import("../src/utils/answerLines.js");
  assert.deepEqual(lines("Jami **366** ta.\n\n1. **Home** ni oching.\n- Унитаз (20005T): 50 dona\n- **Jomiy**: **$1 516**\n- Qadam: keyin yozing"), [
    { kind: "text", text: "Jami **366** ta." }, { kind: "gap", text: "" }, { kind: "step", n: "1", text: "**Home** ni oching." },
    { kind: "item", text: "Унитаз (20005T)", value: "50 dona" }, { kind: "item", text: "**Jomiy**", value: "$1 516" }, { kind: "item", text: "Qadam: keyin yozing" },
  ]);
});
console.log(`${n} function checks passed; prompt ${calls.at(-1).body.systemInstruction.parts[0].text.length} characters`);
