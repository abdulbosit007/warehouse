// src/pages/branch/Operations.jsx
// Branch Operations (Tablet-optimized): Sale • Loan • Return • History

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase, fetchAll } from "../../lib/supabaseClient";
import useCurrentUser from "../../hooks/useCurrentUser";
import useLiveRefresh from "../../hooks/useLiveRefresh";
// lucide-react icons are used via child components (SaleSection, LoanSection, ReturnDestModal)
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { isItemDone, DONE_ITEM_FILTER, closedRequestStatus } from "../../lib/saleRequestItems";

// shared UI bits
import Blocked from "../../components/Blocked";
import ReturnDestModal from "../../components/ReturnDestModal";
import useSetCheck from "../../hooks/useSetCheck";
import useFreeSecondaries from "../../hooks/useFreeSecondaries";

// tab sections
import SaleSection from "../../components/ops/SaleSection";
import LoanSection from "../../components/ops/LoanSection";

// date helpers
import {
  ymd,
  startOfDayUTC,
  nextDayUTC,
  oneYearAgoISO,
  todayPlus,
} from "../../utils/dateHelpers";
import "react-day-picker/dist/style.css";

const nf = new Intl.NumberFormat();

// A loan "return" that was really a sale: exactly the notes written by
// convertLoanToSale / sellAllLoanItems. A typed return note containing "sold"
// (e.g. "not sold, damaged") is a real return.
const isLoanSoldNote = (note) => note === "Sold (money received)" || note === "Sold (all items)";

const CART_KEY = "branch_ops_cart";

// The cart saved in this browser. Every tab of the app shares it.
function readSavedCart() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    // Drop old cart items without source tracking (backward compat)
    return parsed.filter((item) => item.cart_key && item.source_location_id);
  } catch {
    return [];
  }
}

