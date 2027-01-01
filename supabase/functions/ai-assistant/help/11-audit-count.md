roles: branch, warehouse
# Audit: count the whole stock
Who: the owner starts it; every branch and warehouse counts. Path: **{nav.inventoryManagement}** → **{warehouseInventory.tabs.auditReview}**.
Before counting: receive everything that has arrived. A warning at the top lists what is not received yet. Do not sell, send or receive goods while counting.
1. Open **{branchAudit.list.activeAudit|warehouseAudit.list.activeAudit}**. A user of all warehouses first chooses the warehouse.
2. Press a product, type the number you counted and press **{auditCount.done}**.
3. Found more of it in another place: open the product again, type only the extra number and press **{auditCount.add}**; the numbers add up. A wrong part can be removed with the X on it.
4. When every product in **{auditCount.viewExisting}** is counted, the button **{branchAudit.actions.submit|warehouseAudit.submit.submitToOwner}** appears. Press it.

- Branch: each product has two places, **{branchAudit.product.branchQty}** and **{branchAudit.product.smallWarehouseQty}**. Choose the place, then type the number. Counting one place is enough; the other then counts as 0.
- If the product is not there at all, type 0.
- **{auditCount.viewZero}**: products that are 0 in the system. Counting them is optional; do it only if you actually find them. Search finds them too.
- **{branchAudit.filters.pending|warehouseAudit.tabs.pending}** shows what is not counted yet. **{branchAudit.filters.discrepancies|warehouseAudit.tabs.discrepancies}** shows where your count differs from the system.
- No submit button: some products are not counted yet. The page shows how many remain.
- Your counts are saved on this device while you count, so you can leave and continue later. Use the same phone or computer until you submit.
- After you submit, the stock is set to your numbers and you cannot change them. A mistake found later: send a stock correction.
- Old audits are under **{branchAudit.list.yourAudits|warehouseAudit.list.yourAudits}**.
- If there is no active audit, the owner has not started one.
