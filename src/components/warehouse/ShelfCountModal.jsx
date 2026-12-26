import { useState } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { supabase } from "../../lib/supabaseClient";

// Counted something else than the system says while handling a request: sends the same
// stock correction as the Stock Corrections page (the owner approves it).
// systemQty = the live system number, undefined until loaded.
export default function ShelfCountModal({ product, systemQty, locationId, onSent, onClose }) {
  const { t } = useTranslation();
  const tc = (key, opts) => t(`warehouseStockCorrections.${key}`, opts);
  const [counted, setCounted] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const qty = Number(counted);
  const valid = counted !== "" && Number.isInteger(qty) && qty >= 0 && systemQty !== undefined;
  const diff = valid ? qty - systemQty : 0;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!valid || diff === 0 || saving) return;
    setSaving(true);
    setError("");
    try {
      const { data } = await supabase.auth.getUser();
      if (!data?.user) throw new Error(tc("errors.userNotLoaded"));
      const { error: insertErr } = await supabase.from("inventory_corrections").insert({
        location_id: locationId,
        product_id: product.id,
        requested_by: data.user.id,
        current_quantity: systemQty,
        reported_quantity: qty,
      });
      if (insertErr) throw insertErr.code === "23505" ? new Error(tc("errors.alreadyPending")) : insertErr;
      onSent();
    } catch (err) {
      console.error("Create correction error:", err);
      setError(err.message || tc("errors.sendFailed"));
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden"
      >
        <div className="flex items-start justify-between gap-3 bg-gradient-to-r from-slate-800 to-blue-900 px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white leading-tight">{product.name}</h3>
            <p className="text-xs text-blue-200 font-mono mt-0.5">{product.sku}</p>
          </div>
          <button type="button" onClick={onClose} aria-label={t("common.cancel")} className="shrink-0 text-white/70 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between text-sm text-neutral-600">
            {tc("create.systemQty")}
            <span className="text-lg font-bold text-neutral-900">{systemQty ?? "…"}</span>
          </div>
          <label className="flex items-center justify-between gap-3 text-sm text-neutral-600">
            {tc("create.physicalCount")}
            <input
              type="number"
              min={0}
              step={1}
              autoFocus
              value={counted}
              onChange={(e) => setCounted(e.target.value)}
              className="w-24 rounded-lg border border-neutral-300 px-2 py-2 text-center text-base font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </label>
          {diff !== 0 && (
            <div className="flex items-center justify-between text-sm text-neutral-600">
              {tc("create.diff")}
              <span className={`font-bold ${diff > 0 ? "text-emerald-600" : "text-red-600"}`}>
                {diff > 0 ? `+${diff}` : diff}
              </span>
            </div>
          )}
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {t("warehouseRequests.incoming.countNote")}
          </p>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        </div>

        <div className="flex gap-2 border-t border-neutral-100 bg-neutral-50 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            {t("common.cancel")}
          </button>
          <button
            type="submit"
            disabled={!valid || diff === 0 || saving}
            className="flex-1 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-40"
          >
            {saving ? tc("actions.sending") : tc("actions.submitCorrection")}
          </button>
        </div>
      </form>
    </div>
  );
}