export default function BranchOperations() {
  const { t } = useTranslation();

  /* ----------------------------- DEBUG infra ----------------------------- */
  const t0 = useRef({});
  const log = (step, data) => {
    console.log(`[dbg] ${step}`, data);
  };
  const tic = (k) => (t0.current[k] = performance.now());
  const toc = (k) =>
    `${(performance.now() - (t0.current[k] ?? performance.now())).toFixed(
      1
    )}ms`;

  /* ------------------------------ WHO AM I ------------------------------- */
  const {
    loading: uLoading,
    error: uErr,
    roleBase,
    locationName,
  } = useCurrentUser();
  const isBranch = roleBase === "branch";

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.auth.getSession();
      if (error) log("auth.getSession error", error);
      log("auth.session", data?.session ? "OK" : "NULL");
    })();
  }, []);

  // Link from Requests → My Requests: ?tab=sale&day=YYYY-MM-DD opens Sale history
  // on that day (where a rejected sale item can be closed or resent).
  const [searchParams] = useSearchParams();
  const linkedDay = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(searchParams.get("day") || "");
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
    // only the link the page was opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ------------------------------ LOCAL STATE ---------------------------- */
  const [tab, setTab] = useState(searchParams.get("tab") === "loan" ? "loan" : "sale"); // "sale" | "loan"

  // catalog
  const [catalog, setCatalog] = useState([]); // [{product_id,name,sku,category,display_price,sources,branchQty,overallQty}]
  const [branchLocationId, setBranchLocationId] = useState(null);
  const { setCheckDialog, confirmSetLines } = useSetCheck();
  const freeSecondaries = useFreeSecondaries();
  const [loading, setLoading] = useState(true);
  const [committing, setCommitting] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  
  // Helper to show success message with auto-dismiss
  const showOk = (msg) => {
    setOk(msg);
    setTimeout(() => setOk(""), 3000);
  };

  // source picker: shown when a product has stock at multiple locations
  const [sourcePicker, setSourcePicker] = useState(null); // {row, sources, resendItem?} | null

  // search + cart
  const [q, setQ] = useState("");
  const [selectedCategory, setSelectedCategory] = useState(""); // "" = all
  const [cart, setCart] = useState(readSavedCart); // [{cart_key,product_id,source_location_id,source_label,name,sku,maxQty,qty}]

  // The cart as a stock reload left it. Such a change is not saved: a tab left open
  // in the background still holds an old cart, and a sale made in another tab
  // reloads its stock. Saving then would bring a submitted cart back.
  const reloadedCart = useRef(null);

  useEffect(() => {
    if (cart === reloadedCart.current) return;
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (e) {
      console.error("Failed to save ops cart to localStorage", e);
    }
  }, [cart]);

  // Another tab changed the cart (or submitted it): take its cart. A tab coming
  // back to the front reads it again, in case it missed that while asleep.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === CART_KEY) setCart(readSavedCart());
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") setCart(readSavedCart());
    };
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  const [note, setNote] = useState("");

  // loan fields
  const [borrower, setBorrower] = useState({
    borrower_name: "",
    borrower_phone: "",
    borrower_store_no: "",
    due_date: todayPlus(3),
  });

  // active loans state
  const [activeLoans, setActiveLoans] = useState([]);
  const [activeLoansLoading, setActiveLoansLoading] = useState(false);
  const [loanHistoryDay, setLoanHistoryDay] = useState(new Date());
  const [loanHistory, setLoanHistory] = useState([]);
  const [loanHistoryLoading, setLoanHistoryLoading] = useState(false);

  // sale history state
  const [saleHistoryDay, setSaleHistoryDay] = useState(() => linkedDay || new Date());
  const [saleHistory, setSaleHistory] = useState([]);
  const [saleHistoryLoading, setSaleHistoryLoading] = useState(false);
  const [salePendingRequests, setSalePendingRequests] = useState([]);
  // count of approved-but-not-yet-accepted sale transfers (drives the red badge)
  const [pendingSaleTransfers, setPendingSaleTransfers] = useState(0);
  // calendar dot data: which days have sales / pending requests
  const [saleMonthDays, setSaleMonthDays] = useState({ sales: new Set(), pending: new Set() });
  const saleMonthRef = useRef(new Date()); // month the sale calendar shows (for live refresh)
  // latest-call-wins: an older day's load must not overwrite a newer one
  const saleHistoryReq = useRef(0);
  const loanHistoryReq = useRef(0);

  // loan pending requests (approved by warehouse, waiting for branch to create loan)
  const [pendingLoanTransfers, setPendingLoanTransfers] = useState(0);

  // Return destination modal state
  const [allLocations, setAllLocations] = useState([]);
  const [retDestModal, setRetDestModal] = useState(null); // null | { items, note, onConfirm }

  /* -------------------------------- MEMOS -------------------------------- */
  const categories = useMemo(() => {
    const cats = [...new Set(catalog.map((r) => r.category).filter(Boolean))];
    cats.sort((a, b) => a.localeCompare(b));
    return cats;
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    let result = catalog;
    if (selectedCategory) {
      result = result.filter((r) => r.category === selectedCategory);
    }
    const s = q.trim().toLowerCase();
    if (s) {
      result = result.filter(
        (r) =>
          (r.name || "").toLowerCase().includes(s) ||
          (r.sku || "").toLowerCase().includes(s)
      );
    }
    return result;
  }, [catalog, q, selectedCategory]);

  const cartValid = useMemo(
    () =>
      cart.length > 0 &&
      cart.every(
        (l) => l.qty > 0 && l.qty <= (l.maxQty ?? Number.MAX_SAFE_INTEGER)
      ),
    [cart]
  );

  const loanValid = useMemo(() => {
    if (!cartValid) return false;
    const n = (borrower.borrower_name || "").trim();
    const ph = (borrower.borrower_phone || "").trim();
    const st = (borrower.borrower_store_no || "").trim();
    return (
      n.length > 0 && (ph.length > 0 || st.length > 0) && !!borrower.due_date
    );
  }, [cartValid, borrower]);

  /* -------------------------------- HELPERS ------------------------------ */
  async function getBranchLocation() {
    tic("loc");
    const { data: loc, error: locErr } = await supabase
      .from("locations")
      .select("id, location_name")
      .eq("location_name", locationName)
      .maybeSingle();
    log(`locations.by_label ${toc("loc")}`, { error: locErr, loc });
    if (locErr) throw locErr;
    if (!loc) throw new Error(t("branchOperations.errors.locationNotFound", { locationName }));
    return loc;
  }

  /* ----------------------- LOAD CATALOG (BRANCH + WAREHOUSE) -------------- */
  const refreshCatalog = useCallback(async (opts = {}) => {
    const { silent = false } = opts;
    if (!isBranch || !locationName) return;
    if (!silent) setLoading(true);
    try {
      const branchLoc = await getBranchLocation();
      setBranchLocationId(branchLoc.id);

      // Fetch ALL locations (warehouse + other branches)
      const { data: allLocs, error: locsErr } = await supabase
        .from("locations")
        .select("id, location_name, kind");
      if (locsErr) throw locsErr;
      const otherLocs = (allLocs || []).filter((l) => l.id !== branchLoc.id);
      setAllLocations(allLocs || []);

      const allLocationIds = [branchLoc.id, ...otherLocs.map((l) => l.id)];

      // Single query across all locations
      const { data: pl, error: plErr } = await fetchAll(() =>
        supabase
          .from("product_list")
          .select(`product_id, quantity, location_id,
            product:products (id, name, sku, sale_price, price,
              category:categories (name)
            )`)
          .in("location_id", allLocationIds)
          .eq("status", "available")
          .gt("quantity", 0)
      );
      if (plErr) throw plErr;

      // Build location lookup map — own branch first, then all others
      const locNameMap = new Map([
        [branchLoc.id, { name: branchLoc.location_name, kind: "branch" }],
        ...(allLocs || [])
          .filter((l) => l.id !== branchLoc.id)
          .map((l) => [l.id, { name: l.location_name, kind: l.kind || "other" }]),
      ]);

      // Merge all rows by product_id
      const productMap = new Map();
      for (const r of pl || []) {
        const p = r.product || {};
        const pid = r.product_id;
        const locInfo = locNameMap.get(r.location_id) || { name: "Unknown", kind: "other" };

        if (!productMap.has(pid)) {
          productMap.set(pid, {
            product_id: pid,
            name: p.name || "",
            sku: p.sku || "",
            category: p.category?.name || "",
            display_price: p.sale_price != null ? p.sale_price : p.price ?? null,
            sources: [],
            branchQty: 0,
            overallQty: 0,
          });
        }

        const entry = productMap.get(pid);
        const qty = r.quantity ?? 0;

        const isOwnBranch = r.location_id === branchLoc.id;

        entry.sources.push({
          locationId: r.location_id,
          locationName: locInfo.name,
          kind: locInfo.kind,
          qty,
          isOwn: isOwnBranch,
          needsApproval: !isOwnBranch,
        });

        if (isOwnBranch) entry.branchQty += qty;
        entry.overallQty += qty;
      }

      // Sort sources: own branch first, then warehouses, then other branches
      for (const entry of productMap.values()) {
        entry.sources.sort((a, b) => {
          if (a.isOwn) return -1;
          if (b.isOwn) return 1;
          if (a.kind === "warehouse" && b.kind !== "warehouse") return -1;
          if (b.kind === "warehouse" && a.kind !== "warehouse") return 1;
          return a.locationName.localeCompare(b.locationName);
        });
      }

      const rows = Array.from(productMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      setCatalog(rows);

      // Sync cart with fresh source quantities
      const stockMap = new Map(rows.map((r) => [r.product_id, r]));
      setCart((prev) => {
        if (prev.length === 0) return prev;
        const next = prev
          .map((item) => {
            if (!item.cart_key || !item.source_location_id) return null;
            const row = stockMap.get(item.product_id);
            if (!row) return null;
            const src = row.sources.find((s) => s.locationId === item.source_location_id);
            if (!src || src.qty <= 0) return null;
            return { ...item, maxQty: src.qty, qty: Math.min(item.qty, src.qty) };
          })
          .filter(Boolean);
        reloadedCart.current = next;
        return next;
      });
    } catch (e) {
      log("catalog error", e.message || String(e));
      if (!silent) {
        setErr(e.message || String(e));
        setCatalog([]);
      }
    } finally {
      if (!silent) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBranch, locationName]);

  // Initial catalog load
  useEffect(() => {
    setErr("");
    setOk("");
    refreshCatalog();
  }, [refreshCatalog]);

  // Load pending sale-transfer count on mount (drives the red badge on Sale tab)
  useEffect(() => {
    if (!isBranch || !locationName) return;
    loadPendingSaleTransfers();
    loadLoanPendingRequests();
    if (linkedDay && tab === "sale") loadSaleHistory(linkedDay); // opened from a link
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBranch, locationName]);

  /* ----------------------------- LIVE UPDATES ----------------------------- */
  const liveEnabled = isBranch && !!locationName;

  // Sale / loan transfer requests: the source location approves or rejects them.
  useLiveRefresh(
    ["branch_requests", "branch_request_items"],
    () =>
      Promise.all([
        loadLoanPendingRequests(),
        loadPendingSaleTransfers(),
        tab === "sale" && loadSaleHistory(saleHistoryDay || new Date(), { silent: true }),
        tab === "sale" && loadSaleMonthData(saleMonthRef.current),
      ]),
    { enabled: liveEnabled }
  );

  // Stock anywhere: the catalog shows every location's stock and caps cart quantities.
  // (1s grouping: sales at any branch trigger this.)
  useLiveRefresh(["product_list"], () => refreshCatalog({ silent: true }), {
    enabled: liveEnabled,
    delay: 1000,
  });

  // Sales, returns and loans of this branch recorded on another device.
  useLiveRefresh(
    ["transactions"],
    () =>
      tab === "sale"
        ? loadSaleHistory(saleHistoryDay || new Date(), { silent: true })
        : Promise.all([
            loadActiveLoans({ silent: true }),
            loadLoanHistory(loanHistoryDay || new Date(), { silent: true }),
          ]),
    {
      enabled: liveEnabled && !!branchLocationId,
      match: (c) => (c.new?.location_id ?? branchLocationId) === branchLocationId,
    }
  );

  /* -------- fetch returned sums for parent transactions (for caps/badges) --- */
  // Map parent_tx_id -> Map product_id -> { total, returned, sold }
  async function fetchReturnedSums(parentIds) {
    if (!parentIds || parentIds.length === 0) return new Map();
    const unique = [...new Set(parentIds)];

    const { data, error } = await supabase
      .from("transactions")
      .select(
        `id, type, parent_tx_id, created_at, note,
         items:transaction_items ( product_id, qty )`
      )
      .in("type", ["sale_return", "loan_return"])
      .in("parent_tx_id", unique)
      .eq("status", "committed")
      .limit(5000);
    if (error) throw error;

    const out = new Map();
    for (const r of data || []) {
      const pid = r.parent_tx_id;
      if (!pid) continue;
      if (!out.has(pid)) out.set(pid, new Map());
      const m = out.get(pid);
      
      const isSold = isLoanSoldNote(r.note);
      
      for (const it of r.items || []) {
        const k = it.product_id;
        const qty = it.qty || 0;
        const existing = m.get(k) || { total: 0, returned: 0, sold: 0 };
        existing.total += qty;
        if (isSold) {
          existing.sold += qty;
        } else {
          existing.returned += qty;
        }
        m.set(k, existing);
      }
    }
    return out;
  }

  /* ----------------------- SALE HISTORY: search helpers -------------------- */
  async function searchSaleProducts(term) {
    try {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, sku")
        .or(`sku.ilike.${term}%,name.ilike.%${term}%`)
        .limit(10);
      if (error) throw error;
      return data || [];
    } catch {
      return [];
    }
  }

  async function getFirstSaleYear(productId) {
    try {
      const loc = await getBranchLocation();
      // the branch's first sale holding this product (sorting the sales themselves:
      // a sort on an embedded table doesn't order the rows around it)
      const { data, error } = await supabase
        .from("transactions")
        .select("created_at, transaction_items!inner ( product_id )")
        .eq("transaction_items.product_id", productId)
        .eq("type", "sale")
        .eq("status", "committed")
        .eq("location_id", loc.id)
        .order("created_at", { ascending: true })
        .limit(1);
      if (error) throw error;
      if (data?.[0]?.created_at) return Number(ymd(data[0].created_at).slice(0, 4));
      return new Date().getFullYear();
    } catch {
      return new Date().getFullYear();
    }
  }

  async function searchSaleProductHistory(productId, year) {
    try {
      const loc = await getBranchLocation();
      const yr = year || new Date().getFullYear();
      // the year in Tashkent time, like the days in the list
      const sinceISO = new Date(`${yr}-01-01T00:00:00+05:00`).toISOString();
      const untilISO = new Date(`${yr + 1}-01-01T00:00:00+05:00`).toISOString();

      // !inner: only lines of this branch's sales / returns of the year come back
      // (without it every line of the product in the company is read, and a
      // limit cut them off), read in pages so none are missed
      const { data: rows, error } = await fetchAll(() =>
        supabase
          .from("transaction_items")
          .select(
            `id, product_id, qty,
             source_location:source_location_id ( id, location_name ),
             tx:transactions!inner ( id, type, status, created_at, note, location_id )`
          )
          .eq("product_id", productId)
          .in("tx.type", ["sale", "sale_return"])
          .eq("tx.status", "committed")
          .eq("tx.location_id", loc.id)
          .gte("tx.created_at", sinceISO)
          .lt("tx.created_at", untilISO)
      );
      if (error) throw error;

      // One row per sale / return (its lines of this product together)
      const byTx = new Map();
      for (const r of rows || []) {
        if (!r.tx) continue;
        const row = byTx.get(r.tx.id);
        if (row) row.qty += r.qty;
        else
          byTx.set(r.tx.id, {
            id: r.id,
            tx_id: r.tx.id,
            created_at: r.tx.created_at,
            day: ymd(r.tx.created_at),
            type: r.tx.type,
            qty: r.qty,
            note: r.tx.note || "",
            source_location: r.source_location || null,
          });
      }
      const list = [...byTx.values()];

      // What each sale still has to return (in parts: one request per 100 sales)
      const saleIds = list.filter((r) => r.type === "sale").map((r) => r.tx_id);
      const returned = new Map();
      for (let i = 0; i < saleIds.length; i += 100) {
        for (const [txId, sums] of await fetchReturnedSums(saleIds.slice(i, i + 100))) {
          returned.set(txId, sums);
        }
      }
      for (const row of list) {
        if (row.type !== "sale") continue;
        const done = returned.get(row.tx_id)?.get(productId)?.total || 0;
        row.remaining = Math.max(0, row.qty - done);
      }

      return list.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    } catch (e) {
      log("searchSaleProductHistory error", e.message || String(e));
      return [];
    }
  }

  /* ----------------------- LOAN HISTORY: search helpers -------------------- */
  async function searchLoanProducts(term) {
    try {
      const { data, error } = await supabase
        .from("products")
        .select("id, name, sku")
        .or(`sku.ilike.${term}%,name.ilike.%${term}%`)
        .limit(10);
      if (error) throw error;
      return data || [];
    } catch {
      return [];
    }
  }

  async function getFirstLoanYear(productId) {
    try {
      const loc = await getBranchLocation();
      // the branch's first loan holding this product (sorting the loans themselves:
      // a sort on an embedded table doesn't order the rows around it)
      const { data, error } = await supabase
        .from("transactions")
        .select("created_at, transaction_items!inner ( product_id )")
        .eq("transaction_items.product_id", productId)
        .eq("type", "loan")
        .eq("status", "committed")
        .eq("location_id", loc.id)
        .order("created_at", { ascending: true })
        .limit(1);
      if (error) throw error;
      if (data?.[0]?.created_at) return Number(ymd(data[0].created_at).slice(0, 4));
      return new Date().getFullYear();
    } catch {
      return new Date().getFullYear();
    }
  }

  async function searchLoanProductHistory(productId, year) {
    try {
      const loc = await getBranchLocation();
      const yr = year || new Date().getFullYear();
      // the year in Tashkent time, like the days in the list
      const sinceISO = new Date(`${yr}-01-01T00:00:00+05:00`).toISOString();
      const untilISO = new Date(`${yr + 1}-01-01T00:00:00+05:00`).toISOString();

      // !inner: only lines of this branch's loans / loan returns of the year come
      // back (without it every line of the product in the company is read, and a
      // limit cut them off), read in pages so none are missed
      const { data: rows, error } = await fetchAll(() =>
        supabase
          .from("transaction_items")
          .select(
            `id, product_id, qty,
             tx:transactions!inner ( id, type, status, created_at, note, borrower_name, parent_tx_id, location_id )`
          )
          .eq("product_id", productId)
          .in("tx.type", ["loan", "loan_return"])
          .eq("tx.status", "committed")
          .eq("tx.location_id", loc.id)
          .gte("tx.created_at", sinceISO)
          .lt("tx.created_at", untilISO)
      );
      if (error) throw error;

      const filtered = (rows || []).filter((r) => r.tx);

      // Collect loan tx IDs to fetch return info
      const loanTxIds = filtered
        .filter((r) => r.tx.type === "loan")
        .map((r) => r.tx.id);

      // Fetch return transactions for these loans
      const returnMap = new Map(); // loanTxId -> { totalReturned, back, sold, lastReturnDate, events }
      // (in parts of 100 loans, to keep each request short; each part read in pages)
      const uniqueLoanIds = [...new Set(loanTxIds)];
      const returns = [];
      for (let i = 0; i < uniqueLoanIds.length; i += 100) {
        const { data, error: retErr } = await fetchAll(() =>
          supabase
            .from("transactions")
            .select(
              `id, parent_tx_id, created_at, note,
               items:transaction_items ( product_id, qty )`
            )
            .eq("type", "loan_return")
            .eq("status", "committed")
            .in("parent_tx_id", uniqueLoanIds.slice(i, i + 100))
        );
        if (retErr) {
          // as before: the loans still show, only their returned state may be missing
          log("loan returns not loaded", retErr.message || String(retErr));
          break;
        }
        returns.push(...(data || []));
      }
      for (const ret of returns) {
        const pid = ret.parent_tx_id;
        if (!pid) continue;
        for (const it of (ret.items || [])) {
          if (it.product_id !== productId) continue;
          const existing = returnMap.get(pid) || { totalReturned: 0, back: 0, sold: 0, lastReturnDate: null, events: [] };
          const sold = isLoanSoldNote(ret.note);
          existing.totalReturned += (it.qty || 0);
          if (sold) existing.sold += it.qty || 0;
          else existing.back += it.qty || 0;
          existing.events.push({ created_at: ret.created_at, day: ymd(ret.created_at), qty: it.qty || 0, sold });
          const retDate = ret.created_at;
          if (!existing.lastReturnDate || retDate > existing.lastReturnDate) {
            existing.lastReturnDate = retDate;
          }
          returnMap.set(pid, existing);
        }
      }

      // A return / sale line shows whose loan it closed: the borrower of its loan.
      // Of a loan in this list it opens under that loan, so it isn't a line of its own.
      const listedLoans = new Set(loanTxIds);
      const borrowerOf = new Map(
        filtered.filter((r) => r.tx.type === "loan").map((r) => [r.tx.id, r.tx.borrower_name || ""])
      );
      const otherLoans = [...new Set(
        filtered
          .filter((r) => r.tx.type === "loan_return" && r.tx.parent_tx_id && !borrowerOf.has(r.tx.parent_tx_id))
          .map((r) => r.tx.parent_tx_id)
      )];
      for (let i = 0; i < otherLoans.length; i += 100) {
        const { data, error: loanErr } = await supabase
          .from("transactions")
          .select("id, borrower_name")
          .in("id", otherLoans.slice(i, i + 100));
        if (loanErr) break; // only the name is missing then
        for (const loan of data || []) borrowerOf.set(loan.id, loan.borrower_name || "");
      }

      return filtered
        .map((r) => {
          const isLoan = r.tx.type === "loan";
          const retInfo = isLoan ? (returnMap.get(r.tx.id) || { totalReturned: 0, back: 0, sold: 0, lastReturnDate: null, events: [] }) : null;
          let status = null;
          let returnDate = null;

          if (isLoan) {
            const returned = retInfo.totalReturned;
            if (returned >= r.qty) {
              status = "closed";
              returnDate = retInfo.lastReturnDate ? ymd(retInfo.lastReturnDate) : null;
            } else if (returned > 0) {
              status = "partial";
              returnDate = retInfo.lastReturnDate ? ymd(retInfo.lastReturnDate) : null;
            } else {
              status = "active";
            }
          }

          return {
            id: r.id,
            day: ymd(r.tx.created_at),
            type: r.tx.type,
            qty: r.qty,
            borrower_name: isLoan ? r.tx.borrower_name || "" : borrowerOf.get(r.tx.parent_tx_id) || "",
            status,
            returnDate,
            returned: retInfo ? retInfo.totalReturned : 0,
            // of a loan: how much came back and how much was sold (paid for)
            returned_back: retInfo ? retInfo.back : 0,
            sold_qty: retInfo ? retInfo.sold : 0,
            events: retInfo ? [...retInfo.events].sort((a, b) => (a.created_at < b.created_at ? -1 : 1)) : [],
            parent_listed: !isLoan && listedLoans.has(r.tx.parent_tx_id),
            // a loan_return line that was a sale (money received), not goods back
            sold: !isLoan && isLoanSoldNote(r.tx.note),
            created_at: r.tx.created_at,
          };
        })
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)); // newest first, also within a day
    } catch (e) {
      log("searchLoanProductHistory error", e.message || String(e));
      return [];
    }
  }

  /* --------------------------- CART / UI LOGIC --------------------------- */

  // Called internally once source + qty is confirmed
  function addToCart(row, sourceLocationId, sourceLocationName, maxQty, initialQty, needsApproval) {
    const cartKey = `${row.product_id}:${sourceLocationId}`;
    setCart((curr) => {
      const i = curr.findIndex((x) => x.cart_key === cartKey);
      if (i >= 0) {
        const next = [...curr];
        const merged = Math.min(next[i].qty + (initialQty ?? 1), maxQty);
        next[i] = { ...next[i], maxQty, qty: merged };
        return next;
      }
      return [
        ...curr,
        {
          cart_key: cartKey,
          product_id: row.product_id,
          source_location_id: sourceLocationId,
          source_label: sourceLocationName,
          needs_approval: !!needsApproval,
          name: row.name,
          sku: row.sku,
          maxQty,
          qty: initialQty ?? 1,
        },
      ];
    });
  }

  // Called by the product table's Add button — always shows qty input modal
  function handleAddProduct(row) {
    const sources = (row.sources || []).filter((s) => s.qty > 0);
    if (sources.length === 0) return;
    setSourcePicker({ row, sources });
  }

  function setCartQty(cartKey, qty) {
    setCart((curr) =>
      curr.map((l) =>
        l.cart_key === cartKey
          ? { ...l, qty: Math.max(0, Math.min(qty, l.maxQty ?? qty)) }
          : l
      )
    );
  }

  function removeFromCart(cartKey) {
    setCart((curr) => curr.filter((l) => l.cart_key !== cartKey));
  }

  // Tumba set: lines asked from a warehouse; a tumba with no rakovina there comes without it
  const confirmRequestLines = (lines) =>
    confirmSetLines(
      lines.map((l) => ({ productId: l.product_id, name: l.name, sourceLocationId: l.source_location_id, qty: l.qty })),
      branchLocationId
    );

  // A failed call. No answer at all (connection lost): the server may have saved it,
  // so the seller must look before pressing again, or it is sold twice.
  const callError = (res) =>
    res.status === 0 ? new Error(t("branchOperations.errors.noAnswer")) : res.error;

  // What went through leaves the cart at once; only what failed stays in it
  const dropFromCart = (lines) => {
    const keys = new Set(lines.map((l) => l.cart_key));
    setCart((curr) => curr.filter((l) => !keys.has(l.cart_key)));
  };

  // One request (sale / loan from another location) with its lines
  async function sendRequest(fields, sourceId, items) {
    const res = await supabase.from("branch_requests").insert(fields).select("id").single();
    if (res.error) throw callError(res);
    const lines = await supabase.from("branch_request_items").insert(
      items.map((item) => ({
        request_id: res.data.id,
        product_id: item.product_id,
        source_location_id: sourceId,
        requested_qty: item.qty,
        status: "requested",
      }))
    );
    if (lines.error) {
      // an empty request must not wait at the warehouse (best effort)
      if (lines.status !== 0) await supabase.from("branch_requests").delete().eq("id", res.data.id);
      throw callError(lines);
    }
    dropFromCart(items);
  }

  function showCommitError(e, someDone) {
    const msg = e.message || String(e);
    setErr(someDone ? `${t("branchOperations.errors.partSaved")}\n${msg}` : msg);
    if (someDone) refreshCatalog({ silent: true });
  }

  async function commitSale() {
    if (committing) return;
    setCommitting(true);
    let someDone = false;
    try {
      if (!cartValid) throw new Error(t("branchOperations.errors.checkQuantities"));

      const ownItems      = cart.filter((l) => !l.needs_approval);
      const approvalItems = cart.filter((l) => l.needs_approval);
      if (approvalItems.length > 0 && !(await confirmRequestLines(approvalItems))) return;

      // ── Pre-commit stock validation (own branch items only) ──
      if (ownItems.length > 0) {
        const { data: freshStock, error: stockErr } = await supabase
          .from("product_list")
          .select("product_id, quantity")
          .eq("location_id", branchLocationId)
          .eq("status", "available")
          .in("product_id", ownItems.map((l) => l.product_id));
        if (stockErr) throw stockErr;

        const stockMap = new Map((freshStock || []).map((r) => [r.product_id, r.quantity]));
        const issues = [];
        for (const item of ownItems) {
          const available = stockMap.get(item.product_id) ?? 0;
          if (item.qty > available) {
            issues.push(t("branchOperations.errors.stockItemIssue", { name: item.name, available, qty: item.qty }));
          }
        }
        if (issues.length > 0) throw new Error(t("branchOperations.errors.stockChanged") + ":\n" + issues.join("\n"));

        const payload = {
          note,
          items: ownItems.map((l) => ({
            product_id: l.product_id,
            qty: l.qty,
            source_location_id: l.source_location_id,
          })),
        };
        const res = await supabase.rpc("fn_branch_commit_sale", { p: payload });
        if (res.error) throw callError(res);
        dropFromCart(ownItems);
        someDone = true;
      }

      // ── Create branch requests for approval-needed items ──
      if (approvalItems.length > 0) {
        const { data: { user } } = await supabase.auth.getUser();

        // Group by source location — one request per source
        const bySource = new Map();
        for (const item of approvalItems) {
          if (!bySource.has(item.source_location_id)) bySource.set(item.source_location_id, []);
          bySource.get(item.source_location_id).push(item);
        }

        for (const [sourceId, items] of bySource.entries()) {
          await sendRequest(
            {
              to_location_id: branchLocationId,
              status: "sent",
              purpose: "sale",
              created_by: user?.id,
            },
            sourceId,
            items
          );
          someDone = true;
        }
      }

      // ── Feedback ──
      if (ownItems.length > 0 && approvalItems.length > 0) {
        showOk(t("branchOperations.success.salePlusBranchRequest", { sold: ownItems.length, requested: approvalItems.length }));
      } else if (ownItems.length > 0) {
        showOk(t("branchOperations.success.saleCommittedSimple"));
      } else {
        showOk(t("branchOperations.success.approvalRequestSent", { count: approvalItems.length }));
      }

      setCart([]);
      setNote("");
      await refreshCatalog({ silent: true });
    } catch (e) {
      showCommitError(e, someDone);
    } finally {
      setCommitting(false);
    }
  }

  // A loan that went through only partly. Sending the rest again for the same
  // borrower joins that loan (one card in Active loans) instead of starting a new one.
  const unfinishedLoan = useRef(null); // { groupId, borrowerName } | null
  useEffect(() => {
    if (cart.length === 0) unfinishedLoan.current = null;
  }, [cart.length]);

  async function commitLoan() {
    if (committing) return;
    setCommitting(true);
    let someDone = false;
    let loanGroupId = null;
    try {
      if (!loanValid) throw new Error(t("branchOperations.errors.borrowerAndQtyRequired"));

      const ownItems      = cart.filter((l) => !l.needs_approval);
      const approvalItems = cart.filter((l) => l.needs_approval);
      if (approvalItems.length > 0 && !(await confirmRequestLines(approvalItems))) return;
      // One loan for this borrower, however many locations it comes from: the part
      // from our shelf and every loan request share this id (one card in Active loans).
      const unfinished = unfinishedLoan.current;
      loanGroupId = unfinished && unfinished.borrowerName === borrower.borrower_name
        ? unfinished.groupId
        : crypto.randomUUID();

      // ── Commit own branch loan items immediately ──
      if (ownItems.length > 0) {
        const { data: freshStock, error: stockErr } = await supabase
          .from("product_list")
          .select("product_id, quantity")
          .eq("location_id", branchLocationId)
          .eq("status", "available")
          .in("product_id", ownItems.map((l) => l.product_id));
        if (stockErr) throw stockErr;

        const stockMap = new Map((freshStock || []).map((r) => [r.product_id, r.quantity]));
        const issues = [];
        for (const item of ownItems) {
          const available = stockMap.get(item.product_id) ?? 0;
          if (item.qty > available) {
            issues.push(t("branchOperations.errors.stockItemIssue", { name: item.name, available, qty: item.qty }));
          }
        }
        if (issues.length > 0) throw new Error(t("branchOperations.errors.stockChanged") + ":\n" + issues.join("\n"));

        const payload = {
          note,
          loan_group_id: loanGroupId,
          borrower_name: borrower.borrower_name,
          borrower_phone: borrower.borrower_phone || null,
          borrower_store_no: borrower.borrower_store_no || null,
          due_date: borrower.due_date,
          items: ownItems.map((l) => ({
            product_id: l.product_id,
            qty: l.qty,
            source_location_id: l.source_location_id,
          })),
        };
        const res = await supabase.rpc("fn_branch_commit_loan", { p: payload });
        if (res.error) throw callError(res);
        dropFromCart(ownItems);
        someDone = true;
      }

      // ── Create branch requests for approval-needed loan items ──
      if (approvalItems.length > 0) {
        const { data: { user } } = await supabase.auth.getUser();

        const bySource = new Map();
        for (const item of approvalItems) {
          if (!bySource.has(item.source_location_id)) bySource.set(item.source_location_id, []);
          bySource.get(item.source_location_id).push(item);
        }

        for (const [sourceId, items] of bySource.entries()) {
          await sendRequest(
            {
              to_location_id: branchLocationId,
              status: "sent",
              purpose: "loan",
              created_by: user?.id,
              loan_group_id: loanGroupId,
              // Store borrower info so it can be used when the branch accepts
              note: JSON.stringify({
                borrower_name:     borrower.borrower_name,
                borrower_phone:    borrower.borrower_phone     || null,
                borrower_store_no: borrower.borrower_store_no  || null,
                due_date:          borrower.due_date            || null,
                tx_note:           note                         || null,
              }),
            },
            sourceId,
            items
          );
          someDone = true;
        }
      }

      // ── Feedback ──
      if (ownItems.length > 0 && approvalItems.length > 0) {
        showOk(t("branchOperations.success.loanPlusBranchRequest", { loaned: ownItems.length, requested: approvalItems.length }));
      } else if (ownItems.length > 0) {
        showOk(t("branchOperations.success.loanCommittedSimple"));
      } else {
        showOk(t("branchOperations.success.approvalRequestSent", { count: approvalItems.length }));
      }

      unfinishedLoan.current = null;
      setCart([]);
      setNote("");
      setBorrower({
        borrower_name: "",
        borrower_phone: "",
        borrower_store_no: "",
        due_date: todayPlus(3),
      });
      await refreshCatalog({ silent: true });
      // Refresh pending so the new request appears in the Pending tab immediately
      if (approvalItems.length > 0) loadLoanPendingRequests();
    } catch (e) {
      showCommitError(e, someDone);
      if (someDone) {
        unfinishedLoan.current = { groupId: loanGroupId, borrowerName: borrower.borrower_name };
        loadLoanPendingRequests();
      }
    } finally {
      setCommitting(false);
    }
  }

  /* ------------------------- ACTIVE LOANS ------------------------------ */
  // One card per loan: all its parts (from our shelf, and every accepted loan
  // request) share loan_group_id. Loans made before groups existed, and loan
  // requests without a group, are their own card. Items still waiting at other
  // locations are shown in the same card.
  async function loadActiveLoans({ silent = false } = {}) {
    if (!silent) setActiveLoansLoading(true);
    try {
      if (!silent) setErr("");
      const loc = await getBranchLocation();
      const sinceISO = oneYearAgoISO();

      const [txRes, reqRes] = await Promise.all([
        supabase
          .from("transactions")
          .select(
            `id, type, status, created_at, note, borrower_name, borrower_phone, borrower_store_no, due_date, loan_group_id,
             transaction_items ( id, product_id, qty, source_location_id, product:products ( name, sku ),
                                 source_location:source_location_id ( location_name ) )`
          )
          .eq("type", "loan")
          .eq("status", "committed")
          .eq("location_id", loc.id)
          .gte("created_at", sinceISO)
          .order("created_at", { ascending: true }),
        supabase
          .from("branch_requests")
          .select(`
            id, status, created_at, note, loan_group_id,
            items:branch_request_items (
              id, requested_qty, approved_qty, status,
              product:product_id ( id, name, sku ),
              source_location:source_location_id ( id, location_name )
            )
          `)
          .eq("to_location_id", loc.id)
          .eq("purpose", "loan")
          .in("status", ["sent", "approved"])
          .order("created_at", { ascending: true }),
      ]);
      if (txRes.error) throw txRes.error;
      if (reqRes.error) throw reqRes.error;
      const txs = txRes.data || [];
      const reqs = reqRes.data || [];

      const returnedMap = await fetchReturnedSums(txs.map((t) => t.id));

      const groups = new Map();
      const groupOf = (key) => {
        if (!groups.has(key)) groups.set(key, { key, parts: [], requests: [] });
        return groups.get(key);
      };
      for (const tx of txs) groupOf(tx.loan_group_id || tx.id).parts.push(tx);
      for (const r of reqs) groupOf(r.loan_group_id || `req:${r.id}`).requests.push(r);

      const metaOf = (r) => {
        try { return JSON.parse(r.note || "{}") || {}; } catch { return {}; }
      };

      const loans = [...groups.values()].map(({ key, parts, requests }) => {
        const first = parts[0] || null;
        const meta = requests[0] ? metaOf(requests[0]) : {};
        const items = parts.flatMap((tx) =>
          (tx.transaction_items || []).map((item) => {
            const sums = returnedMap.get(tx.id)?.get(item.product_id) || { total: 0, returned: 0, sold: 0 };
            return {
              id: item.id,
              key: `${tx.id}:${item.id}`,
              tx_id: tx.id, // returns and sales are recorded against this part
              product_id: item.product_id,
              name: item.product?.name || "",
              sku: item.product?.sku || "",
              source_name: item.source_location_id && item.source_location_id !== loc.id
                ? item.source_location?.location_name || ""
                : "",
              qty: item.qty,
              sold: sums.sold || 0,
              returned: sums.returned || 0,
              remaining: Math.max(0, item.qty - sums.total),
            };
          })
        );
        const waiting = requests.flatMap((r) =>
          (r.items || [])
            .filter((i) => ["requested", "approved", "rejected"].includes(i.status))
            .map((i) => ({
              id: i.id,
              request: r,
              item: i,
              name: i.product?.name || "",
              sku: i.product?.sku || "",
              qty: i.approved_qty ?? i.requested_qty,
              status: i.status,
              source_name: i.source_location?.location_name || "",
            }))
        );
        const hasRemaining = items.some((i) => i.remaining > 0);
        const hasWaiting = waiting.some((w) => w.status === "requested" || w.status === "approved");
        return {
          id: key,
          part_ids: parts.map((tx) => tx.id),
          note_tx_id: first?.id || null, // the loan's note lives on its first part
          requests,
          created_at: first?.created_at || requests[0]?.created_at,
          borrower_name: first?.borrower_name || meta.borrower_name || "",
          borrower_phone: first?.borrower_phone || meta.borrower_phone || "",
          borrower_store_no: first?.borrower_store_no || meta.borrower_store_no || "",
          due_date: first ? first.due_date : meta.due_date || null,
          note: first ? first.note : meta.tx_note || "",
          items,
          waiting,
          is_completed: !hasRemaining && !hasWaiting,
        };
      });

      setActiveLoans(loans.filter((loan) => loan.items.length > 0 || loan.waiting.length > 0));
    } catch (e) {
      if (silent) return; // keep what is on screen
      setErr(e.message || String(e));
      setActiveLoans([]);
    } finally {
      if (!silent) setActiveLoansLoading(false);
    }
  }

  // Waiting loan requests keep the borrower details in their note (JSON): keep
  // them in step with the loan, for parts accepted before any part exists.
  async function updateWaitingRequestsMeta(loan, changes) {
    for (const r of loan.requests || []) {
      let meta = {};
      try { meta = JSON.parse(r.note || "{}") || {}; } catch { meta = {}; }
      const { error } = await supabase
        .from("branch_requests")
        .update({ note: JSON.stringify({ ...meta, ...changes }) })
        .eq("id", r.id);
      if (error) throw error;
    }
  }

  async function updateLoanNote(loan, newNote) {
    try {
      setErr("");
      if (loan.note_tx_id) {
        const { error } = await supabase.rpc("fn_update_loan_note", {
          p_loan_id: loan.note_tx_id,
          p_note: newNote,
        });
        if (error) throw error;
      } else {
        await updateWaitingRequestsMeta(loan, { tx_note: newNote || null });
      }
      showOk(t("branchOperations.success.noteUpdated"));
      loadActiveLoans(); // Refresh
    } catch (e) {
      setErr(e.message || String(e));
    }
  }

  async function updateLoanDueDate(loan, newDueDate) {
    try {
      setErr("");
      for (const id of loan.part_ids || []) {
        const { error } = await supabase.rpc("fn_update_loan_due_date", {
          p_loan_id: id,
          p_due_date: newDueDate,
        });
        if (error) throw error;
      }
      await updateWaitingRequestsMeta(loan, { due_date: newDueDate || null });
      showOk(t("branchOperations.success.dueDateUpdated"));
      loadActiveLoans(); // Refresh
    } catch (e) {
      setErr(e.message || String(e));
    }
  }

  async function loadLoanHistory(day, { silent = false } = {}) {
    const req = ++loanHistoryReq.current;
    if (!silent) setLoanHistoryLoading(true);
    try {
      if (!silent) setErr("");
      const loc = await getBranchLocation();
      const startISO = startOfDayUTC(day);
      const endISO = nextDayUTC(day);

      const { data: txs, error } = await supabase
        .from("transactions")
        .select(
          `id, type, status, created_at, note, borrower_name, borrower_phone, borrower_store_no, due_date,
           transaction_items ( id, product_id, qty, product:products ( name, sku ) )`
        )
        .eq("type", "loan")
        .eq("status", "committed")
        .eq("location_id", loc.id)
        .gte("created_at", startISO)
        .lt("created_at", endISO)
        .order("created_at", { ascending: false });
      if (error) throw error;

      const parentIds = (txs || []).map((t) => t.id);
      const returnedMap = await fetchReturnedSums(parentIds);
      if (req !== loanHistoryReq.current) return; // a newer load (e.g. another day) is running

      const history = (txs || []).map((tx) => ({
        id: tx.id,
        created_at: tx.created_at,
        borrower_name: tx.borrower_name || "",
        borrower_phone: tx.borrower_phone || "",
        borrower_store_no: tx.borrower_store_no || "",
        due_date: tx.due_date,
        note: tx.note,
        items: (tx.transaction_items || []).map((item) => {
          const sums = returnedMap.get(tx.id)?.get(item.product_id) || { total: 0, returned: 0, sold: 0 };
          return {
            id: item.id,
            product_id: item.product_id,
            name: item.product?.name || "",
            sku: item.product?.sku || "",
            qty: item.qty,
            returned: sums.returned,
            sold: sums.sold,
            totalReturned: sums.total,
          };
        }),
      }));

      setLoanHistory(history);
    } catch (e) {
      if (silent || req !== loanHistoryReq.current) return; // keep what is on screen
      setErr(e.message || String(e));
      setLoanHistory([]);
    } finally {
      // the newest call ends the spinner (a quiet one may have replaced a normal one)
      if (req === loanHistoryReq.current) setLoanHistoryLoading(false);
    }
  }

  /* ── Loan pending requests ─────────────────────────────────────────────── */
  async function loadLoanPendingRequests() {
    try {
      const loc = await getBranchLocation();
      const { data: reqs, error } = await supabase
        .from("branch_requests")
        .select(`
          id, status, created_at, note,
          items:branch_request_items (
            id, requested_qty, approved_qty, status,
            product:product_id ( id, name, sku ),
            source_location:source_location_id ( id, location_name )
          )
        `)
        .eq("to_location_id", loc.id)
        .eq("purpose", "loan")
        .in("status", ["sent", "approved"])
        .order("created_at", { ascending: false });
      if (error) throw error;

      // Badge: items approved and on their way, waiting for us to accept
      const count = (reqs || []).reduce(
        (sum, r) => sum + (r.items || []).filter((i) => i.status === "approved").length,
        0
      );
      setPendingLoanTransfers(count);
    } catch {
      // non-critical
    }
  }

  // Accepts ALL approved items from a loan transfer request in a single transaction.
  // This ensures one loan card per request in Active Loans, not one per item.
  async function acceptLoanTransferRequest(req) {
    try {
      setErr("");

      // Collect all approved items from this request
      const approvedItems = (req.items || []).filter(
        (i) => i.status === "approved"
      );
      if (approvedItems.length === 0) throw new Error("No approved items to accept");

      // Atomic in DB: checks the items are still approved, records ONE loan with the
      // borrower details stored in the request, uses up in_transit, marks items fulfilled.
      const { error: loanErr } = await supabase.rpc("fn_branch_accept_loan_request", {
        p_request_id: req.id,
      });
      if (loanErr) throw loanErr;

      // Close the request once nothing in it is waiting or on its way
      const finalStatus = await closedRequestStatus(req.id);
      if (finalStatus) await supabase.from("branch_requests").update({ status: finalStatus }).eq("id", req.id);

      const totalQty = approvedItems.reduce((s, i) => s + (i.approved_qty ?? i.requested_qty ?? 0), 0);
      showOk(t("branchOperations.success.loanTransferAccepted", {
        qty: totalQty,
        name: approvedItems.length === 1
          ? approvedItems[0].product?.name
          : `${approvedItems.length} items`,
      }));
      await loadLoanPendingRequests();
      await loadActiveLoans();
      await refreshCatalog({ silent: true });
    } catch (e) {
      setErr(e.message || String(e));
      // It may have been accepted or reverted elsewhere: show the real state.
      loadLoanPendingRequests();
      loadActiveLoans();
    }
  }

  // The borrower doesn't need an item still coming from another location:
  // waiting → just cancelled; on its way → cancelled and its stock goes back to the source.
  async function cancelLoanWaitingItem(req, item) {
    try {
      setErr("");
      if (item.status === "approved") {
        const { error } = await supabase.rpc("fn_branch_request_revert_item", {
          p_item_id: item.id,
          p_cancel: true,
        });
        if (error) throw error;
      } else {
        const { data: cancelled, error } = await supabase
          .from("branch_request_items")
          .update({ status: "cancelled" })
          .eq("id", item.id)
          .eq("status", "requested")
          .select("id");
        if (error) throw error;
        if (!cancelled || cancelled.length === 0) throw new Error(t("branchRequests.toast.alreadyProcessed"));
      }
      const finalStatus = await closedRequestStatus(req.id);
      if (finalStatus) await supabase.from("branch_requests").update({ status: finalStatus }).eq("id", req.id);
      showOk(t("branchOperations.activeLoans.waitingCancelled"));
    } catch (e) {
      setErr(e.message || String(e));
    } finally {
      loadLoanPendingRequests();
      loadActiveLoans({ silent: true });
      refreshCatalog({ silent: true });
    }
  }

  // Count sale-purpose transfers that have been approved by the warehouse
  // but not yet accepted by this branch — drives the red notification badge.
  async function loadPendingSaleTransfers() {
    try {
      const loc = await getBranchLocation();
      // Step 1: get all sale-purpose requests for this branch in actionable states
      const { data: saleReqs } = await supabase
        .from("branch_requests")
        .select("id")
        .eq("purpose", "sale")
        .eq("to_location_id", loc.id)
        .in("status", ["approved", "completed", "closed"]);

      if (!saleReqs || saleReqs.length === 0) {
        setPendingSaleTransfers(0);
        return;
      }

      // Step 2: count items with status "approved" (warehouse approved, branch hasn't accepted yet)
      const reqIds = saleReqs.map((r) => r.id);
      const { count } = await supabase
        .from("branch_request_items")
        .select("id", { count: "exact", head: true })
        .in("request_id", reqIds)
        .eq("status", "approved");

      setPendingSaleTransfers(count || 0);
    } catch {
      // non-critical — badge just won't show
    }
  }

  async function loadSaleHistory(day, { silent = false } = {}) {
    const req = ++saleHistoryReq.current;
    if (!silent) setSaleHistoryLoading(true);
    try {
      if (!silent) setErr("");
      const loc = await getBranchLocation();
      const startISO = startOfDayUTC(day);
      const endISO = nextDayUTC(day);

      // All committed sales — including those created by fn_branch_accept_transfer.
      // Transfer-accepted sales are real sales with transaction IDs and must be
      // returnable just like direct sales.
      const { data: txs, error } = await supabase
        .from("transactions")
        .select(
          `id, type, status, created_at, note,
           transaction_items ( id, product_id, qty,
             product:products ( name, sku ),
             source_location:source_location_id ( id, location_name )
           )`
        )
        .eq("type", "sale")
        .eq("status", "committed")
        .eq("location_id", loc.id)
        .gte("created_at", startISO)
        .lt("created_at", endISO)
        .order("created_at", { ascending: false });
      if (error) throw error;

      const parentIds = (txs || []).map((t) => t.id);
      const returnedMap = await fetchReturnedSums(parentIds);

      const history = (txs || []).map((tx) => ({
        id: tx.id,
        created_at: tx.created_at,
        note: tx.note,
        items: (tx.transaction_items || []).map((item) => {
          const sums = returnedMap.get(tx.id)?.get(item.product_id) || { total: 0, returned: 0, sold: 0 };
          return {
            id: item.id,
            product_id: item.product_id,
            name: item.product?.name || "",
            sku: item.product?.sku || "",
            qty: item.qty,
            returned: sums.total,
            remaining: Math.max(0, item.qty - sums.total),
            source_location: item.source_location || null,
          };
        }),
      }));

      // Sale-purpose branch requests created on this day (any status)
      const { data: reqs, error: reqErr } = await supabase
        .from("branch_requests")
        .select(`
          id, status, created_at,
          items:branch_request_items (
            id, requested_qty, approved_qty, status,
            product:product_id ( id, name, sku ),
            source_location:source_location_id ( id, location_name )
          )
        `)
        .eq("to_location_id", loc.id)
        .eq("purpose", "sale")
        // Keep rejected/closed requests too, so rejected items stay visible and
        // actionable (close / resend). The timeline filters out requests whose
        // items are all fulfilled/cancelled, so this won't clutter the view.
        .not("status", "in", "(cancelled)")
        .gte("created_at", startISO)
        .lt("created_at", endISO)
        .order("created_at", { ascending: false });
      if (reqErr) throw reqErr;

      if (req !== saleHistoryReq.current) return; // a newer load (e.g. another day) is running
      setSaleHistory(history);
      setSalePendingRequests(reqs || []);

    } catch (e) {
      if (silent || req !== saleHistoryReq.current) return; // keep what is on screen
      setErr(e.message || String(e));
      setSaleHistory([]);
      setSalePendingRequests([]);
    } finally {
      // the newest call ends the spinner (a quiet one may have replaced a normal one)
      if (req === saleHistoryReq.current) setSaleHistoryLoading(false);
    }
  }

  async function loadSaleMonthData(month) {
    saleMonthRef.current = month;
    try {
      const loc = await getBranchLocation();
      const y = month.getFullYear();
      const m = month.getMonth();
      const startISO = new Date(y, m, 1).toISOString();
      const endISO   = new Date(y, m + 1, 1).toISOString();

      // Fetch pending sale requests with item statuses to determine ready vs waiting
      const { data: reqs } = await supabase
        .from("branch_requests")
        .select(`created_at, status, items:branch_request_items ( status, request_id )`)
        .eq("to_location_id", loc.id)
        .eq("purpose", "sale")
        // Keep rejected/closed requests too, so rejected items stay visible and
        // actionable (close / resend). The timeline filters out requests whose
        // items are all fulfilled/cancelled, so this won't clutter the view.
        .not("status", "in", "(cancelled)")
        .gte("created_at", startISO)
        .lt("created_at", endISO);

      const readySet   = new Set(); // red  — has at least one item approved or rejected
      const waitingSet = new Set(); // yellow — only waiting items, nothing ready or rejected

      for (const req of reqs || []) {
        const day = req.created_at.slice(0, 10);
        const active = (req.items || []).filter(it => !isItemDone(it));
        if (!active.length) continue;
        const isReady = active.some(it => it.status === "approved" || it.status === "rejected");
        if (isReady) readySet.add(day);
        else waitingSet.add(day);
      }

      // A day with a ready/rejected request → red only (not yellow too)
      for (const day of readySet) waitingSet.delete(day);

      if (month !== saleMonthRef.current) return; // the calendar moved to another month meanwhile
      setSaleMonthDays({ sales: readySet, pending: waitingSet });
    } catch { /* ignore — dots are cosmetic */ }
  }

  async function convertLoanToSale(loan, item, qty) {
    try {
      setErr("");
      setOk("");
      if (qty <= 0 || qty > item.remaining) {
        throw new Error("Invalid quantity");
      }

      // Mark items as sold from loan
      // Backend will also create a sale transaction for Sale History
      const payload = {
        note: "Sold (money received)",
        return_kind: "loan_return",
        parent_tx_id: item.tx_id || loan.id,
        no_stock_return: true, // Tell backend NOT to return stock + create sale record
        items: [
          {
            product_id: item.product_id,
            qty: qty,
          },
        ],
      };
      const { error } = await supabase.rpc("fn_branch_commit_return", {
        p: payload,
      });
      if (error) throw error;

      showOk(t("branchOperations.success.markedSold", { qty }));
      loadActiveLoans(); // Refresh
    } catch (e) {
      setErr(e.message || String(e));
    }
  }

  async function sellAllLoanItems(loan) {
    try {
      setErr("");
      setOk("");
      
      // Get all items with remaining quantity
      const itemsToSell = (loan.items || []).filter(i => (i.remaining || 0) > 0);
      if (itemsToSell.length === 0) {
        throw new Error("No items to sell");
      }

      // Sell each item - backend will create sale transaction for each
      for (const item of itemsToSell) {
        const payload = {
          note: "Sold (all items)",
          return_kind: "loan_return",
          parent_tx_id: item.tx_id || loan.id,
          no_stock_return: true, // Backend also creates sale record
          items: [
            {
              product_id: item.product_id,
              qty: item.remaining,
            },
          ],
        };
        const { error } = await supabase.rpc("fn_branch_commit_return", {
          p: payload,
        });
        if (error) throw error;
      }

      const totalQty = itemsToSell.reduce((sum, i) => sum + i.remaining, 0);
      showOk(t("branchOperations.success.soldAll", { qty: totalQty, name: loan.borrower_name }));
      loadActiveLoans(); // Refresh
    } catch (e) {
      setErr(e.message || String(e));
    }
  }

  // The quantity is typed once, in the location window (up to what is still out)
  function markLoanReturned(loan, item) {
    if (!(item.remaining > 0)) return;
    const returnItem = {
      product_id: item.product_id,
      name: item.product?.name || item.name || "",
      sku: item.product?.sku || item.sku || "",
      qty: item.remaining, // the most that can come back
      return_kind: "loan_return",
      parent_tx_id: item.tx_id || loan.id,
    };
    setRetDestModal({
      items: [returnItem],
      onConfirm: async (destinations, retNote, totals) => {
        const qty = totals.get(item.product_id) || 0;
        if (qty <= 0) return;
        try {
          await processReturnWithDestinations([{ ...returnItem, qty }], destinations, retNote);
          setRetDestModal(null);
          showOk(t("branchOperations.success.returnedItems", { qty }));
          loadActiveLoans();
          await refreshCatalog({ silent: true });
        } catch (e) {
          setErr(e.message || String(e));
          throw e; // lets the dialog re-enable Confirm; nothing was saved, so a retry is safe
        }
      },
    });
  }

  async function cancelSaleTransferItem(req, item) {
    try {
      setErr("");
      if (item.status === "approved") {
        // Approved: stock already moved to in_transit — revert it atomically
        const { error } = await supabase.rpc("fn_branch_request_revert_item", {
          p_item_id: item.id,
          p_cancel: true,
        });
        if (error) throw error;
      } else {
        // Requested: no stock moved yet — cancel only if still in requested state
        // (guards against a race where warehouse approves at the same instant)
        const { data: updated, error } = await supabase
          .from("branch_request_items")
          .update({ status: "cancelled" })
          .eq("id", item.id)
          .eq("status", "requested")
          .select("id");
        if (error) throw error;
        if (!updated || updated.length === 0)
          throw new Error("Item was already processed by the warehouse, please refresh.");
      }

      // Close the whole request if no active items remain
      const { data: remaining } = await supabase
        .from("branch_request_items")
        .select("id")
        .eq("request_id", req.id)
        .not("status", "in", DONE_ITEM_FILTER);
      if (!remaining || remaining.length === 0) {
        await supabase
          .from("branch_requests")
          .update({ status: "cancelled" })
          .eq("id", req.id);
      }

      // Remove item from local pending state instantly
      setSalePendingRequests(prev =>
        prev.map(r => {
          if (r.id !== req.id) return r;
          const updated = r.items.map(i =>
            i.id === item.id ? { ...i, status: "cancelled" } : i
          );
          const allDone = updated.every(isItemDone);
          return allDone ? null : { ...r, items: updated };
        }).filter(Boolean)
      );

      loadPendingSaleTransfers();
    } catch (e) {
      setErr(e.message || String(e));
    }
  }

  // Dismiss a REJECTED sale-transfer item: no stock moved (it was rejected),
  // so just mark it cancelled to drop it from the pending list.
  async function closeSaleRequestItem(req, item) {
    try {
      setErr("");
      // Guard on status='rejected': this must NEVER cancel an 'approved' item,
      // which would orphan its destination in_transit / source stock. If the
      // line isn't actually rejected (stale UI / race) this is a no-op.
      const { data: cancelled, error } = await supabase
        .from("branch_request_items")
        .update({ status: "cancelled" })
        .eq("id", item.id)
        .eq("status", "rejected")
        .select("id");
      if (error) throw error;
      if (!cancelled || cancelled.length === 0) {
        loadPendingSaleTransfers();
        return; // wasn't rejected — leave request + stock untouched
      }

      // Recompute the request status ONLY when nothing actionable remains.
      // Closing one item never cancels a request that still has active items.
      const { data: allItems } = await supabase
        .from("branch_request_items")
        .select("status")
        .eq("request_id", req.id);
      const rows = allItems || [];
      // Rejected items are still actionable (close / resend) — keep the request
      // visible until they're resolved. Only finished items (isItemDone) count as done.
      const active = rows.filter((i) => !isItemDone(i));
      if (active.length === 0) {
        // 'closed' if a real sale was fulfilled in this request, else 'cancelled'.
        const hasFulfilled = rows.some((i) => i.status === "fulfilled");
        await supabase
          .from("branch_requests")
          .update({ status: hasFulfilled ? "closed" : "cancelled" })
          .eq("id", req.id);
      }

      setSalePendingRequests(prev =>
        prev.map(r => {
          if (r.id !== req.id) return r;
          const updated = r.items.map(i => (i.id === item.id ? { ...i, status: "cancelled" } : i));
          const allDone = updated.every(isItemDone);
          return allDone ? null : { ...r, items: updated };
        }).filter(Boolean)
      );

      loadPendingSaleTransfers();
    } catch (e) {
      setErr(e.message || String(e));
    }
  }

  // Resend a rejected sale item by reusing the sell flow: open the existing
  // source/qty picker pre-seeded with this product (all locations that have it
  // in stock, including the one that rejected it). It then goes through the
  // normal cart + commit pipeline, creating a fresh sale request.
  function resendRejectedItem(req, item) {
    const pid = item.product?.id || item.product_id;
    const row = catalog.find((r) => r.product_id === pid);
    // All locations with stock — current branch (sell directly) AND other
    // locations (re-request). Nothing hidden.
    const sources = (row?.sources || []).filter((s) => s.qty > 0);
    if (!row || sources.length === 0) {
      setErr(t("branchOperations.saleHistory.noResendSource"));
      return;
    }
    setSourcePicker({ row, sources, resendItem: { req, item } });
  }

  // Resend a rejected sale line DIRECTLY (no cart), dated to the ORIGINAL day:
  //   - current branch    → commit a real sale (deducts own stock)
  //   - other branch / wh → create a fresh sale request
  // Then drop the old rejected line and refresh that day.
  async function commitResend(selections, ctx) {
    try {
      setErr("");
      const { data: { user } } = await supabase.auth.getUser();
      const originalDay = ctx.req.created_at;
      const productId = ctx.item.product?.id || ctx.item.product_id;

      const own = selections.filter((s) => !s.needsApproval);    // current location → sale
      const others = selections.filter((s) => s.needsApproval);  // other location → request

      // Current location → commit the sale dated to the original day. The RPC
      // stamps transactions.created_at from p.created_at (inside SECURITY
      // DEFINER, so it's reliable regardless of RLS).
      if (own.length > 0) {
        const { error: saleErr } = await supabase.rpc("fn_branch_commit_sale", {
          p: {
            note: "",
            created_at: originalDay,
            items: own.map((sel) => ({
              product_id: productId,
              qty: sel.selectedQty,
              source_location_id: sel.locationId,
            })),
          },
        });
        if (saleErr) throw saleErr;
      }

      // Other locations → create requests dated to the original day.
      for (const sel of others) {
        const { data: request, error: reqErr } = await supabase
          .from("branch_requests")
          .insert({
            to_location_id: branchLocationId,
            status: "sent",
            purpose: "sale",
            created_by: user?.id,
            created_at: originalDay,
          })
          .select("id")
          .single();
        if (reqErr) throw reqErr;
        const { error: itemErr } = await supabase
          .from("branch_request_items")
          .insert({
            request_id: request.id,
            product_id: productId,
            source_location_id: sel.locationId,
            requested_qty: sel.selectedQty,
            status: "requested",
          });
        if (itemErr) throw itemErr;
      }

      await closeSaleRequestItem(ctx.req, ctx.item); // drop the old rejected line
      showOk(
        own.length > 0
          ? t("branchOperations.success.saleCommittedSimple")
          : t("branchOperations.success.approvalRequestSent", { count: others.length })
      );
      await loadSaleHistory(new Date(originalDay)); // refresh the original day
      await refreshCatalog({ silent: true });        // own-branch sale changed stock
    } catch (e) {
      setErr(e.message || String(e));
    }
  }

  async function acceptTransferRequest(req, item) {
    try {
      setErr("");
      // For the on-screen update only; the database uses the request's own quantity.
      const acceptQty = item.approved_qty ?? item.requested_qty;
      const productId = item.product?.id;

      // 1. Atomic in DB: checks the item is still approved, records the sale (dated to the
      //    request's day, no stock deduction), uses up in_transit, marks the item fulfilled.
      const { data: txId, error: saleErr } = await supabase.rpc("fn_branch_accept_sale_item", {
        p_item_id: item.id,
      });
      if (saleErr) throw saleErr;

      // 2. Close the request once every item is accepted or cancelled (a rejected
      //    item keeps it open: it can still be closed or resent)
      const { data: remaining } = await supabase
        .from("branch_request_items")
        .select("id")
        .eq("request_id", req.id)
        .not("status", "in", DONE_ITEM_FILTER);
      if (!remaining || remaining.length === 0) {
        await supabase.from("branch_requests").update({ status: "closed" }).eq("id", req.id);
      }

      // 3. Remove accepted item from pending list (local state — no reload)
      setSalePendingRequests(prev =>
        prev.map(r => {
          if (r.id !== req.id) return r;
          const updatedItems = r.items.map(i => i.id === item.id ? { ...i, status: "fulfilled" } : i);
          const allDone = updatedItems.every(isItemDone);
          return allDone ? null : { ...r, items: updatedItems };
        }).filter(Boolean)
      );

      // 4. Fetch just the new transaction (single row) to get real IDs for returns
      let newEntry = null;
      if (txId) {
        const { data: newTx } = await supabase
          .from("transactions")
          .select("id, created_at, note, transaction_items(id, product_id, qty, product:products(name, sku), source_location:source_location_id(id, location_name))")
          .eq("id", txId)
          .single();
        if (newTx) {
          newEntry = {
            id: newTx.id,
            created_at: newTx.created_at,
            note: newTx.note,
            items: (newTx.transaction_items || []).map(i => ({
              id: i.id,
              product_id: i.product_id,
              name: i.product?.name || "",
              sku: i.product?.sku || "",
              qty: i.qty,
              returned: 0,
              remaining: i.qty,
              source_location: i.source_location || null,
            })),
          };
        }
      }

      // 5. Merge into sale history local state — add qty if same product exists, else prepend
      setSaleHistory(prev => {
        let merged = false;
        const updated = prev.map(tx => {
          if (merged) return tx; // already merged into first match — skip the rest
          const matchIdx = tx.items.findIndex(i => i.product_id === productId);
          if (matchIdx === -1) return tx;
          merged = true;
          return {
            ...tx,
            items: tx.items.map((i, idx) =>
              idx === matchIdx
                ? { ...i, qty: i.qty + acceptQty, remaining: i.remaining + acceptQty }
                : i
            ),
          };
        });
        if (merged) return updated;
        // Not found — prepend new entry
        const fallback = newEntry || {
          id: `pending-${Date.now()}`,
          created_at: new Date().toISOString(),
          note: `Transfer accepted from ${item.source_location?.location_name || "external location"}`,
          items: [{
            id: `pending-item-${Date.now()}`,
            product_id: productId,
            name: item.product?.name || "",
            sku: item.product?.sku || "",
            qty: acceptQty,
            returned: 0,
            remaining: acceptQty,
          }],
        };
        return [fallback, ...prev];
      });

      showOk(t("branchOperations.success.transferAccepted", { qty: acceptQty, name: item.product?.name }));
      refreshCatalog({ silent: true });
      loadPendingSaleTransfers();
    } catch (e) {
      setErr(e.message || String(e));
      // It may have been accepted or reverted elsewhere: show the real state.
      loadSaleHistory(saleHistoryDay || new Date());
      loadPendingSaleTransfers();
    }
  }

  /* ─── shared: process a confirmed return with destinations ─── */
  async function processReturnWithDestinations(items, destinations, retNote) {
    const loc = await getBranchLocation();

    // Returned qty per parent sale/loan
    const byParent = new Map(); // parent_tx_id -> [{ product_id, qty }]
    for (const item of items) {
      const list = byParent.get(item.parent_tx_id) || [];
      list.push({ product_id: item.product_id, qty: item.qty });
      byParent.set(item.parent_tx_id, list);
    }

    // Part sent on to other locations. Destinations are per product, and one product
    // can span several parent sales, so read them once per product.
    const transfersByDest = new Map(); // to_location_id -> [{ product_id, qty }]
    for (const productId of new Set(items.map((i) => i.product_id))) {
      for (const dest of destinations.get(productId) || []) {
        if (dest.location_id !== loc.id && dest.qty > 0) {
          const list = transfersByDest.get(dest.location_id) || [];
          list.push({ product_id: productId, qty: dest.qty });
          transfersByDest.set(dest.location_id, list);
        }
      }
    }

    // One database transaction: the return and the transfers are saved together or
    // not at all, so retrying after an error can't save the return twice.
    const { error } = await supabase.rpc("fn_branch_return_and_transfer", {
      p: {
        note: retNote || "Return",
        return_kind: items[0]?.return_kind,
        transactions: [...byParent.entries()].map(([parent_tx_id, list]) => ({
          parent_tx_id,
          items: list,
        })),
        transfers: [...transfersByDest.entries()].map(([to_location_id, list]) => ({
          to_location_id,
          note: retNote ? `Return: ${retNote}` : "Returned goods transfer",
          items: list,
        })),
      },
    });
    if (error) throw error;
  }

  async function commitSaleReturn(sale, item, qty, destinations, retNote) {
    const returnItem = {
      product_id: item.product_id,
      name: item.name,
      sku: item.sku || "",
      qty,
      return_kind: "sale_return",
      parent_tx_id: sale.id,
    };
    try {
      await processReturnWithDestinations([returnItem], destinations, retNote);
      showOk(t("branchOperations.success.returnedItems", { qty }));
      loadSaleHistory(saleHistoryDay || new Date());
      await refreshCatalog({ silent: true });
    } catch (e) {
      setErr(e.message || String(e));
      throw e;
    }
  }

  // Batch version: multiple transactions, ONE transfer created at the end
  async function commitSaleReturnBatch(returnItems, destinations, retNote) {
    const totalQty = returnItems.reduce((s, i) => s + i.qty, 0);
    try {
      await processReturnWithDestinations(returnItems, destinations, retNote);
      showOk(t("branchOperations.success.returnedItems", { qty: totalQty }));
      loadSaleHistory(saleHistoryDay || new Date());
      await refreshCatalog({ silent: true });
    } catch (e) {
      setErr(e.message || String(e));
      throw e;
    }
  }

  /* --------------------------------- GUARD ------------------------------- */
  if (uLoading) return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="flex flex-col items-center gap-3">
        <div className="w-10 h-10 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin" />
        <p className="text-sm text-neutral-500">{t("common.loading")}</p>
      </div>
    </div>
  );
  if (uErr) return <Blocked title={t("branchOperations.guard.errorTitle")} message={uErr} />;

  if (!isBranch) {
    return (
      <Blocked
        title={t("branchOperations.guard.forbiddenTitle")}
        message={t("branchOperations.guard.forbiddenMsg")}
      />
    );
  }

