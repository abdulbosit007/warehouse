roles: owner
# Decide corrections, start an audit, see audit results
Who: owner. Path: **{nav.inventoryBatches}**.

Stock corrections from branches and warehouses (the red number in the menu):
1. Open the location. Its card shows how many are waiting.
2. Open **{ownerInventoryBatchDetail.tabs.userDetected}** and then the month.
3. Look at the system quantity, the reported quantity, the difference and the comment. You can filter by status and by increases or decreases.
4. Press **{ownerInventoryBatchDetail.actions.approved}** or **{ownerInventoryBatchDetail.actions.rejected}** and confirm.
Approving adds the difference to today's stock, so sales made after the count are kept. Rejecting changes nothing. A decision cannot be changed; if it was wrong, the location sends a new correction.

Audit (every location counts everything):
1. Press **{ownerInventoryBatches.buttons.startAudit}** and confirm. Only one audit can be open.
2. Tell the locations to count: **{nav.inventoryManagement}** → **{warehouseInventory.tabs.auditReview}**. Nobody should sell or move goods while counting.
3. Follow it with **{ownerInventoryBatches.buttons.viewOpenAudit}**: who has submitted and who has not. Press a location to see its results.
When a location submits, its stock is set to the counted numbers at once; the owner does not approve an audit. When all locations have submitted, the audit closes by itself.

Audit results of a location: every product with the system number, the counted number and the difference. Buttons show all, matching, or only increases or decreases; you can search, type a quantity, and sort by the biggest difference.
Old results: **{nav.inventoryBatches}** → open a location → **{ownerInventoryBatchDetail.tabs.ownerAudits}** → **{ownerInventoryBatchDetail.buttons.viewDetails}**.
