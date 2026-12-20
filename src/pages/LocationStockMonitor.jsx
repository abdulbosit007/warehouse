// Stock Monitor for branch and warehouse users: only their own location.
// A warehouse user with access to every warehouse sees all warehouses (not branches).
import useCurrentUser from "../hooks/useCurrentUser";
import StockMonitor from "../components/StockMonitor";

export default function LocationStockMonitor() {
  const { loading, roleBase, locationId, isSuperWarehouse } = useCurrentUser();
  if (loading) return null;

  const allowLocation =
    roleBase === "warehouse" && isSuperWarehouse
      ? (l) => l.kind === "warehouse"
      : (l) => l.id === locationId;

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white shadow-sm p-4 md:p-6">
      <StockMonitor allowLocation={allowLocation} />
    </div>
  );
}
