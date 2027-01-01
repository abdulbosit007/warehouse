// Owner: everything the help assistant was asked, by whom, what it answered, which data
// it read and about what it cost (table ai_questions, AI_MONITOR.sql).
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AlertCircle, ChevronDown, ChevronRight, Info, RefreshCw } from "lucide-react";
import { supabase, fetchAll } from "../../lib/supabaseClient";
import { ymd } from "../../utils/dateHelpers";
import CustomSelect from "../CustomSelect";

// The Edge Function saves each question's cost (its PRICES). Empty = a model without a
// known price, or a question that never finished.
const unpriced = (r) => r.cost_usd == null && (r.tokens_in || 0) > 0;
const money = (v) => (v > 0 && v < 0.01 ? "< $0.01" : `≈ $${v.toFixed(2)}`);

const FIRST_MONTH = "2027-01"; // the assistant's first month
const SHOWN = 50;
const failed = (r) => r.answer_type === "ERROR" || (r.answer_type === "SPEECH" && r.answer?.startsWith("ERROR"));
const KINDS = {
  all: () => true,
  data: (r) => r.answer_type === "DATA",
  howto: (r) => ["ANSWER", "ACTION", "BUG"].includes(r.answer_type),
  unanswered: (r) => r.answer_type === "NO_INFO" || failed(r),
  speech: (r) => r.answer_type === "SPEECH",
};

function monthsSinceStart() {
  const [nowY, nowM] = ymd(new Date()).split("-").map(Number);
  const list = [];
  for (let [y, m] = FIRST_MONTH.split("-").map(Number); y < nowY || (y === nowY && m <= nowM); m === 12 ? (y++, (m = 1)) : m++) {
    list.unshift({ value: `${y}-${String(m).padStart(2, "0")}`, label: `${String(m).padStart(2, "0")}.${y}` });
  }
  return list;
}

const when = (t) => {
  const x = new Date(new Date(t).getTime() + 5 * 3600_000).toISOString(); // Tashkent
  return `${x.slice(8, 10)}.${x.slice(5, 7)} ${x.slice(11, 16)}`;
};
const argText = (args) =>
  Object.values(args || {}).flat().filter((v) => v !== "" && v != null).map(String).join(", ");

