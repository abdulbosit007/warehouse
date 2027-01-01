roles: owner
# Incoming batches: send new goods to the warehouse
Who: owner. Path: **{nav.incomingBatches}**.
1. Press **{ownerIncomingBatches.buttons.createBatch}** and choose the origin (**{ownerIncomingBatches.origins.chinese}** or **{ownerIncomingBatches.origins.uzbek}**). Several batches of one origin can be open at the same time.
2. Open the batch. In the search field type a SKU or a name. Choose the product from the list to add it, or press **Add item** to add a product that does not exist yet.
3. Fill in each line: name, SKU, category and quantity. SKU, category and quantity are required. What you type is saved by itself.
4. If the product has a pair, its SKU can be written in **{ownerBatchDetail.table.pair}**; the two are linked when the goods are accepted. The line shows how many pairs are free or how many are missing.
5. Press **{ownerBatchDetail.actions.sendAll}**. All draft lines go to the warehouses. After sending, a line can no longer be edited.

- One SKU can be in a batch only once.
- If the button shows a list of lines to fix, something required is empty in them.
- The stock does not change when you send. It changes when a warehouse accepts the goods. A new product is created at that moment.
- To add more goods later, add new lines to an open batch and send again, or create another batch.

After sending, press a product under **{ownerBatchDetail.sections.otherItems}** to see how it arrived: **{incomingParts.statusFull}**, **{incomingParts.statusComing}** (the rest is still waiting), **{incomingParts.statusPartly}**, or rejected. The warehouse can accept more than you sent; this is shown too.
If the warehouse marked goods as "{ownerBatchDetail.rejectionCodes.not_arrived}": press the product, press that line, then **{ownerBatchDetail.actions.resend}** to let the warehouse accept them later. If they will not come, do nothing.

- A batch can be deleted only while it is completely empty. Delete its draft lines first.
- A finished batch is closed the next time you create a batch of the same origin.
