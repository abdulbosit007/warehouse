roles: branch, warehouse
# The shelf count and the system count are different (stock correction)
Who: branch and warehouse send it, the owner approves it. Path: **{nav.inventoryManagement}** → **{warehouseInventory.tabs.stockCorrections}**.
1. In **{branch.stockCorrections.form.searchProduct|warehouseStockCorrections.create.searchLabel}** find the product by name or SKU. Products that are 0 everywhere are found too.
2. The app shows **{branch.stockCorrections.form.systemQty|warehouseStockCorrections.create.systemQty}**. Type the number you really counted in **{branch.stockCorrections.form.physicalQty|warehouseStockCorrections.create.physicalCount}**: the whole number on the shelf, not the difference.
3. Write a comment with the reason if you know it and press **{branch.stockCorrections.form.submit|warehouseStockCorrections.actions.submitCorrection}**.

- The owner does not have this page. If the owner finds a difference, the branch or warehouse must send the correction; the owner then approves it in **{nav.inventoryBatches}** → the location → **{ownerInventoryBatchDetail.tabs.userDetected}**.
- The stock changes only after the owner approves. Until then the status is **{branch.stockCorrections.status.pending|warehouseStockCorrections.status.pending}**. Below the form is the list of your corrections with their status; open one to see who decided it.
- One product can have only one waiting correction per location. Wait for the owner's decision before sending another.
- A user of all warehouses first chooses the warehouse.
- Before counting, receive everything that has already arrived (requests and transfers), and do not count goods you have already approved for someone else, even if they are still on the shelf.
- To see why the number is different, look at the product in **{ownerAnalytics.monitor.title}**.
- Use it for one or a few products. Counting everything is an audit, which only the owner can start.