export default function AssistantTab() {
  const { t } = useTranslation();
  const ta = useCallback((key, opts) => t(`ownerSettings.assistant.${key}`, opts), [t]);
  const months = useMemo(monthsSinceStart, []);
  const [month, setMonth] = useState(months[0].value);
  const [data, setData] = useState(null); // { rows, names }
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [person, setPerson] = useState("");
  const [kind, setKind] = useState("all");
  const [shown, setShown] = useState(SHOWN);
  const [open, setOpen] = useState(null); // id of the opened question

  // shortcut: reads the whole month at once, add sums in the database if a month passes
  // about 20,000 questions
  useEffect(() => {
    let old = false;
    const [y, m] = month.split("-").map(Number);
    const start = new Date(`${month}-01T00:00:00+05:00`).toISOString();
    const end = new Date(`${m === 12 ? y + 1 : y}-${String((m % 12) + 1).padStart(2, "0")}-01T00:00:00+05:00`).toISOString();
    setData(null);
    setError("");
    Promise.all([
      fetchAll(() =>
        supabase.from("ai_questions")
          .select("id, created_at, user_id, question, answer, answer_type, tokens_in, cost_usd, lookups")
          .gte("created_at", start).lt("created_at", end)),
      fetchAll(() => supabase.from("users_list").select("user_id, name"), { orderBy: "user_id" }),
    ]).then(([asked, users]) => {
      if (old) return;
      const e = asked.error || users.error;
      if (e) {
        console.error("[AssistantTab]", e);
        setError(e.message);
      } else {
        setData({ rows: asked.data.reverse(), names: new Map(users.data.map((u) => [u.user_id, u.name])) });
      }
    });
    return () => {
      old = true;
    };
  }, [month, reload]);

  const rows = useMemo(() => data?.rows || [], [data]);
  const sum = (list) => ({
    questions: list.filter((r) => r.answer_type !== "SPEECH").length,
    speech: list.filter(KINDS.speech).length,
    unanswered: list.filter(KINDS.unanswered).length,
    cost: list.reduce((s, r) => s + (Number(r.cost_usd) || 0), 0),
  });
  const total = sum(rows);
  const people = [...new Set(rows.map((r) => r.user_id))]
    .map((id) => ({ id, name: data.names.get(id) || t("common.dash"), ...sum(rows.filter((r) => r.user_id === id)) }))
    .sort((a, b) => b.cost - a.cost);
  const priceUnknown = rows.some(unpriced);
  const list = rows.filter((r) => (!person || r.user_id === person) && KINDS[kind](r));

  const choose = (set) => (v) => {
    set(v);
    setShown(SHOWN);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-neutral-900">{ta("title")}</h3>
          <p className="text-sm text-neutral-500">{ta("subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <div id="assistant-month" className="w-36">
            <CustomSelect value={month} options={months} color="blue" onChange={(v) => { setMonth(v); setPerson(""); setShown(SHOWN); }} />
          </div>
          <button
            onClick={() => setReload((n) => n + 1)}
            aria-label={t("common.refresh")}
            className="rounded-xl border border-neutral-200 bg-white p-2.5 text-neutral-600 shadow-sm hover:bg-neutral-50"
          >
            <RefreshCw className={`h-4 w-4 ${!data && !error ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              [ta("cards.questions"), total.questions],
              [ta("cards.cost"), money(total.cost)],
              [ta("cards.speech"), total.speech],
              [ta("cards.unanswered"), total.unanswered],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-medium text-neutral-500">{label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-neutral-900">{value}</p>
              </div>
            ))}
          </div>
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              {ta("costNote")}{" "}
              <a href="https://console.cloud.google.com/billing" target="_blank" rel="noreferrer" className="font-medium underline">
                {ta("bill")}
              </a>
              {priceUnknown && <> {ta("costUnknown")}</>}
            </p>
          </div>

          {people.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-sm">
              <table className="min-w-full text-sm">
                <thead className="bg-gradient-to-r from-indigo-600 to-purple-600 text-xs font-semibold uppercase tracking-wider text-white">
                  <tr>
                    <th className="px-4 py-3 text-left">{ta("person")}</th>
                    <th className="px-4 py-3 text-right">{ta("cards.questions")}</th>
                    <th className="px-4 py-3 text-right">{ta("cards.speech")}</th>
                    <th className="px-4 py-3 text-right">{ta("cards.unanswered")}</th>
                    <th className="px-4 py-3 text-right">{ta("cards.cost")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {people.map((p) => (
                    <tr key={p.id} className={person === p.id ? "bg-indigo-50" : "hover:bg-neutral-50"}>
                      <td className="px-4 py-2.5">
                        <button
                          onClick={() => choose(setPerson)(person === p.id ? "" : p.id)}
                          aria-pressed={person === p.id}
                          className="font-medium text-indigo-700 hover:underline"
                        >
                          {p.name}
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{p.questions}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{p.speech}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{p.unanswered}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{money(p.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {Object.keys(KINDS).map((k) => (
              <button
                key={k}
                onClick={() => choose(setKind)(k)}
                aria-pressed={kind === k}
                className={`rounded-full border px-3.5 py-1.5 text-sm font-medium ${
                  kind === k ? "border-indigo-600 bg-indigo-600 text-white" : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                }`}
              >
                {ta(`kinds.${k}`)}
              </button>
            ))}
          </div>

          <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
            {list.length === 0 && <p className="px-4 py-10 text-center text-sm text-neutral-500">{ta("empty")}</p>}
            {list.slice(0, shown).map((r) => {
              const isOpen = open === r.id;
              return (
                <Fragment key={r.id}>
                  <button
                    onClick={() => setOpen(isOpen ? null : r.id)}
                    aria-expanded={isOpen}
                    className="flex w-full items-start gap-2 px-4 py-3 text-left hover:bg-neutral-50"
                  >
                    {isOpen ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400" />}
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm text-neutral-900 ${isOpen ? "whitespace-pre-wrap break-words" : "truncate"}`}>{r.question || t("common.dash")}</span>
                      <span className="mt-0.5 block text-xs text-neutral-500">
                        {when(r.created_at)} · {data.names.get(r.user_id) || t("common.dash")} ·{" "}
                        <span className={KINDS.unanswered(r) ? "font-medium text-rose-600" : ""}>{ta(`types.${failed(r) ? "ERROR" : r.answer_type}`, { defaultValue: r.answer_type })}</span>
                      </span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-neutral-500">{unpriced(r) ? "?" : money(Number(r.cost_usd) || 0)}</span>
                  </button>
                  {isOpen && (
                    <div className="space-y-2 bg-neutral-50 px-10 py-3 text-sm max-md:px-4">
                      {r.answer && (r.answer_type !== "SPEECH" || failed(r)) && <p className="whitespace-pre-wrap break-words text-neutral-800">{r.answer.replace(/\*\*/g, "")}</p>}
                      {r.lookups?.length > 0 && (
                        <div className="text-xs text-neutral-600">
                          <p className="font-medium">{ta("read")}</p>
                          {r.lookups.map((l, i) => (
                            <p key={i} className="break-words">
                              {ta(`lookups.${l.name}`, { defaultValue: l.name })}{argText(l.args) && `: ${argText(l.args)}`}
                              {l.error && <span className="text-rose-600"> ({l.error})</span>}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </Fragment>
              );
            })}
            {list.length > shown && (
              <button onClick={() => setShown(shown + SHOWN)} className="w-full px-4 py-3 text-sm font-medium text-indigo-700 hover:bg-neutral-50">
                {ta("more", { count: list.length - shown })}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
