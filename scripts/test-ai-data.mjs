// Checks the assistant's lookups (data.ts) on made-up data with known totals, and that a
// user never gets another location's documents:  node scripts/test-ai-data.mjs
import { build } from "esbuild";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const out = await build({ entryPoints: ["supabase/functions/ai-assistant/data.ts"], bundle: true, write: false, format: "esm" });
const file = join(tmpdir(), "ai-data-test.mjs"); writeFileSync(file, out.outputFiles[0].text);
const { lookup, lookupsFor, matchProducts } = await import(pathToFileURL(file).href);

/* ── a small database: filters work like the real one, pages end at 1000 rows ── */
const DAY = 86_400_000, ago = (d) => new Date(Date.now() - d * DAY).toISOString(), ymd = (d) => new Date(Date.now() - d * DAY + 5 * 3600_000).toISOString().slice(0, 10);
const P = [
  { id: "p1", name: "Кух. Смес Comanchi Black", sku: "3218", price: 20, sale_price: 40, category: { name: "Смесители" } },
  { id: "p2", name: "Рак смес 0502 Gold", sku: "7902-6", price: 25, sale_price: 45, category: { name: "Смесители" } },
  { id: "p3", name: "Тумба 1801-80 Оқ мрамор", sku: "1801-80WM", price: 150, sale_price: 265, category: { name: "Тумба" } },
  { id: "p4", name: "Раковина 810-80", sku: "810-80", price: 30, sale_price: 75, category: { name: "Раковина" } },
  { id: "p5", name: "Ойна 90*75 SA-02", sku: "90*75SA02", price: 30, sale_price: null, category: { name: "Ойна" } },
];
const S = (product_id, location_id, quantity, status = "available") => ({ id: `${product_id}${location_id}${status}`, product_id, location_id, quantity, status });
const brief = (id) => { const p = P.find((x) => x.id === id); return { name: p.name, sku: p.sku, sale_price: p.sale_price }; };
const T = (id, type, location_id, d, items, more = {}) => ({ id, type, status: "committed", location_id, created_at: ago(d), note: null, ...more, items: items.map(([product_id, qty]) => ({ product_id, qty, product: brief(product_id) })) });
const TX = [
  T("t1", "sale", "b1", 1, [["p1", 3], ["p3", 1]]), T("t2", "sale", "b2", 1, [["p1", 10]]), T("t3", "sale", "b1", 40, [["p2", 4]]),
  T("t4", "sale_return", "b1", 1, [["p1", 1]]), T("t5", "sale", "b1", 1, [["p1", 100]], { status: "draft" }),
  T("l1", "loan", "b1", 10, [["p1", 5]], { borrower_name: "Алишер", borrower_phone: "901112233", due_date: ymd(7), loan_group_id: "g1" }),
  T("l2", "loan", "b1", 9, [["p2", 2]], { borrower_name: "Алишер", loan_group_id: "g1", due_date: ymd(7) }),
  T("r1", "loan_return", "b1", 5, [["p1", 2]], { parent_tx_id: "l1" }), T("r2", "loan_return", "b1", 4, [["p1", 1]], { parent_tx_id: "l1", note: "Sold (money received)" }),
  T("l3", "loan", "b2", 2, [["p3", 1]], { borrower_name: "Secret", due_date: ymd(-1) }),
];
const many = Array.from({ length: 2500 }, (_, i) => ({ id: `m${String(i).padStart(5, "0")}`, ts: ago(1 + i / 1000), status: "available", delta: 1, balance_after: i, reason: "sale", actor_id: "u1", location_id: "b1", product_id: "p1" }));
const DB = {
  products: P,
  product_list: [S("p1", "w1", 8), S("p1", "b1", 2), S("p1", "b1", 3, "loaned"), S("p1", "b2", 1, "in_transit"), S("p2", "b2", 6), S("p3", "w1", 4), S("p4", "w1", 6), S("p4", "w2", 1), S("p5", "b1", 0)],
  product_links: [{ id: "k1", main_product_id: "p3", secondary_product_id: "p4" }],
  transactions: TX,
  transaction_items: TX.flatMap((t) => t.items.map((i, n) => ({ id: `${t.id}-${n}`, ...i, tx: t }))),
  branch_request_items: [
    { id: "q1", product_id: "p1", requested_qty: 5, approved_qty: 4, status: "approved", source_location_id: "w1", product: brief("p1"), request: { to_location_id: "b1", purpose: "restock", created_at: ago(60), warehouse_decided_at: ago(3) } },
    { id: "q2", product_id: "p2", requested_qty: 2, approved_qty: null, status: "requested", source_location_id: "b2", product: brief("p2"), request: { to_location_id: "w2", purpose: "sale", created_at: ago(1), warehouse_decided_at: null } },
  ],
  stock_transfer_items: [{ id: "x1", product_id: "p3", qty: 1, status: "pending", product: brief("p3"), transfer: { from_location_id: "b1", to_location_id: "b2", created_at: ago(1) } }],
  incoming_batches: [{ id: "i1", origin: "chinese", status: "open", created_at: ago(5) }, { id: "i2", origin: "uzbek", status: "closed", created_at: ago(50) }],
  incoming_batch_items: [
    { id: "a", batch_id: "i1", product_name: P[0].name, sku: "3218", quantity: 6, sent_quantity: 10, status: "approved", split_from: null },
    { id: "b", batch_id: "i1", product_name: P[0].name, sku: "3218", quantity: 4, status: "sent", split_from: "a" },
    { id: "c", batch_id: "i1", product_name: P[1].name, sku: "7902-6", quantity: 3, sent_quantity: 3, status: "rejected", rejection_code: "not_arrived", split_from: null },
    { id: "d", batch_id: "i1", product_name: "Draft thing", sku: "D1", quantity: 9, status: "draft", split_from: null },
  ],
  stock_movements: many, users_list: [{ user_id: "u1", name: "Sardor" }],
  inventory_corrections: [
    { id: "c1", location_id: "b1", product_id: "p1", requested_at: ago(1), current_quantity: 5, reported_quantity: 2, status: "pending", product: brief("p1"), requester: { name: "Sardor" } },
    { id: "c2", location_id: "b2", product_id: "p1", requested_at: ago(2), current_quantity: 1, reported_quantity: 3, status: "approved", product: brief("p1"), requester: { name: "Other" } },
  ],
};
const WRITES = [];
const at = (row, path) => path.split(".").reduce((o, k) => o?.[k], row);
const db = {
  rpc: async (name) => (assert.equal(name, "fn_set_incoming_held"), { data: [{ product_id: "p4", qty: 2 }], error: null }),
  from(table) {
    if (!DB[table]) throw new Error(`unknown table ${table}`);
    let rows = DB[table], range = [0, 999];
    const keep = (fn) => (rows = rows.filter(fn), q);
    const q = {
      select: () => q, eq: (c, v) => keep((r) => at(r, c) === v), in: (c, v) => keep((r) => v.includes(at(r, c))), gt: (c, v) => keep((r) => at(r, c) > v),
      gte: (c, v) => keep((r) => at(r, c) >= v), lt: (c, v) => keep((r) => at(r, c) < v),
      order: (c, o) => (rows = [...rows].sort((a, b) => (at(a, c) < at(b, c) ? -1 : 1) * (o?.ascending === false ? -1 : 1)), q),
      limit: (n) => (range = [0, n - 1], q), range: (a, b) => (range = [a, Math.min(b, a + 999)], q),
      then: (ok, no) => Promise.resolve({ data: rows.slice(range[0], range[1] + 1), error: null }).then(ok, no),
    };
    for (const w of ["insert", "update", "delete", "upsert"]) q[w] = () => { WRITES.push(w); return q; };
    return q;
  },
};
const places = [{ id: "w1", name: "Ombor 1", kind: "warehouse" }, { id: "w2", name: "Ombor 2", kind: "warehouse" }, { id: "b1", name: "Filial 1", kind: "branch" }, { id: "b2", name: "Filial 2", kind: "branch" }];
const who = (role, own) => ({ role, own, db, places, categories: ["Смесители", "Тумба", "Раковина", "Ойна", "Кран"] });
const owner = who("owner", null), b1 = who("branch", ["b1"]), w1 = who("warehouse", ["w1"]), houses = who("warehouse", ["w1", "w2"]);
const from = ymd(3), to = ymd(0);
let n = 0; const ok = async (name, fn) => { await fn(); n++; console.log("ok -", name); };
const names = (r) => r.rows.map((x) => x.sku);