/* ----------------------- TABLET+DESKTOP PREMIUM UI WRAPPER -------------------- */
return (
  <div className="space-y-6">
    {/* Header */}
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">
          {t("branchOperations.header.title")}
        </h1>
        <p className="mt-1 text-sm text-neutral-500">
          {t("branchOperations.header.subtitle")}
        </p>
      </div>
    </div>

    {/* Tabs */}
    <div className="bg-neutral-100 rounded-xl p-1 inline-flex gap-1 flex-wrap">
      {[
        { key: "sale", label: t("branchOperations.tabs.sale"), badge: pendingSaleTransfers },
        { key: "loan", label: t("branchOperations.tabs.loan"), badge: pendingLoanTransfers },
      ].map((tabItem) => {
        const isActive = tab === tabItem.key;
        return (
          <button
            key={tabItem.key}
            onClick={() => {
              setTab(tabItem.key);
              setErr("");

              if (tabItem.key === "loan") {
                setTimeout(() => {
                  loadActiveLoans();
                  loadLoanPendingRequests();
                }, 0);
              }

              if (tabItem.key === "sale") {
                setTimeout(() => {
                  loadSaleHistory(new Date());
                  loadSaleMonthData(new Date());
                }, 0);
              }
            }}
            aria-pressed={isActive}
            className={`relative flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              isActive
                ? "bg-white text-neutral-900 shadow-sm"
                : "text-neutral-500 hover:text-neutral-700 hover:bg-white/50"
            }`}
          >
            {tabItem.label}
            {tabItem.badge > 0 && (
              <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-[10px] font-bold text-white leading-none shadow-sm">
                {tabItem.badge > 99 ? "99+" : tabItem.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>

    {/* Alerts */}
    {(err || ok) && (
      <div className="space-y-3">
        {err && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 whitespace-pre-line">
            {err}
          </div>
        )}
        {ok && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
            {ok}
          </div>
        )}
      </div>
    )}

    {/* Content */}
    <div className="space-y-6">
      {setCheckDialog}
      {tab === "sale" && (
        <div className="rounded-2xl border border-neutral-200 bg-white shadow-sm p-4 md:p-6">
          <SaleSection
            locationName={locationName}
            q={q}
            setQ={setQ}
            loading={loading}
            rows={filteredCatalog}
            onAdd={handleAddProduct}
            cart={cart}
            note={note}
            onNoteChange={setNote}
            setCartQty={setCartQty}
            removeFromCart={removeFromCart}
            cartValid={cartValid}
            onCommitSale={commitSale}
            committing={committing}
            nf={nf}
            // Category filter props
            categories={categories}
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
            // Sale history props
            initialMode={linkedDay ? "history" : "new"}
            saleHistoryDay={saleHistoryDay}
            setSaleHistoryDay={setSaleHistoryDay}
            saleHistory={saleHistory}
            saleHistoryLoading={saleHistoryLoading}
            loadSaleHistory={loadSaleHistory}
            commitSaleReturn={commitSaleReturn}
            onBatchSaleReturn={commitSaleReturnBatch}
            salePendingRequests={salePendingRequests}
            onAcceptTransfer={acceptTransferRequest}
            onCancelTransferItem={cancelSaleTransferItem}
            onCloseRejectedItem={closeSaleRequestItem}
            onResendElsewhere={resendRejectedItem}
            allLocations={allLocations}
            branchLocationId={branchLocationId}
            pendingTransferCount={pendingSaleTransfers}
            // Product search props
            searchProducts={searchSaleProducts}
            searchProductHistory={searchSaleProductHistory}
            getFirstSaleYear={getFirstSaleYear}
            // Calendar dot data
            readyDays={saleMonthDays.sales}
            waitingDays={saleMonthDays.pending}
            loadSaleMonthData={loadSaleMonthData}
          />
        </div>
      )}

      {tab === "loan" && (
        <div className="rounded-2xl border border-neutral-200 bg-white shadow-sm p-4 md:p-6">
          <LoanSection
            locationName={locationName}
            q={q}
            setQ={setQ}
            loading={loading}
            rows={filteredCatalog}
            onAdd={handleAddProduct}
            cart={cart}
            note={note}
            onNoteChange={setNote}
            setCartQty={setCartQty}
            removeFromCart={removeFromCart}
            borrower={borrower}
            setBorrower={setBorrower}
            cartValid={cartValid}
            loanValid={loanValid}
            onCommitLoan={commitLoan}
            committing={committing}
            nf={nf}
            // Category filter props
            categories={categories}
            selectedCategory={selectedCategory}
            setSelectedCategory={setSelectedCategory}
            // Active loans props
            activeLoans={activeLoans}
            activeLoansLoading={activeLoansLoading}
            loadActiveLoans={loadActiveLoans}
            onConvertToSale={convertLoanToSale}
            onMarkReturned={markLoanReturned}
            onUpdateNote={updateLoanNote}
            onUpdateDueDate={updateLoanDueDate}
            onSellAll={sellAllLoanItems}
            // Loan history props
            loanHistoryDay={loanHistoryDay}
            setLoanHistoryDay={setLoanHistoryDay}
            loanHistory={loanHistory}
            loanHistoryLoading={loanHistoryLoading}
            loadLoanHistory={loadLoanHistory}
            // Product search props
            searchProducts={searchLoanProducts}
            searchProductHistory={searchLoanProductHistory}
            getFirstLoanYear={getFirstLoanYear}
            // Pending loan transfer props
            pendingLoanTransferCount={pendingLoanTransfers}
            onAcceptLoanTransfer={acceptLoanTransferRequest}
            onCancelLoanWaiting={cancelLoanWaitingItem}
          />
        </div>
      )}
    </div>

    {/* Return destination modal */}
    {retDestModal && (
      <ReturnDestModal
        items={retDestModal.items}
        allLocations={allLocations}
        branchLocationId={branchLocationId}
        onConfirm={retDestModal.onConfirm}
        onClose={() => setRetDestModal(null)}
      />
    )}

    {/* Quantity input modal — shown on every Add click */}
    {sourcePicker && (
      <QuantityInputModal
        row={sourcePicker.row}
        sources={sourcePicker.sources}
        free={freeSecondaries.get(sourcePicker.row.product_id)}
        onConfirm={(selections) => {
          if (sourcePicker.resendItem) {
            // Resend → create the request directly, dated to the original day.
            commitResend(selections, sourcePicker.resendItem);
          } else {
            selections.forEach((sel) =>
              addToCart(
                sourcePicker.row,
                sel.locationId,
                sel.locationName,
                sel.qty,
                sel.selectedQty,
                sel.needsApproval
              )
            );
          }
          setSourcePicker(null);
        }}
        onClose={() => setSourcePicker(null)}
      />
    )}
  </div>
)
}

/* ─────────────────────────────────────────────────────────────────────────────
   QUANTITY INPUT MODAL
   Always shown when staff clicks Add. Shows each available location with a qty
   input. Confirm adds all filled locations to cart as separate line items.
   Locations other than own branch show an "Approval needed" badge.
───────────────────────────────────────────────────────────────────────────── */
function QuantityInputModal({ row, sources, free, onConfirm, onClose }) {
  const { t } = useTranslation();
  const [qtys, setQtys] = useState(
    () => Object.fromEntries(sources.map((s) => [s.locationId, ""]))
  );

  // Product set: a pair item from the warehouses only up to the free part, all
  // warehouses together (the rest goes with their main items)
  const limited = (src) => free !== undefined && src.kind === "warehouse";
  const limitOf = (src) => {
    if (!limited(src)) return src.qty;
    const fromOthers = sources
      .filter((s) => s.locationId !== src.locationId && limited(s))
      .reduce((sum, s) => sum + (parseInt(qtys[s.locationId]) || 0), 0);
    return Math.max(0, Math.min(src.qty, free - fromOthers));
  };

  const setQty = (locationId, value, max) => {
    if (value === "" || value === "0") {
      setQtys((prev) => ({ ...prev, [locationId]: "" }));
      return;
    }
    const parsed = parseInt(value, 10);
    if (isNaN(parsed) || parsed < 0) return;
    setQtys((prev) => ({ ...prev, [locationId]: Math.min(parsed, max) }));
  };

  const totalSelected = sources.reduce((sum, s) => sum + (parseInt(qtys[s.locationId]) || 0), 0);
  const canConfirm = totalSelected > 0;

  const handleConfirm = () => {
    const selections = sources
      .filter((s) => (parseInt(qtys[s.locationId]) || 0) > 0)
      .map((s) => ({ ...s, selectedQty: parseInt(qtys[s.locationId]) }));
    if (selections.length === 0) return;
    onConfirm(selections);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-md:max-h-[90vh] max-md:overflow-y-auto w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-5 py-4">
          <p className="text-xs text-emerald-100 font-medium uppercase tracking-wider mb-0.5">
            {t("branchOperations.modal.addToCartLabel")}
          </p>
          <h3 className="text-base font-bold text-white leading-tight truncate max-md:whitespace-normal">{row.name}</h3>
          <p className="text-xs text-emerald-200 font-mono mt-0.5">{row.sku}</p>
        </div>

        {/* Location rows */}
        <div className="p-4 space-y-2">
          <p className="text-xs text-neutral-500 font-medium uppercase tracking-wider mb-3">
            {t("branchOperations.modal.enterQty")}
          </p>
          {sources.map((src) => (
            <div
              key={src.locationId}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
                src.isOwn
                  ? "border-emerald-200 bg-emerald-50/60"
                  : "border-neutral-200 bg-neutral-50"
              }`}
            >
              {/* Kind badge */}
              <span className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 ${
                src.isOwn
                  ? "bg-emerald-500 text-white"
                  : src.kind === "warehouse"
                  ? "bg-blue-100 text-blue-700"
                  : "bg-neutral-200 text-neutral-600"
              }`}>
                {src.isOwn ? "★" : src.kind === "warehouse" ? "W" : "B"}
              </span>

              {/* Name + tag */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 max-md:flex-wrap max-md:gap-y-0.5">
                  <span className="text-sm font-medium text-neutral-800 truncate max-md:whitespace-normal">{src.locationName}</span>
                  {src.isOwn && (
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-md shrink-0">
                      {t("branchOperations.modal.tagCurrent")}
                    </span>
                  )}
                  {src.needsApproval && (
                    <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded-md shrink-0">
                      {t("branchOperations.modal.tagViaRequest")}
                    </span>
                  )}
                </div>
                <div className="mt-0.5">
                  <span className={`text-xs font-semibold ${
                    src.qty > 10 ? "text-emerald-600" : src.qty > 0 ? "text-orange-500" : "text-red-500"
                  }`}>
                    {src.qty} {t("branchOperations.modal.available")}
                  </span>
                  {limited(src) && (
                    <span className="ml-1.5 text-xs font-semibold text-emerald-700">
                      · {t("productSet.free", { count: Math.max(0, free) })}
                    </span>
                  )}
                </div>
              </div>

              {/* Qty input */}
              <input
                type="number"
                min={0}
                max={limitOf(src)}
                value={qtys[src.locationId]}
                placeholder="0"
                onChange={(e) => setQty(src.locationId, e.target.value, limitOf(src))}
                className={`w-16 rounded-lg border px-2 py-1.5 text-sm text-center font-medium focus:outline-none focus:ring-2 ${
                  src.isOwn
                    ? "border-emerald-300 focus:ring-emerald-500 bg-white"
                    : "border-neutral-200 focus:ring-slate-400 bg-white"
                }`}
              />
            </div>
          ))}

          {totalSelected > 0 && (
            <div className="mt-2 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700 font-medium">
              {totalSelected === 1
                ? t("branchOperations.modal.totalOne")
                : t("branchOperations.modal.totalMany", { count: totalSelected })}
              {sources.some((s) => s.needsApproval && (parseInt(qtys[s.locationId]) || 0) > 0) && (
                <span className="ml-1 text-slate-500">{t("branchOperations.modal.includesViaRequest")}</span>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-neutral-100 px-4 py-3 bg-neutral-50 flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            {t("branchOperations.modal.cancel")}
          </button>
          <button
            onClick={handleConfirm}
            disabled={!canConfirm}
            className="flex-1 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:from-emerald-700 hover:to-teal-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {t("branchOperations.modal.addToCartBtn")}
          </button>
        </div>
      </div>
    </div>
  );
}


