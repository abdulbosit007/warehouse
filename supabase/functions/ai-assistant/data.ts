// deno-lint-ignore-file no-explicit-any
// Read-only lookups for ai-assistant: the AI chooses one and its filters, this file reads
// the numbers the way the app's screens do. Nothing here writes.
//   * db is signed in as the user, so the database's own rules apply too.
//   * Which locations a user may see comes from their account (who.own), never from the
//     AI or the question: the database lets any approved user read every location.
//   * Cost prices only for the owner, sale prices for the owner and branches, as on screen.

export type Who = {
  role: "owner" | "warehouse" | "branch";
  db: any;
  places: { id: string; name: string; kind: string }[]; // every location
  own: string[] | null; // ids this user may see documents of; null = all (owner)
  categories: string[];
};
type Args = Record<string, any>;
type Row = Record<string, any>;

const MAX_ROWS = 40; // rows given to the AI; totals are always of everything found
const PAGE = 1000; // the database's limit per request
const DAY = 86_400_000;
const TASHKENT = 5 * 3600_000;

/* ───────────────────────────── small helpers ───────────────────────────── */

const num = (v: unknown) => Number(v) || 0;
// 0 and 1 are what the owner types when the cost isn't known yet
const costOf = (p: Row) => ([0, 1].includes(num(p.price)) ? null : num(p.price));
const round = (v: number) => Math.round(v * 100) / 100;
/** YYYY-MM-DD in Tashkent */
export const day = (t: string | number | Date) => new Date(new Date(t).getTime() + TASHKENT).toISOString().slice(0, 10);
const time = (t: string) => new Date(new Date(t).getTime() + TASHKENT).toISOString().slice(0, 16).replace("T", " ");

/** An error the AI reads and can correct (a wrong date, an unknown name) */
class Ask extends Error {}

const must = ({ data, error }: any) => {
  if (error) throw new Error(error.message);
  return data ?? [];
};

/** Every row of a query, past the 1000-row limit */
async function all(query: () => any, orderBy = "id"): Promise<Row[]> {
  const page = async (n: number) => must(await query().order(orderBy, { ascending: true }).range(n * PAGE, (n + 1) * PAGE - 1));
  const rows: Row[] = await page(0);
  for (let n = 1; rows.length === n * PAGE; n += 4) {
    for (const more of await Promise.all([n, n + 1, n + 2, n + 3].map(page))) rows.push(...more);
  }
  return rows;
}

async function byIds(ids: string[], query: (part: string[]) => any, size = 100): Promise<Row[]> {
  const list = [...new Set(ids)].filter(Boolean);
  const parts = [];
  for (let i = 0; i < list.length; i += size) parts.push(list.slice(i, i + size));
  return (await Promise.all(parts.map((p) => all(() => query(p))))).flat();
}

/** from / to (Tashkent days, both included) → times in the database */
function period(a: Args, needed = true) {
  const ok = (s: unknown) => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s));
  if (!a.from && !a.to && !needed) return null;
  if (!ok(a.from) || !ok(a.to)) throw new Ask("from and to are needed as YYYY-MM-DD");
  if (a.from > a.to) throw new Ask("from is after to");
  const start = new Date(a.from + "T00:00:00+05:00");
  return { start: start.toISOString(), end: new Date(new Date(a.to + "T00:00:00+05:00").getTime() + DAY).toISOString() };
}

const inPeriod = (t: string, p: { start: string; end: string } | null) =>
  !p || (new Date(t) >= new Date(p.start) && new Date(t) < new Date(p.end));

/* ───────────────────────── finding what was named ───────────────────────── */