await ok("products are found in both scripts, by parts of words, by SKU", async () => {
  const find = (...s) => matchProducts(P, s).map((p) => p.id).join();
  assert.equal(find("smes"), "p1,p2"); assert.equal(find("смес black"), "p1"); assert.equal(find("kuh smes"), "p1");
  assert.equal(find("oq mramor"), "p3"); assert.equal(find("7902-6"), "p2"); assert.equal(find("7902"), "p2"); assert.equal(find("oyna"), "p5"); assert.equal(find("xyz"), ""); assert.equal(find("rak smes", "kuh smes"), "p1,p2");
  assert.equal(find("RAKOVINA"), "p4");
});
await ok("stock: totals, places, free pairs, prices per role", async () => {
  const r = await lookup(owner, "stock", { search: ["смес"] });
  assert.deepEqual([r.products_found, r.units_available, r.value_usd_at_sale_price], [2, 16, 10 * 40 + 6 * 45]);
  assert.deepEqual(r.rows[0].available_by_location, { "Ombor 1": 8, "Filial 1": 2 }); assert.deepEqual(r.rows[0].on_loan_from, { "Filial 1": 3 }); assert.equal(r.rows[0].cost_price_usd, 20);
  assert.equal((await lookup(owner, "stock", { search: ["810-80"] })).rows[0].free_as_pair_in_warehouses, 7 - 4 - 2);
  const b = (await lookup(b1, "stock", { search: ["3218"] })).rows[0];
  assert.deepEqual([b.sale_price_usd, b.cost_price_usd, b.on_the_way_to, b.on_loan_from], [40, undefined, undefined, { "Filial 1": 3 }]);
  assert.equal(r.total, "16 units in stock at all warehouses and branches together, 2 different products"); assert.equal((await lookup(owner, "stock", { level: "out", location: "Filial 1" })).total, "4 products are out of stock at Filial 1");
  assert.equal((await lookup(b1, "stock", { search: ["3218"] }))["units_at_Filial 1_the_users_own_location"], 2);
  assert.match((await lookup(b1, "stock", {})).cost_price, /only the owner/); assert.equal((await lookup(owner, "stock", {})).cost_price, undefined);
  const w = JSON.stringify(await lookup(w1, "stock", {})); assert.ok(!/usd/.test(w));
});
await ok("stock: low and out at a location, by category and location", async () => {
  assert.deepEqual(names(await lookup(b1, "stock", { location: "Filial 1", level: "low" })), ["3218"]);
  const o = await lookup(b1, "stock", { location: "Filial 1", level: "out" }); assert.deepEqual([o.products_found, o.of_them_in_stock_at_other_locations, o.in_stock_nowhere, o.rows.at(-1).sku], [4, 3, 1, "90*75SA02"]);
  assert.deepEqual(names(await lookup(b1, "stock", { location: "Filial 1", level: "out", also_in_stock_at: "ALL WAREHOUSES" })).sort(), ["1801-80WM", "810-80"]);
  for (const same of ["Filial 1", "ALL BRANCHES"]) assert.ok((await lookup(b1, "stock", { location: "Filial 1", level: "out", also_in_stock_at: same })).products_found <= 4); assert.equal((await lookup(b1, "stock", { location: "Filial 1", level: "out", also_in_stock_at: "Filial 1" })).products_found, 4);
  assert.deepEqual((await lookup(w1, "missing_here", { not_in: "Ombor 2", but_in: "Filial 1", search: ["3218"] })).rows[0].available_by_location, { "Filial 1": 2 }); // not what Ombor 1 has
  const miss = await lookup(w1, "missing_here", { not_in: "Filial 1", but_in: "ALL WAREHOUSES" }); assert.deepEqual(names(miss).sort(), ["1801-80WM", "810-80"]); assert.match(miss.total, /^2 products are out of stock at Filial 1 but in stock at Ombor 1/); assert.match((await lookup(owner, "missing_here", { not_in: "Filial 1" })).error, /needed/);
  assert.equal(matchProducts([{ id: 1, name: "Сочиқ M1C Chrome", sku: "1-1" }, { id: 2, name: "Вешалка Chrome", sku: "2-1" }], ["sochiq ilgich chrome"])[0].id, 1);
  assert.deepEqual(names(await lookup(owner, "stock", { level: "no_price" })), ["90*75SA02"]); assert.equal((await lookup(owner, "stock", {})).products_in_stock, 4);
  assert.equal((await lookup(owner, "stock", { categories: ["Тумба", "Раковина"] })).units_available, 11); assert.equal((await lookup(owner, "stock", { categories: ["Смесители"], search: ["black"] })).units_available, 10);
  assert.deepEqual((await lookup(owner, "stock", { group_by: "location" })).rows.map((r) => [r.location, r.units]), [["Ombor 1", 18], ["Filial 2", 6], ["Filial 1", 2], ["Ombor 2", 1]]);
  assert.deepEqual((await lookup(owner, "stock", { group_by: "category", location: "ALL WAREHOUSES" })).rows.map((r) => [r.category, r.units]), [["Смесители", 8], ["Раковина", 7], ["Тумба", 4], ["Ойна", 0]]);
});
await ok("sales: totals, returns apart, drafts out, period ends included", async () => {
  const r = await lookup(owner, "sales", { from, to, group_by: "location" });
  assert.deepEqual(r.total, { sales: 2, units_sold: 14, revenue_usd: 13 * 40 + 265, units_returned: 1, returned_value_usd: 40 });
  assert.deepEqual(r.rows.map((x) => [x.location, x.units_sold]), [["Filial 2", 10], ["Filial 1", 4]]);
  assert.deepEqual(names(await lookup(owner, "sales", { from, to, group_by: "product", sort: "least" })), ["1801-80WM", "3218"]);
  assert.equal((await lookup(owner, "sales", { from: ymd(1), to: ymd(1), group_by: "day" })).rows[0].day, ymd(1));
  assert.equal((await lookup(owner, "sales", { from: ymd(60), to, group_by: "total", categories: ["Смесители"] })).total.units_sold, 17);
  assert.deepEqual(names(await lookup(owner, "sales", { from, to, group_by: "not_sold" })), ["810-80", "7902-6"]);
});
await ok("loans: parts together, returned and paid apart, late", async () => {
  const r = await lookup(owner, "loans", { state: "open" });
  assert.deepEqual([r.loans, r.overdue, r.units_left, r.left_value_usd], [2, 1, 2 + 2 + 1, 2 * 40 + 2 * 45 + 265]);
  assert.deepEqual([r.rows[0].customer, r.rows[0].phone, r.rows[0].days_late], ["Алишер", "901112233", 7]);
  assert.deepEqual(r.rows[0].goods[0], { name: P[0].name, sku: "3218", taken: 5, returned: 2, paid: 1, left: 2 });
  assert.equal((await lookup(owner, "loans", { state: "open", customer: "alisher" })).loans, 1); assert.equal((await lookup(owner, "loans", { state: "open", search: ["тумба"] })).rows[0].customer, "Secret");
  assert.equal((await lookup(owner, "loans", { state: "closed" })).loans, 0);
  assert.deepEqual([r.by_customer[0].customer, r.by_customer[0].left_value_usd, r.customers], ["Secret", 265, 2]);
  const keep = DB.transactions; DB.transactions = [T("z1", "loan", "b1", 50, [["p1", 1]], { borrower_name: "Nuriddin" }), T("z2", "loan_return", "b1", 2, [["p1", 1]], { parent_tx_id: "z1" }), T("z3", "loan", "b1", 3, [["p1", 1]], { borrower_name: "Nuriddin." }), T("z4", "loan", "b2", 3, [["p2", 2]], { borrower_name: "nuriddin " })];
  const o = await lookup(owner, "loans", { state: "open" }); assert.deepEqual([o.loans, o.by_customer.length, o.by_customer[0].loans, o.by_customer[0].left_value_usd], [2, 1, 2, 130]); // one name written three ways
  const c = await lookup(owner, "loans", { state: "closed", from, to }); assert.deepEqual([c.loans, c.rows[0].closed], [1, ymd(2)]); // closed in these days, given long before
  DB.transactions = keep;
});
await ok("requests and transfers: on the way, waiting, direction", async () => {
  const r = await lookup(owner, "requests", { state: "on_the_way" });
  assert.deepEqual([r.lines, r.units, r.waiting_over_2_days, r.rows[0].from, r.rows[0].to, r.rows[0].qty, r.rows[0].days_waiting], [2, 5, 1, "Ombor 1", "Filial 1", 4, 3]);
  assert.equal((await lookup(b1, "requests", { state: "on_the_way", direction: "from_it" })).rows[0].type, "transfer");
  const mix = await lookup(b1, "requests", { state: "on_the_way" }); assert.deepEqual([mix.units, mix.rows_total, mix["goods coming to Filial 1"].units, mix["goods leaving Filial 1"].units, mix.rows.length, mix.by_route], [undefined, undefined, 4, 1, 2, undefined]); // both directions: no common total
  assert.equal((await lookup(b1, "requests", { state: "waiting_for_answer" }))["goods coming to Filial 1"].units, 0); assert.equal((await lookup(houses, "requests", { state: "waiting_for_answer" })).rows[0].type, "request for a sale");
  assert.equal((await lookup(owner, "requests", { state: "on_the_way", from: ymd(1), to })).lines, 2); // open ones are never cut by dates
  assert.equal((await lookup(owner, "requests", { state: "on_the_way", min_days: 2 })).lines, 1);
  const asked = await lookup(owner, "requests", { state: "any", kind: "request", from: ymd(90), to, location: "Filial 1", direction: "to_it", other_location: "Ombor 1" }); const sentBy = asked["Filial 1 asked others (requests Filial 1 made)"]; for (const direction of ["from_it", "both"]) assert.deepEqual((await lookup(owner, "requests", { state: "any", kind: "request", from: ymd(90), to, location: "Filial 1", direction, other_location: "Ombor 1" }))["Filial 1 asked others (requests Filial 1 made)"], sentBy); // the AI's choice of direction changes no number
  assert.deepEqual([sentBy.requests_or_transfers, sentBy.lines, sentBy.units_asked, sentBy.by_status], [1, undefined, 5, { "approved, on the way": { requests_or_transfers: 1, units: 4 } }]); assert.equal(asked.summary[0], "Filial 1 asked others for: 5 pieces in 1 requests (Ombor 1 5)"); assert.equal(asked.summary[1], "Others asked Filial 1 for: 0 pieces in 0 requests"); assert.deepEqual(sentBy.with_each_location, { "Ombor 1": { requests_or_transfers: 1, units_asked: 5 } });
  assert.equal((await lookup(owner, "requests", { state: "any", kind: "request", from: ymd(90), to, location: "Filial 1", direction: "to_it", other_location: "Ombor 2" }))["Filial 1 asked others (requests Filial 1 made)"].units_asked, 0);
  assert.equal((await lookup(owner, "requests", { state: "any" })).lines, 2); // the one asked 60 days ago is older than the default 30
});
await ok("two own warehouses: together, what they move between themselves is apart", async () => {
  const keep = DB.stock_transfer_items;
  DB.stock_transfer_items = [...keep, { id: "x2", product_id: "p1", qty: 7, status: "pending", product: brief("p1"), transfer: { from_location_id: "w1", to_location_id: "w2", created_at: ago(1) } }];
  for (const kind of ["both", "transfer"]) { // "goods we sent" are approved requests too
    const r = await lookup(houses, "requests", { state: "on_the_way", kind });
    assert.deepEqual(r.summary.slice(1), ["Others asked Ombor 1 and Ombor 2 for: 5 pieces in 1 requests (Filial 1 5)", "Goods coming to Ombor 1 and Ombor 2: 0 pieces, 0 of them in 0 requests and 0 in 0 transfers",
      "Goods leaving Ombor 1 and Ombor 2: 4 pieces, 4 of them in 1 requests and 0 in 0 transfers (Filial 1 4)", "Moved only between Ombor 1 and Ombor 2 themselves, not counted above: 7 pieces, 0 of them in 0 requests and 7 in 1 transfers (Ombor 2 7)"]);
    assert.equal(r.rows.length, 2);
  }
  const one = (await lookup(houses, "requests", { state: "on_the_way", location: "Ombor 1" })).summary; assert.match(one[3], /^Goods leaving Ombor 1: 4 pieces/); assert.match(one[4], /themselves.*: 7 pieces/); // one at a time: the same sums
  assert.match((await lookup(houses, "requests", { state: "on_the_way", location: "Ombor 1", other_location: "Ombor 2" })).summary[3], /^Goods leaving Ombor 1: 7 pieces/);
  assert.match((await lookup(w1, "requests", { state: "on_the_way" })).summary[3], /^Goods leaving Ombor 1: 11 pieces/); // somebody else's warehouse
  const o = await lookup(owner, "requests", { state: "on_the_way" }); assert.deepEqual([o.of_them_requests.units, o.of_them_transfers.units], [4, 8]);
  DB.stock_transfer_items = keep;
  assert.match((await lookup(houses, "stock", { location: "Ombor 1 + Ombor 2", search: ["3218"] })).total, /^8 units in stock only at Ombor 1 and Ombor 2,/);
  const gives = (w) => JSON.stringify(lookupsFor(w)).includes("Ombor 1 + Ombor 2"); assert.deepEqual([gives(houses), gives(w1), gives(b1), gives(owner)], [true, false, false, false]);
});
await ok("accessories don't count as the thing itself", async () => {
  const all = ["Унитаз с бачком", "Унитаз smart", "Щётка для унитаза", "Инсталляция (часть унитаз подвесной)", "Раковина с тумбой"];
  const w = { ...owner, categories: all }; const keep = DB.products;
  DB.products = [{ ...P[0], category: { name: all[0] } }, { ...P[1], category: { name: all[2] } }];
  const r = await lookup(w, "stock", { categories: all }); assert.equal(r.products_found, 1); assert.match(r.not_counted, /^Щётка для унитаза, Инсталляция/);
  const own = await lookup(w, "stock", { categories: [all[2]] }); assert.equal(own.products_found, 1); assert.equal(own.not_counted, undefined); // asked for alone
  DB.products = keep;
});
await ok("incoming: parts together, drafts only for the owner", async () => {
  const r = await lookup(owner, "incoming", { state: "open" });
  assert.deepEqual(r.batches[0], { batch: `chinese ${ymd(5)}`, origin: "chinese", status: "open", created: ymd(5), products: 3, sent: 13, arrived: 6, waiting: 4, not_arrived: 3, draft: 9 });
  assert.deepEqual([r.rows[0].sent, r.rows[0].arrived, r.rows[0].waiting], [10, 6, 4]);
  assert.deepEqual([r.not_here_yet, r.did_not_come], [{ products: 1, units: 4 }, { products: 1, units: 3 }]); assert.deepEqual(names(await lookup(owner, "incoming", { state: "open", only_missing: true })), ["3218", "7902-6"]);
  assert.ok(!JSON.stringify(await lookup(w1, "incoming", { state: "open" })).includes("Draft thing"));
});
await ok("history of a product: every line counted past 1000, newest first, one product", async () => {
  const r = await lookup(b1, "product_history", { search: ["3218"] });
  assert.deepEqual([r.changes, r.rows.length, r.rows_total, r.rows[0].left, r.rows[0].who, r.now[0].available], [2500, 40, 2500, 0, "Sardor", 2]);
  assert.equal((await lookup(b1, "product_history", { search: ["смес"] })).several_products_match, 2); const every = await lookup(owner, "product_history", { search: ["3218"] }); assert.deepEqual([every.now.length, every.changes, every.rows[0].location], [4, 2500, "Filial 1"]);
});
await ok("corrections and what to order", async () => {
  const c = await lookup(owner, "corrections", { state: "any" }); assert.deepEqual([c.corrections, c.waiting_for_the_owner, c.rows[0].difference, c.by_status.approved], [2, 1, -3, { lines: 1, units: 2 }]);
  const r = await lookup(owner, "restock", {}); assert.deepEqual(r.rows.map((x) => [x.sku, x.in_stock, x.expected_next_month, x.order]), []); // 13 × 0.5 = 7, and 10 are there
  const keep = DB.product_list; DB.product_list = [S("p1", "w1", 2), S("p2", "b1", 9)];
  const s = await lookup(owner, "restock", {}); assert.deepEqual([s.rows[0].expected_next_month, s.rows[0].order, s.cost_usd], [7, 5, 100]);
  P[0].price = 1; const u = await lookup(owner, "restock", {}); assert.deepEqual([u.cost_usd, u.rows[0].cost_price_usd], [undefined, "not set"]); P[0].price = 20; DB.product_list = keep;
  const more = Array.from({ length: 60 }, (_, i) => ({ id: `z${i}`, name: `Кран ${i}`, sku: `K${i}`, price: 2, sale_price: 5, category: { name: "Кран" } })); P.push(...more); DB.product_list = [...keep, S("z1", "w1", 7)];
  const k = await lookup(owner, "stock", { categories: ["Кран"] }); assert.equal((await lookup(owner, "stock", { categories: ["Кран"], level: "out" })).more_after_the_first_10_rows, 49); assert.deepEqual([k.products_found, k.products_in_stock, k.products_with_none_left, k.rows_total], [60, 1, 59, 1]); // a long list shows only what is there
  P.splice(-60); DB.product_list = keep;
});
await ok("a branch never gets another location's documents", async () => {
  for (const [name, args] of [["sales", { from: ymd(90), to, group_by: "location" }], ["loans", { state: "any" }], ["corrections", { state: "any" }]]) {
    for (const extra of [{}, { location: "Filial 2" }, { location: "ALL BRANCHES" }, { location: "b2" }]) {
      const text = JSON.stringify(await lookup(b1, name, { ...args, ...extra }));
      assert.ok(!/Secret|Other|"Filial 2"/.test(text.replace(/"error":"[^"]*"/, "")), `${name} ${JSON.stringify(extra)}: ${text}`);
    }
    if (name !== "corrections") assert.match((await lookup(w1, name, args)).error, /role/);
  }
  assert.match((await lookup(b1, "sales", { from, to, group_by: "total", location: "Filial 2" })).error, /own location: Filial 1/);
  assert.match((await lookup(b1, "product_history", { search: ["3218"], location: "Filial 2" })).error, /own location/);
  assert.equal((await lookup(b1, "sales", { from, to, group_by: "total" })).total.units_sold, 4);
  assert.match((await lookup(b1, "restock", {})).error, /role/); assert.match((await lookup(b1, "incoming", { state: "any" })).error, /role/);
  const nobody = who("branch", []); // a branch role without a location
  assert.equal((await lookup(nobody, "sales", { from, to, group_by: "total" })).total.units_sold, 0); assert.equal((await lookup(nobody, "loans", { state: "any" })).loans, 0); assert.deepEqual((await lookup(nobody, "requests", { state: "on_the_way" })).rows, []);
});
await ok("wrong input comes back as a message, nothing is ever written", async () => {
  assert.match((await lookup(owner, "sales", { from: "yesterday", to, group_by: "total" })).error, /YYYY/); assert.match((await lookup(owner, "stock", { location: "Mars" })).error, /there are/);
  assert.equal((await lookup(owner, "stock", { search: ["nothing"] })).found, 0); assert.match((await lookup(owner, "constructor", {})).error, /role/); assert.ok((await lookup(owner, "stock", null)).products_found);
  assert.match((await lookup(owner, "stock", { categories: ["Тумба", "Mars"] })).error, /no such category: Mars\./);
  assert.ok((JSON.stringify(lookupsFor({ ...owner, categories: Array.from({ length: 60 }, (_, i) => `Kind ${i}`) })).match(/Kind \d/g) ?? []).length === 0); // 54 names in every lookup: Gemini refused the whole request
  assert.deepEqual(WRITES, []);
  for (const w of [owner, b1, w1]) for (const l of lookupsFor(w)) assert.ok(l.name && l.description && l.parameters.type === "OBJECT");
});
console.log(`${n} data checks passed`);