// Names mix Russian and Uzbek, in both scripts, often shortened ("Рак смес"), so both
// sides become plain Latin letters before they are compared.
const LETTERS: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", қ: "q",
  л: "l", м: "m", н: "n", о: "o", ў: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ҳ: "h", ц: "ts",
  ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", x: "h",
};
export const plain = (s: unknown) =>
  String(s ?? "").toLowerCase().replace(/[‘’ʻʼ'`]/g, "").replace(/./gu, (c) => LETTERS[c] ?? c);
// "sochiq ilgich" (towel holder): in the names it is only "сочиқ"
const words = (s: unknown) => plain(s).replace(/\bsochiq ilgich\w*/g, "sochiq").split(/[^a-z0-9]+/).filter(Boolean);

/** Products where every word of one of the searches starts a word of the name or SKU */
export function matchProducts(products: Row[], searches: string[]): Row[] {
  const wanted = searches.map((s) => ({ text: plain(s).trim(), words: words(s) })).filter((w) => w.words.length);
  if (!wanted.length) return products;
  // a whole SKU typed: only that product
  const exact = products.filter((p) => wanted.some((w) => plain(p.sku).trim() === w.text));
  if (exact.length) return exact;
  return products.filter((p) => {
    const has = words(`${p.name} ${p.sku}`);
    return wanted.some((w) => w.words.every((x) => has.some((h) => h.startsWith(x))));
  });
}

async function findProducts(who: Who, a: Args): Promise<Row[]> {
  const rows = await all(() =>
    who.db.from("products").select("id, name, sku, price, sale_price, category:category_id ( name )"));
  const searches = (Array.isArray(a.search) ? a.search : [a.search]).filter((s: unknown) => typeof s === "string" && s.trim());
  let found = rows.map((p) => ({ ...p, category: p.category?.name ?? "—" })) as Row[];
  if (a.categories?.length) {
    const cats = a.categories.map((c: string) => plain(c).trim());
    const known = who.categories.map((c) => plain(c).trim());
    const wrong = a.categories.filter((_: string, i: number) => !known.includes(cats[i]));
    if (wrong.length) throw new Ask(`no such category: ${wrong.join(", ")}. Copy the names from CATEGORIES`);
    found = found.filter((p) => cats.includes(plain(p.category).trim()));
  }
  return searches.length ? matchProducts(found, searches) : found;
}

const ALL_BRANCHES = "ALL BRANCHES";
const ALL_WAREHOUSES = "ALL WAREHOUSES";
/** A user with several own locations: one name for them together ("SU + Ombor"). "All our
 *  locations" was taken for every location of the company. */
export const together = (who: Who) =>
  who.own && who.own.length > 1 ? who.places.filter((p) => who.own!.includes(p.id)).map((p) => p.name).join(" + ") : "";

/** The locations meant by `name`. open = stock, which every user may see everywhere. */
function pickPlaces(who: Who, name: unknown, open = false) {
  const allowed = open || !who.own ? who.places : who.places.filter((p) => who.own!.includes(p.id));
  if (!name) return allowed;
  const picked = name === ALL_BRANCHES ? who.places.filter((p) => p.kind === "branch")
    : name === ALL_WAREHOUSES ? who.places.filter((p) => p.kind === "warehouse")
    : together(who) && name === together(who) ? who.places.filter((p) => who.own!.includes(p.id))
    : who.places.filter((p) => plain(p.name).trim() === plain(name).trim());
  if (!picked.length) throw new Ask(`no such location; there are: ${allowed.map((p) => p.name).join(", ")}`);
  const mine = picked.filter((p) => allowed.includes(p));
  if (!mine.length) throw new Ask(`this user may only see their own location: ${allowed.map((p) => p.name).join(", ") || "none"}`);
  return mine;
}

/** Cuts a list for the AI, with the length of the whole list: it counts badly itself */
const cut = (rows: Row[]) => ({
  rows_total: rows.length,
  ...(rows.length > 10 && { more_after_the_first_10_rows: rows.length - 10 }),
  rows: rows.slice(0, MAX_ROWS),
});

/** { status: { lines, units } } of a whole list */
function byStatus(rows: Row[], units: (r: Row) => number) {
  const out: Record<string, { lines: number; units: number }> = {};
  for (const r of rows) {
    const s = (out[r.status] ??= { lines: 0, units: 0 });
    s.lines++;
    s.units += units(r);
  }
  return out;
}

const NOT_FOUND = { found: 0, note: "No product matches. Try other words or a shorter SKU, or tell the user nothing was found." };

/* ──────────────────────────────── stock ──────────────────────────────── */

// Pair products (washbasins for cabinets): free = in the warehouses, minus what the main
// products there need, minus what is held for main products on the way (lib/productSets.js)
async function freePairs(who: Who, ids: string[]) {
  const [links, held] = await Promise.all([
    all(() => who.db.from("product_links").select("id, main_product_id, secondary_product_id")),
    who.db.rpc("fn_set_incoming_held").then(must),
  ]);
  const heldOf = new Map(held.map((h: Row) => [h.product_id, num(h.qty)]));
  const pairs = ids.filter((id) => heldOf.has(id) || links.some((l) => l.secondary_product_id === id));
  if (!pairs.length) return new Map<string, number>();
  const mains = links.filter((l) => pairs.includes(l.secondary_product_id));
  const houses = who.places.filter((p) => p.kind === "warehouse").map((p) => p.id);
  const stock = await byIds([...pairs, ...mains.map((l) => l.main_product_id)], (part) =>
    who.db.from("product_list").select("id, product_id, quantity").eq("status", "available").in("location_id", houses).in("product_id", part));
  const inHouses = new Map<string, number>();
  for (const r of stock) inHouses.set(r.product_id, (inHouses.get(r.product_id) ?? 0) + num(r.quantity));
  return new Map(pairs.map((id) => [id, (inHouses.get(id) ?? 0) - num(heldOf.get(id)) -
    mains.filter((l) => l.secondary_product_id === id).reduce((s, l) => s + (inHouses.get(l.main_product_id) ?? 0), 0)]));
}

async function stock(who: Who, a: Args) {
  const places = pickPlaces(who, a.location, true);
  const products = await findProducts(who, a);
  if (!products.length) return NOT_FOUND;
  const ids = products.map((p) => p.id);
  const read = (part?: string[]) => {
    const q = who.db.from("product_list").select("id, product_id, location_id, quantity, status").gt("quantity", 0);
    return part ? q.in("product_id", part) : q;
  };
  const rows = ids.length <= 200 ? await byIds(ids, read) : await all(() => read());
  const nameOf = new Map(who.places.map((p) => [p.id, p.name]));
  const here = new Set(places.map((p) => p.id));
  const price = who.role !== "warehouse";

  const list = new Map<string, Row>(products.map((p) => [p.id, { p, here: 0, all: 0, at: {}, in_transit: {}, loaned: {} }]));
  const perPlace = new Map<string, Row>();
  for (const r of rows) {
    const line = list.get(r.product_id);
    const name = nameOf.get(r.location_id);
    if (!line || !name) continue;
    const qty = num(r.quantity);
    if (r.status === "available") {
      line.at[name] = (line.at[name] ?? 0) + qty;
      line.all += qty;
      if (!here.has(r.location_id)) continue;
      line.here += qty;
      const sum = perPlace.get(name) ?? { location: name, units: 0, value: 0 };
      sum.units += qty;
      sum.value += qty * num(line.p.sale_price);
      perPlace.set(name, sum);
    } else if (here.has(r.location_id) && (!who.own || who.own.includes(r.location_id))) {
      const bucket = line[r.status]; // in_transit, loaned: only of locations this user sees
      if (bucket) bucket[name] = (bucket[name] ?? 0) + qty;
    }
  }

  const low = who.role === "branch" ? 5 : 10; // as on the home pages
  let lines = [...list.values()];
  if (a.level === "low") lines = lines.filter((l) => l.here > 0 && l.here <= low);
  if (a.level === "out") lines = lines.filter((l) => l.here === 0);
  if (a.level === "no_price" && price) lines = lines.filter((l) => num(l.p.sale_price) <= 1); // as the filter on the owner's home page
  // the AI sometimes gives the chosen location itself again: with "out" nothing would be left
  const there = a.also_in_stock_at ? pickPlaces(who, a.also_in_stock_at, true).filter((p) => !a.location || !here.has(p.id)).map((p) => p.name) : [];
  if (there.length) lines = lines.filter((l) => there.some((name) => l.at[name] > 0));
  if (there.length) { // only what these have: the AI gave the sum of all locations as theirs
    for (const l of lines) {
      l.at = Object.fromEntries(Object.entries(l.at).filter(([name]) => there.includes(name)));
      l.all = (Object.values(l.at) as number[]).reduce((s, q) => s + q, 0);
    }
  }
  const units = lines.reduce((s, l) => s + l.here, 0);
  const value = round(lines.reduce((s, l) => s + l.here * num(l.p.sale_price), 0));
  const inStock = lines.filter((l) => l.here > 0).length;
  const where = a.location ? `only at ${places.map((p) => p.name).join(" and ")}` : "at all warehouses and branches together";
  const head = {
    total: a.level === "out" ? `${lines.length} products are out of stock at ${places.map((p) => p.name).join(", ")}${there.length ? ` but in stock at ${there.join(" or ")}` : ""}` : a.level === "low" ? `${lines.length} products are running low ${where}, ${units} units` : `${units} units in stock ${where}, ${inStock} different products`,
    locations: a.location ? places.map((p) => p.name) : "all",
    products_found: lines.length,
    ...(!["low", "out"].includes(a.level) && { products_in_stock: inStock, products_with_none_left: lines.length - inStock }),
    units_available: units,
    ...(who.own && !a.location && Object.fromEntries(who.places.filter((p) => who.own!.includes(p.id)) // "we have" is often asked without naming the location
      .map((p) => [`units_at_${p.name}_the_users_own_location`, lines.reduce((s, l) => s + (l.at[p.name] ?? 0), 0)]))),
    ...(who.role !== "owner" && { cost_price: "only the owner can see it" }),
    ...(!price && { sale_price: "warehouses do not see prices" }),
    ...(price && { value_usd_at_sale_price: value }),
    ...(a.level === "low" && { low_means: `1 to ${low} units` }),
  };

  if (a.group_by === "location") {
    return { ...head, rows: [...perPlace.values()].sort((x, y) => y.units - x.units)
      .map((r) => ({ location: r.location, units: r.units, ...(price && { value_usd: round(r.value) }) })) };
  }
  if (a.group_by === "category") {
    const cats = new Map<string, Row>();
    for (const l of lines) {
      const c = cats.get(l.p.category) ?? { category: l.p.category, products: 0, units: 0, value: 0 };
      c.products++;
      c.units += l.here;
      c.value += l.here * num(l.p.sale_price);
      cats.set(l.p.category, c);
    }
    return { ...head, ...cut([...cats.values()].sort((x, y) => y.units - x.units)
      .map(({ value: v, ...c }) => ({ ...c, ...(price && { value_usd: round(v) }) }))) };
  }

  // out of stock here: first what other locations still have
  lines.sort((x, y) => a.level === "out" ? y.all - x.all
    : a.level === "low" || a.sort === "least" ? x.here - y.here
    : y.here - x.here);
  // a long list: only what is there
  const none = lines.filter((l) => l.here === 0).length;
  const empty = a.level !== "out" && a.level !== "no_price" && lines.length > 10 && none < lines.length;
  if (empty) lines = lines.filter((l) => l.here > 0);
  const shown = lines.slice(0, MAX_ROWS);
  const free = await freePairs(who, shown.map((l) => l.p.id));
  return {
    ...head,
    ...(a.level === "out" && { of_them_in_stock_at_other_locations: lines.filter((l) => l.all > 0).length, in_stock_nowhere: lines.filter((l) => l.all === 0).length }),
    ...cut(lines.map((l) => ({
      name: l.p.name, sku: l.p.sku, category: l.p.category,
      ...((a.level !== "out" || !l.all) && { available: l.here }),
      ...(l.all > 0 && { available_by_location: l.at }),
      ...(Object.keys(l.in_transit).length && { on_the_way_to: l.in_transit }),
      ...(Object.keys(l.loaned).length && { on_loan_from: l.loaned }),
      ...(free.has(l.p.id) && { free_as_pair_in_warehouses: free.get(l.p.id) }),
      ...(price && { sale_price_usd: l.p.sale_price ?? "not set" }),
      ...(who.role === "owner" && { cost_price_usd: costOf(l.p) ?? "not set" }),
    }))),
  };
}

/** Not at one location, but at another: its own lookup, because the AI doesn't find it in stock's options */
const missingHere = (who: Who, a: Args) => {
  if (!a.not_in || !a.but_in) throw new Ask("not_in and but_in are needed");
  return stock(who, { search: a.search, categories: a.categories, level: "out", location: a.not_in, also_in_stock_at: a.but_in });
};

/* ──────────────────────────────── sales ──────────────────────────────── */

async function soldLines(who: Who, types: string[], start: string, end: string, places: string[] | null, ids: string[] | null): Promise<Row[]> {
  if (ids && ids.length <= 100) {
    return all(() => {
      const q = who.db.from("transaction_items")
        .select("id, product_id, qty, tx:transactions!inner ( id, type, created_at, location_id )")
        .in("tx.type", types).eq("tx.status", "committed").gte("tx.created_at", start).lt("tx.created_at", end)
        .in("product_id", ids);
      return places ? q.in("tx.location_id", places) : q;
    });
  }
  // The database checks its rules on every line it passes and stops a request after some
  // seconds: so from the sale to its lines, one month at a time, one after another.
  const sales = () => {
    const q = who.db.from("transactions").select("id, type, created_at, location_id, items:transaction_items ( product_id, qty )")
      .in("type", types).eq("status", "committed").gte("created_at", start).lt("created_at", end);
    return places ? q.in("location_id", places) : q;
  };
  const [first] = must(await sales().order("created_at", { ascending: true }).limit(1)) as Row[];
  const lines: Row[] = [];
  for (let at = first ? Date.parse(first.created_at) : Infinity; at < Date.parse(end); at += 31 * DAY) {
    const until = new Date(at + 31 * DAY).toISOString();
    for (const { items, ...tx } of await all(() => sales().gte("created_at", new Date(at).toISOString()).lt("created_at", until))) {
      for (const i of items ?? []) lines.push({ ...i, tx });
    }
  }
  return lines;
}

async function sales(who: Who, a: Args) {
  const p = period(a)!;
  const places = pickPlaces(who, a.location);
  const products = await findProducts(who, a);
  if (!products.length) return NOT_FOUND;
  const byId = new Map(products.map((x) => [x.id, x]));
  const filtered = !!(a.categories?.length || a.search?.length);
  const limit = a.location || who.own ? places.map((x) => x.id) : null;
  const lines = (await soldLines(who, ["sale", "sale_return"], p.start, p.end, limit, filtered ? [...byId.keys()] : null))
    .filter((l) => byId.has(l.product_id));
  const nameOf = new Map(who.places.map((x) => [x.id, x.name]));
  const head = { from: a.from, to: a.to, locations: a.location || who.own ? places.map((x) => x.name) : "all" };

  if (a.group_by === "not_sold") {
    const sold = new Set(lines.filter((l) => l.tx.type === "sale").map((l) => l.product_id));
    const have = new Map<string, number>();
    for (const r of await all(() => {
      const q = who.db.from("product_list").select("id, product_id, quantity").eq("status", "available").gt("quantity", 0);
      return limit ? q.in("location_id", limit) : q;
    })) have.set(r.product_id, (have.get(r.product_id) ?? 0) + num(r.quantity));
    const rest = products.filter((x) => have.has(x.id) && !sold.has(x.id))
      .map((x) => ({ name: x.name, sku: x.sku, category: x.category, in_stock: have.get(x.id)!, value_usd: round(have.get(x.id)! * num(x.sale_price)) }))
      .sort((x, y) => y.value_usd - x.value_usd);
    return { ...head, products_in_stock_without_a_sale: rest.length, ...cut(rest) };
  }

  const fresh = () => ({ sales: new Set<string>(), units: 0, revenue: 0, returned: 0, returned_value: 0 });
  const total = fresh();
  const groups = new Map<string, any>();
  const keyOf: Record<string, (l: Row) => [string, Row]> = {
    product: (l) => [l.product_id, { name: byId.get(l.product_id)!.name, sku: byId.get(l.product_id)!.sku }],
    category: (l) => [byId.get(l.product_id)!.category, { category: byId.get(l.product_id)!.category }],
    location: (l) => [l.tx.location_id, { location: nameOf.get(l.tx.location_id) ?? "—" }],
    day: (l) => [day(l.tx.created_at), { day: day(l.tx.created_at) }],
    month: (l) => [day(l.tx.created_at).slice(0, 7), { month: day(l.tx.created_at).slice(0, 7) }],
  };
  for (const l of lines) {
    const targets = [total];
    if (keyOf[a.group_by]) {
      const [key, label] = keyOf[a.group_by](l);
      if (!groups.has(key)) groups.set(key, { label, ...fresh() });
      targets.push(groups.get(key));
    }
    const qty = num(l.qty);
    const money = qty * num(byId.get(l.product_id)!.sale_price);
    for (const t of targets) {
      if (l.tx.type === "sale") {
        t.sales.add(l.tx.id);
        t.units += qty;
        t.revenue += money;
      } else {
        t.returned += qty;
        t.returned_value += money;
      }
    }
  }
  const show = (g: any) => ({
    sales: g.sales.size, units_sold: g.units, revenue_usd: round(g.revenue),
    ...(g.returned && { units_returned: g.returned, returned_value_usd: round(g.returned_value) }),
  });
  const time_order = a.group_by === "day" || a.group_by === "month";
  const sign = a.sort === "least" ? 1 : -1;
  const rows = [...groups.entries()]
    .filter(([, g]) => a.sort !== "least" || g.sales.size) // only returned in this period: not "sold least"
    .sort(([k1, g1], [k2, g2]) => time_order ? k1.localeCompare(k2) : sign * (g1.units - g2.units || g1.revenue - g2.revenue))
    .map(([, g]) => ({ ...g.label, ...show(g) }));
  return {
    ...head,
    total: show(total),
    note: "Revenue = units sold × the product's sale price of today; returns are not taken off. Products without a sale price count as 0. This is not profit. Products, categories and days without a sale in the period are not in the rows.",
    ...(rows.length && cut(rows)),
  };
}

/* ──────────────────────────────── loans ──────────────────────────────── */

const LOAN_SOLD = ["Sold (money received)", "Sold (all items)"]; // notes of paid loan items

async function loans(who: Who, a: Args) {
  const places = pickPlaces(who, a.location);
  const p = period(a, false);
  const nameOf = new Map(who.places.map((x) => [x.id, x.name]));
  const wanted = a.search?.length ? new Set((await findProducts(who, a)).map((x) => x.id)) : null;
  if (wanted && !wanted.size) return NOT_FOUND;

  const parts = await all(() => {
    const q = who.db.from("transactions")
      .select("id, created_at, location_id, note, borrower_name, borrower_phone, borrower_store_no, due_date, loan_group_id, items:transaction_items ( product_id, qty, product:products ( name, sku, sale_price ) )")
      .eq("type", "loan").eq("status", "committed");
    return a.location || who.own ? q.in("location_id", places.map((x) => x.id)) : q;
  });
  const back = await byIds(parts.map((t) => t.id), (ids) =>
    who.db.from("transactions").select("id, created_at, parent_tx_id, note, items:transaction_items ( product_id, qty )")
      .eq("type", "loan_return").eq("status", "committed").in("parent_tx_id", ids));
  const done = new Map<string, { returned: number; paid: number }>(); // "loan:product"
  const lastBack = new Map<string, string>(); // loan → its latest return or payment
  for (const r of back) {
    if (r.created_at > (lastBack.get(r.parent_tx_id) ?? "")) lastBack.set(r.parent_tx_id, r.created_at);
    for (const i of r.items ?? []) {
      const key = `${r.parent_tx_id}:${i.product_id}`;
      const d = done.get(key) ?? { returned: 0, paid: 0 };
      d[LOAN_SOLD.includes(r.note) ? "paid" : "returned"] += num(i.qty);
      done.set(key, d);
    }
  }

  const today = day(Date.now());
  const groups = new Map<string, Row>(); // one loan can have several parts (accepted one by one)
  for (const t of parts.sort((x, y) => x.created_at.localeCompare(y.created_at))) {
    const key = t.loan_group_id || t.id;
    if (!groups.has(key)) {
      groups.set(key, {
        at: t.created_at, has: new Set(), customer: t.borrower_name || "—", phone: t.borrower_phone || undefined,
        shop: t.borrower_store_no || undefined, location: nameOf.get(t.location_id) ?? "—", given: day(t.created_at),
        due: t.due_date || undefined, note: t.note || undefined, goods: [], left: 0, left_value_usd: 0,
      });
    }
    const g = groups.get(key)!;
    g.last = [g.last ?? "", lastBack.get(t.id) ?? ""].sort()[1];
    for (const i of t.items ?? []) {
      const d = done.get(`${t.id}:${i.product_id}`) ?? { returned: 0, paid: 0 };
      const left = Math.max(0, num(i.qty) - d.returned - d.paid);
      g.has.add(i.product_id);
      g.goods.push({ name: i.product?.name, sku: i.product?.sku, taken: i.qty, ...(d.returned && { returned: d.returned }), ...(d.paid && { paid: d.paid }), left });
      g.left += left;
      g.left_value_usd = round(g.left_value_usd + left * num(i.product?.sale_price));
    }
  }

  const person = words(a.customer);
  const late = (g: Row) => g.left > 0 && g.due && g.due < today;
  const list = [...groups.values()].filter((g) =>
    (a.state === "closed" ? g.left === 0 : a.state === "any" ? true : a.state === "overdue" ? late(g) : g.left > 0) &&
    inPeriod(a.state === "closed" ? g.last || g.at : g.at, p) &&
    (!wanted || [...g.has].some((id: any) => wanted.has(id))) &&
    (!person.length || person.every((w) => plain(`${g.customer} ${g.phone ?? ""} ${g.shop ?? ""}`).includes(w))))
    .sort((x, y) => a.state === "closed" ? y.last.localeCompare(x.last) : a.state === "any" ? y.at.localeCompare(x.at) : (x.due ?? "9999").localeCompare(y.due ?? "9999"));
  // one customer can have several loans, the name written a little differently
  const people = new Map<string, Row>();
  for (const g of list) {
    const key = words(g.customer).join(" ");
    const c = people.get(key) ?? { customer: g.customer.trim(), phones: [], loans: 0, units_left: 0, left_value_usd: 0 };
    c.loans++;
    c.units_left += g.left;
    c.left_value_usd = round(c.left_value_usd + g.left_value_usd);
    if (g.phone && !c.phones.includes(g.phone)) c.phones.push(g.phone);
    people.set(key, c);
  }
  return {
    state: a.state ?? "open", loans: list.length, overdue: list.filter(late).length,
    units_left: list.reduce((s, g) => s + g.left, 0), left_value_usd: round(list.reduce((s, g) => s + g.left_value_usd, 0)),
    note: "left = not returned and not paid yet. Values use today's sale price. by_customer adds up all loans of one name: use it for who owes the most. Different phones can be different people.",
    by_customer: [...people.values()].sort((x, y) => y.left_value_usd - x.left_value_usd).slice(0, 20),
    customers: people.size,
    ...cut(list.map(({ at: _at, has: _has, last, ...g }) => ({ ...g, ...(g.left === 0 && last && { closed: day(last) }), ...(late(g) && { days_late: Math.round((Date.parse(today) - Date.parse(g.due)) / DAY) }) }))),
  };
}

/* ─────────────────────── requests and transfers ─────────────────────── */

async function requests(who: Who, a: Args) {
  const picked = pickPlaces(who, a.location);
  const places = picked.map((x) => x.id);
  const names = picked.map((x) => x.name);
  const narrowed = !!a.location || !!who.own;
  const state = a.state ?? "any";
  const openState = state === "waiting_for_answer" || state === "on_the_way";
  // No "only transfers": the AI chose it for every "sent" and "moved", and most goods move by
  // requests. The results give the two apart instead.
  const onlyRequests = a.kind === "request";
  // without dates: open ones of any age, the others of the last 30 days
  const dates = a.from || a.to ? a : { from: day(Date.now() - 30 * DAY), to: day(Date.now()) };
  const p = openState ? null : period(dates);
  const other = a.other_location ? pickPlaces(who, a.other_location, true).map((x) => x.id) : null;
  const wanted = a.search?.length ? new Set((await findProducts(who, a)).map((x) => x.id)) : null;
  if (wanted && !wanted.size) return NOT_FOUND;
  const nameOf = new Map(who.places.map((x) => [x.id, x.name]));
  const limits = (q: any, parent: string) => (p ? q.gte(`${parent}.created_at`, p.start).lt(`${parent}.created_at`, p.end) : q);

  const [asked, sent] = await Promise.all([
    all(() => {
      const q = who.db.from("branch_request_items")
        .select("id, request_id, product_id, requested_qty, approved_qty, status, source_location_id, product:product_id ( name, sku ), request:request_id!inner ( to_location_id, purpose, created_at, warehouse_decided_at )");
      return limits(state === "waiting_for_answer" ? q.eq("status", "requested") : state === "on_the_way" ? q.eq("status", "approved") : q, "request");
    }),
    onlyRequests || state === "waiting_for_answer" ? [] : all(() => {
      const q = who.db.from("stock_transfer_items")
        .select("id, transfer_id, product_id, qty, status, product:product_id ( name, sku ), transfer:transfer_id!inner ( from_location_id, to_location_id, created_at )");
      return limits(state === "on_the_way" ? q.eq("status", "pending") : q, "transfer");
    }),
  ]);
  const STATUS: Record<string, string> = {
    requested: "waiting for an answer", approved: "approved, on the way", pending: "on the way",
    completed: "received", fulfilled: "received", accepted: "received",
  };
  const fits = (ours: string, theirs: string) => (!narrowed || places.includes(ours)) && (!other || other.includes(theirs));
  // What a user's own locations move among themselves is not coming or leaving, also when one
  // is looked up at a time: the AI adds them up. Asked for by name (other) it is.
  const ours = who.own ?? places;
  const inside = (r: Row) => narrowed && !other && ours.includes(r.from) && ours.includes(r.to) && (places.includes(r.from) || places.includes(r.to));
  const coming = (r: Row) => !inside(r) && fits(r.to, r.from);
  const leaving = (r: Row) => !inside(r) && fits(r.from, r.to);
  const list = [
    ...asked.map((i) => ({
      type: i.request.purpose === "sale" || i.request.purpose === "loan" ? `request for a ${i.request.purpose}` : "request", doc: i.request_id,
      product_id: i.product_id, name: i.product?.name, sku: i.product?.sku, qty: i.approved_qty ?? i.requested_qty, asked: i.requested_qty,
      from: i.source_location_id, to: i.request.to_location_id, status: STATUS[i.status] ?? i.status, at: i.request.created_at,
      since: i.status === "approved" ? i.request.warehouse_decided_at ?? i.request.created_at : i.request.created_at,
      open: i.status === "requested" || i.status === "approved",
    })),
    ...sent.map((i) => ({
      type: "transfer", doc: i.transfer_id, product_id: i.product_id, name: i.product?.name, sku: i.product?.sku, qty: i.qty, asked: undefined,
      from: i.transfer.from_location_id, to: i.transfer.to_location_id, status: STATUS[i.status] ?? i.status,
      at: i.transfer.created_at, since: i.transfer.created_at, open: i.status === "pending",
    })),
  ].filter((r) => {
    if (wanted && !wanted.has(r.product_id)) return false;
    if (openState && num(a.min_days) && Date.now() - Date.parse(r.since) < num(a.min_days) * DAY) return false;
    return coming(r) || leaving(r) || inside(r);
  }).sort((x, y) => openState ? x.since.localeCompare(y.since) : y.at.localeCompare(x.at));

  const byRoute: Record<string, { lines: number; units: number }> = {};
  for (const r of list) {
    const sum = (byRoute[`from ${nameOf.get(r.from) ?? "—"} to ${nameOf.get(r.to) ?? "—"}`] ??= { lines: 0, units: 0 });
    sum.lines++;
    sum.units += num(r.asked ?? r.qty); // of a request what was asked for
  }

  const docs = (rows: Row[]) => new Set(rows.map((r) => r.doc)).size; // one request or transfer can have several products
  const totals = (rows: Row[]) => ({
    requests_or_transfers: docs(rows), lines: rows.length, units: rows.reduce((s, r) => s + num(r.qty), 0),
    units_asked_in_requests: rows.reduce((s, r) => s + num(r.asked), 0),
    by_status: byStatus(rows, (r) => num(r.qty)),
  });
  // Of a location both directions are always given, by name: the AI mixes up "requests we sent"
  // (their goods come to us) with "goods we sent". Its choice of direction only changes the rows.
  const isRequest = (r: Row) => r.type !== "transfer";
  const size = (rows: Row[]) => ({ requests_or_transfers: docs(rows), units: rows.reduce((s, r) => s + num(r.qty), 0) });
  const askedFor = (rows: Row[]) => ({ requests_or_transfers: docs(rows), units_asked: rows.reduce((s, r) => s + num(r.asked), 0) });
  // no number of lines here: the AI gave it as the number of pieces
  const asks = (rows: Row[]) => ({
    ...askedFor(rows),
    by_status: Object.fromEntries([...new Set(rows.map((r) => r.status))].map((s) => [s, size(rows.filter((r) => r.status === s))])),
  });
  // ready sentences: the AI copies them, and counts wrong itself
  const says = (start: string, rows: Row[], end: "from" | "to", word: "requests" | "", qty: (r: Row) => unknown) => {
    const sum = (some: Row[]) => some.reduce((s, r) => s + num(qty(r)), 0);
    const each = [...new Set(rows.map((r) => r[end]))].map((id) => [nameOf.get(id) ?? "—", sum(rows.filter((r) => r[end] === id))] as const);
    return `${start}: ${sum(rows)} pieces${word || onlyRequests ? ` in ${docs(rows)} requests` : `, ${sum(rows.filter(isRequest))} of them in ${docs(rows.filter(isRequest))} requests and ${sum(rows.filter((r) => !isRequest(r)))} in ${docs(rows.filter((r) => !isRequest(r)))} transfers`}${each.length ? ` (${each.sort((x, y) => y[1] - x[1]).map(([n, q]) => `${n} ${q}`).join(", ")})` : ""}`;
  };
  const it = names.join(" and ") || "this user";
  const part = (rows: Row[], end: "from" | "to", count: (rows: Row[]) => Row, each = count) => ({
    ...count(rows),
    with_each_location: Object.fromEntries([...new Set(rows.map((r) => r[end]))].map((id) => [nameOf.get(id) ?? "—", each(rows.filter((r) => r[end] === id))])),
  });
  const rows = list.filter((r) => (a.direction !== "from_it" && coming(r)) || (a.direction !== "to_it" && leaving(r)) || inside(r));
  return {
    ...(p ? { from: dates.from, to: dates.to } : { dates: "all" }),
    ...(narrowed ? {
      summary: [
        says(`${it} asked others for`, list.filter((r) => isRequest(r) && coming(r)), "from", "requests", (r) => r.asked),
        says(`Others asked ${it} for`, list.filter((r) => isRequest(r) && leaving(r)), "to", "requests", (r) => r.asked),
        says(`Goods coming to ${it}`, list.filter(coming), "from", "", (r) => r.qty),
        says(`Goods leaving ${it}`, list.filter(leaving), "to", "", (r) => r.qty),
        ...(list.some(inside) ? [says(`Moved only between ${ours.map((id) => nameOf.get(id)).join(" and ")} themselves, not counted above`, list.filter(inside), "to", "", (r) => r.qty)] : []),
      ],
      [`${it} asked others (requests ${it} made)`]: part(list.filter((r) => isRequest(r) && coming(r)), "from", asks, askedFor),
      [`others asked ${it} (requests made by others)`]: part(list.filter((r) => isRequest(r) && leaving(r)), "to", asks, askedFor),
      [`goods coming to ${it}`]: part(list.filter(coming), "from", size),
      [`goods leaving ${it}`]: part(list.filter(leaving), "to", size),
      note: "Never add these together. requests_or_transfers = how many were sent, units = how many pieces of goods. \"How many goods / tovar / товаров\" means pieces: take it from summary.",
    } : {
      ...totals(list),
      ...(!onlyRequests && { of_them_requests: size(list.filter(isRequest)), of_them_transfers: size(list.filter((r) => !isRequest(r))) }),
      note: "requests_or_transfers = how many were sent, lines = how many products in them, units = how many pieces. The totals are of all routes together. What one location asked another for or sent it: by_route.",
      by_route: byRoute,
    }),
    ...(openState && { waiting_over_2_days: rows.filter((r) => Date.now() - Date.parse(r.since) >= 2 * DAY).length }),
    ...(({ rows_total, ...x }) => ({ ...(!narrowed && { rows_total }), ...x }))(cut(rows.map((r) => ({
      type: r.type, name: r.name, sku: r.sku, qty: r.qty, ...(r.asked !== undefined && r.asked !== r.qty && { asked: r.asked }), from: nameOf.get(r.from) ?? "—", to: nameOf.get(r.to) ?? "—",
      status: r.status, date: day(r.at), ...(r.open && { days_waiting: Math.floor((Date.now() - Date.parse(r.since)) / DAY) }),
    })))),
  };
}

/* ─────────────────────────── incoming batches ─────────────────────────── */

async function incoming(who: Who, a: Args) {
  const batches = await must(await (() => {
    let q = who.db.from("incoming_batches").select("id, origin, status, created_at");
    if (a.origin) q = q.eq("origin", a.origin);
    if (a.state !== "any") q = q.eq("status", "open");
    return q.order("created_at", { ascending: false }).limit(10);
  })()) as Row[];
  if (!batches.length) return { batches: 0 };
  const lines = (await all(() => who.db.from("incoming_batch_items")
    .select("id, batch_id, product_name, sku, quantity, sent_quantity, status, rejection_code, split_from")
    .in("batch_id", batches.map((b) => b.id))))
    .filter((l) => who.role === "owner" || l.status !== "draft"); // warehouses don't see drafts

  const wanted = (a.search ?? []).length
    ? new Set(matchProducts(lines.map((l) => ({ id: l.split_from || l.id, name: l.product_name, sku: l.sku })), a.search).map((x) => x.id))
    : null;
  const items = new Map<string, Row>(); // a delivery that came in parts has several lines
  for (const l of lines) {
    const key = l.split_from || l.id;
    if (wanted && !wanted.has(key)) continue;
    const i = items.get(key) ?? { batch: l.batch_id, name: l.product_name, sku: l.sku, sent: 0, arrived: 0, waiting: 0, not_arrived: 0, draft: 0, rejected: 0 };
    if (!l.split_from && l.status !== "draft") i.sent = num(l.sent_quantity ?? l.quantity);
    const qty = num(l.quantity);
    if (l.status === "approved") i.arrived += qty;
    else if (l.status === "sent") i.waiting += qty;
    else if (l.status === "draft") i.draft += qty;
    else if (l.status === "rejected") i[l.rejection_code === "not_arrived" ? "not_arrived" : "rejected"] += qty;
    items.set(key, i);
  }
  const label = new Map(batches.map((b) => [b.id, `${b.origin} ${day(b.created_at)}`]));
  const tidy = (i: Row) => Object.fromEntries(Object.entries(i).filter(([k, v]) => v !== 0 || k === "sent" || k === "arrived"));
  const list = [...items.values()];
  const missing = list.filter((i) => i.waiting || i.not_arrived || i.rejected);
  return {
    not_here_yet: { products: list.filter((i) => i.waiting).length, units: list.reduce((s, i) => s + i.waiting, 0) },
    did_not_come: { products: list.filter((i) => i.not_arrived).length, units: list.reduce((s, i) => s + i.not_arrived, 0) },
    batches: batches.map((b) => {
      const own = list.filter((i) => i.batch === b.id);
      const sum = (k: string) => own.reduce((s, i) => s + num(i[k]), 0);
      return { batch: label.get(b.id), origin: b.origin, status: b.status, created: day(b.created_at), products: own.length,
        ...tidy({ sent: sum("sent"), arrived: sum("arrived"), waiting: sum("waiting"), not_arrived: sum("not_arrived"), draft: sum("draft"), rejected: sum("rejected") }) };
    }),
    note: "waiting = sent by the owner, not accepted by a warehouse yet; draft = not sent yet. Numbers are units.",
    ...cut((a.only_missing ? missing : list).sort((x, y) => y.waiting - x.waiting || y.not_arrived - x.not_arrived).map((i) => tidy({ ...i, batch: label.get(i.batch) }))),
  };
}

/* ──────────────────────── history of one product ──────────────────────── */

// the log's words in plain English: the AI copied "request_approve" into its answers
const REASONS: Record<string, string> = {
  request_approve: "request approved, goods sent", request_receive: "goods of a request received", request_undo: "approval of a request cancelled",
  sale_from_request: "sale of goods that came by a request", loan_from_request: "loan of goods that came by a request", loan_sold: "loaned goods paid for",
  opening: "the number when the log began", audit_ok: "an audit found the same number", audit: "an audit changed the number", correction: "a stock correction changed the number",
  incoming: "goods from an incoming batch",
};

async function productHistory(who: Who, a: Args) {
  const places = pickPlaces(who, a.location);
  if (!places.length) throw new Ask("this user has no location");
  if (!a.search?.length) throw new Ask("search is needed: one product");
  const products = await findProducts(who, a);
  if (!products.length) return NOT_FOUND;
  if (products.length > 1) {
    return { several_products_match: products.length, ...cut(products.map((x) => ({ name: x.name, sku: x.sku }))), note: "Ask the user which one, or use its exact SKU." };
  }
  const p = period(a, false);
  const [lines, now, users] = await Promise.all([
    all(() => {
      const q = who.db.from("stock_movements").select("id, ts, location_id, status, delta, balance_after, reason, actor_id")
        .in("location_id", places.map((x) => x.id)).eq("product_id", products[0].id);
      return p ? q.gte("ts", p.start).lt("ts", p.end) : q;
    }),
    all(() => who.db.from("product_list").select("id, location_id, status, quantity").in("location_id", places.map((x) => x.id)).eq("product_id", products[0].id)),
    all(() => who.db.from("users_list").select("user_id, name"), "user_id"),
  ]);
  const nameOf = new Map(users.map((u) => [u.user_id, u.name]));
  const of = (id: string, s: string) => now.filter((r) => r.location_id === id && r.status === s).reduce((t, r) => t + num(r.quantity), 0);
  const placeOf = new Map(places.map((x) => [x.id, x.name]));
  return {
    product: products[0].name, sku: products[0].sku,
    now: places.map((x) => ({ location: x.name, available: of(x.id, "available"), in_transit: of(x.id, "in_transit"), loaned: of(x.id, "loaned") })),
    changes: lines.length,
    note: "Newest first. place: available = on the shelf, in_transit = on the way here, loaned = with customers. change = units, left = units at that location after it. what = what happened.",
    ...cut(lines.sort((x, y) => y.ts.localeCompare(x.ts) || y.id - x.id).map((l) => ({
      time: time(l.ts), location: placeOf.get(l.location_id), place: l.status, change: l.delta, left: l.balance_after, what: REASONS[l.reason] ?? String(l.reason).replaceAll("_", " "), who: nameOf.get(l.actor_id) ?? "—",
    }))),
  };
}

/* ───────────────────────────── corrections ───────────────────────────── */

async function corrections(who: Who, a: Args) {
  const places = pickPlaces(who, a.location);
  const p = period(a, false);
  const wanted = a.search?.length ? new Set((await findProducts(who, a)).map((x) => x.id)) : null;
  if (wanted && !wanted.size) return NOT_FOUND;
  const nameOf = new Map(who.places.map((x) => [x.id, x.name]));
  const list = (await all(() => {
    let q = who.db.from("inventory_corrections")
      .select("id, location_id, product_id, requested_at, current_quantity, reported_quantity, status, owner_comment, product:product_id ( name, sku ), requester:requested_by ( name )")
      .in("location_id", places.map((x) => x.id));
    if (a.state && a.state !== "any") q = q.eq("status", a.state);
    return p ? q.gte("requested_at", p.start).lt("requested_at", p.end) : q;
  })).filter((r) => !wanted || wanted.has(r.product_id)).sort((x, y) => y.requested_at.localeCompare(x.requested_at));
  return {
    corrections: list.length, waiting_for_the_owner: list.filter((r) => r.status === "pending").length,
    by_status: byStatus(list, (r) => Math.abs(num(r.reported_quantity) - num(r.current_quantity))),
    ...cut(list.map((r) => ({
      date: day(r.requested_at), location: nameOf.get(r.location_id) ?? "—", name: r.product?.name, sku: r.product?.sku,
      in_system: r.current_quantity, counted: r.reported_quantity, difference: num(r.reported_quantity) - num(r.current_quantity),
      status: r.status, sent_by: r.requester?.name ?? "—", ...(r.owner_comment && { comment: r.owner_comment }),
    }))),
  };
}

/* ──────────────────────────── what to order ──────────────────────────── */

// The same forecast as Analytics → Smart Restock: the last three 30-day windows weigh
// 0.5, 0.3 and 0.2 (src/utils/forecasting.js)
async function restock(who: Who, a: Args) {
  const products = await findProducts(who, a);
  if (!products.length) return NOT_FOUND;
  const now = Date.now();
  const [lines, rows] = await Promise.all([
    soldLines(who, ["sale"], new Date(now - 90 * DAY).toISOString(), new Date(now + DAY).toISOString(), null, null),
    all(() => who.db.from("product_list").select("id, product_id, quantity").eq("status", "available")),
  ]);
  const have = new Map<string, number>(); // like the screen: only products with a stock row
  for (const r of rows) have.set(r.product_id, (have.get(r.product_id) ?? 0) + num(r.quantity));
  const sold = new Map<string, number[]>();
  for (const l of lines) {
    const ago = Math.floor((now - Date.parse(l.tx.created_at)) / DAY);
    const s = sold.get(l.product_id) ?? [0, 0, 0];
    s[ago <= 30 ? 0 : ago <= 60 ? 1 : 2] += num(l.qty);
    sold.set(l.product_id, s);
  }
  const list = products.filter((x) => have.has(x.id)).map((x) => {
    const s = sold.get(x.id) ?? [0, 0, 0];
    const need = Math.ceil(s[0] * 0.5 + s[1] * 0.3 + s[2] * 0.2);
    return { x, s, need, order: Math.max(0, need - have.get(x.id)!), score: need * Math.max(0, num(x.sale_price) - num(x.price)) };
  }).filter((r) => r.order > 0).sort((r, q) => q.score - r.score);
  return {
    products_to_order: list.length, units_to_order: list.reduce((t, r) => t + r.order, 0),
    ...(list.every((r) => costOf(r.x)) ? { cost_usd: round(list.reduce((t, r) => t + r.order * num(r.x.price), 0)) }
      : { cost: `unknown: ${list.filter((r) => !costOf(r.x)).length} of these products have no real cost price` }),
    note: "Advice from the sales of the last 90 days for the whole company, most profitable first. Goods already on the way in incoming batches are not counted.",
    ...cut(list.map((r) => ({
      name: r.x.name, sku: r.x.sku, in_stock: have.get(r.x.id), sold_last_30_days: r.s[0], expected_next_month: r.need, order: r.order, cost_price_usd: costOf(r.x) ?? "not set",
    }))),
  };
}

/* ─────────────────────── what the AI can choose from ─────────────────────── */

const LOOKUPS: Record<string, (who: Who, a: Args) => Promise<unknown>> = {
  stock, missing_here: missingHere, sales, loans, requests, incoming, product_history: productHistory, corrections, restock,
};

/** The lookups of this user's role, as Gemini function declarations */
export function lookupsFor(who: Who) {
  const text = (description: string) => ({ type: "STRING", description });
  const pick = (description: string, values: string[]) => ({ type: "STRING", description, enum: values });
  const search = {
    type: "ARRAY", items: { type: "STRING" },
    description: "Product words or a SKU. Each entry is one way to write it; a product matches if all words of any entry are in its name or SKU. Leave out for all products.",
  };
  // the names are in the instructions: as an enum in every lookup they make the request too big for Gemini
  const category = who.categories.length ? { categories: { type: "ARRAY", items: { type: "STRING" }, description: "Only these product categories, names copied from CATEGORIES; give every one that is meant. Can be combined with search (a colour, a model)." } } : {};
  const names = (open: boolean) => {
    const own = open || !who.own ? who.places : who.places.filter((p) => who.own!.includes(p.id));
    const groups = [...(open || !who.own ? [ALL_BRANCHES, ALL_WAREHOUSES] : []), ...(together(who) ? [together(who)] : [])];
    return own.length ? { location: pick("Leave out for every location the user may see", [...new Set(own.map((p) => p.name)), ...groups]) } : {};
  };
  const second = (description: string) => who.places.length ? pick(description, [...new Set(who.places.map((p) => p.name)), ALL_BRANCHES, ALL_WAREHOUSES]) : text(description);
  const from = text("First day, YYYY-MM-DD");
  const to = text("Last day, included, YYYY-MM-DD");
  const make = (name: string, description: string, properties: Row, required: string[] = []) =>
    ({ name, description, parameters: { type: "OBJECT", properties, ...(required.length && { required }) } });

  return [
    make("stock", "Quantities in stock now: where a product is and how many, the price, free pairs, what is running low or out of stock, which have no sale price, totals by location or category. Not for how much is on the way in all: that is requests.", {
      search, ...category, ...names(true),
      level: pick("low = few left, out = none at the chosen location (shows where else it is)" + (who.role === "warehouse" ? "" : ", no_price = the sale price is not set"), ["any", "low", "out", ...(who.role === "warehouse" ? [] : ["no_price"])]),
      also_in_stock_at: second("Leave out, except to keep only products that a second, different location has too"),
      group_by: pick("Default product", ["product", "category", "location"]),
      sort: pick("By quantity, default most", ["most", "least"]),
    }),
    make("missing_here", "Products that one location does not have but another has: \"not in the warehouse but in the branches\", what a branch could ask for.", {
      not_in: second("The location without stock"), but_in: second("The location that has it"), search, ...category,
    }, ["not_in", "but_in"]),
    who.role !== "warehouse" && make("sales", "Sales to customers (never goods asked or moved between locations, that is requests) and customer returns of a period: totals, best or worst products, by category, location, day or month; or products in stock that did not sell at all.", {
      from, to, search, ...category, ...names(false),
      group_by: pick("total = one sum; not_sold = products in stock without a sale in the period", ["total", "product", "category", "location", "day", "month", "not_sold"]),
      sort: pick("By units sold, default most", ["most", "least"]),
    }, ["from", "to", "group_by"]),
    who.role !== "warehouse" && make("loans", "Goods given to customers on loan: who has them, what is left to return or pay, who is late, who owes the most.", {
      state: pick("open = something is left; overdue = open and past the due date", ["open", "overdue", "closed", "any"]),
      customer: text("The customer's name, phone or shop number"),
      search, ...names(false), from: text("YYYY-MM-DD, the day it was given; with state closed the day it was closed"), to: text("Last day of the same, YYYY-MM-DD"),
    }, ["state"]),
    make("requests", "Goods moving between the company's own locations: how much is on the way, how much one location asked another for, requests (one location asks another) and transfers (sent without asking). One line per product.", {
      kind: pick("Default both: requests and transfers, also given apart", ["both", "request"]),
      state: pick("on_the_way = approved or sent, nobody has received it", ["any", "waiting_for_answer", "on_the_way"]),
      direction: pick("Only which rows are listed: to_it = goods coming to the location (also by the requests it sent), from_it = goods leaving it", ["both", "to_it", "from_it"]),
      other_location: second("The second location: only goods between it and the location. Example, what branch B asked warehouse W for: kind request, location B, other_location W"),
      min_days: { type: "INTEGER", description: "Only goods waiting at least this many days" },
      search, ...names(false), from: text("YYYY-MM-DD. Not used for on_the_way and waiting_for_answer: these are always all that are open now"), to,
    }, ["state"]),
    who.role !== "branch" && make("incoming", "Incoming batches: new goods the owner sends to the warehouses from suppliers; what arrived, what is still expected, what did not come.", {
      state: pick("open batches only, or also closed (the 10 latest)", ["open", "any"]),
      only_missing: { type: "BOOLEAN", description: "true = only products not here yet or that did not come" },
      origin: pick("Where the goods come from", ["chinese", "uzbek"]), search,
    }, ["state"]),
    make("product_history", "Every stock change of ONE product, at one location or all: when, how many, why and by whom. For \"why is this number so\".", {
      search, ...names(false), from, to,
    }, ["search"]),
    make("corrections", "Stock corrections: a branch or warehouse counted a different number than the system and reported it to the owner.", {
      state: pick("pending = waiting for the owner", ["any", "pending", "approved", "rejected"]), search, ...names(false), from, to,
    }, ["state"]),
    who.role === "owner" && make("restock", "What to order and how many, from the sales of the last 90 days.", { search, ...category }),
  ].filter(Boolean) as { name: string }[];
}

/** Runs one lookup. Never throws: the AI gets the error and can correct itself or say so. */
/** "Щётка для унитаза" next to "Унитаз …": for "how many toilets" the AI sometimes adds them */
function partsAmong(categories: unknown): string[] {
  if (!Array.isArray(categories) || categories.length > 15) return []; // more: every category is meant
  const wordsOf = categories.map((c) => plain(c).split(/[^a-z0-9]+/).filter(Boolean));
  const things = wordsOf.map((w) => w[0]?.slice(0, 6)).filter((w) => w?.length >= 4 && w !== "chast"); // "Часть …" (a part) is no thing
  return categories.filter((_, i) => wordsOf[i].slice(1).some((w) => things.some((x) => w.startsWith(x))));
}

export async function lookup(who: Who, name: string, args: Args) {
  try {
    if (!lookupsFor(who).some((l) => l.name === name)) return { error: "this user's role has no such lookup" };
    const parts = partsAmong(args?.categories);
    if (!parts.length) return await LOOKUPS[name](who, args ?? {});
    const result = await LOOKUPS[name](who, { ...args, categories: args.categories.filter((c: string) => !parts.includes(c)) }) as Row;
    return { ...result, not_counted: `${parts.join(", ")}: these are parts or accessories. Only if the user asked for them too, look them up in a call of their own` };
  } catch (e) {
    if (e instanceof Ask) return { error: e.message };
    console.error("[ai-assistant] lookup", name, JSON.stringify(args), String(e));
    return { error: "The data could not be read. Tell the user to try again." };
  }
}
