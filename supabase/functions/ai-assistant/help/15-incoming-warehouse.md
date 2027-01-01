roles: warehouse
# Receive goods from the owner (incoming batches)
Who: warehouse. Path: **{nav.incomingBatches}** → open the batch → **{warehouseBatchDetail.tabs.needsAction}**.
1. On the product's line press **{warehouseBatchDetail.actions.approve}** (the tick).
2. **{incomingParts.arrivedLabel}** already has the number the owner sent. If a different number arrived, change it.
3. Choose the warehouse in **{warehouseBatchDetail.approveModal.selectLocationLabel}** and press **{warehouseBatchDetail.actions.approve}**. That many go into stock at once.

- Fewer arrived: type the smaller number. The rest stays as a new waiting line; accept it when it comes.
- More arrived: type the bigger number. All go into stock and the owner sees that it is more than was sent.
- It did not come, or the rest will not come: press **{warehouseBatchDetail.actions.reject}** (the X) on the line and confirm with **{warehouseBatchDetail.actions.confirmReject}**. It is marked "{incomingParts.notArrived}". The owner sees it and can send it again.
- More came later for a line you already finished, or goods you marked as not arrived have come: in **{warehouseBatchDetail.tabs.completed}** press the product to open it and press **{incomingParts.extraBtn}**.
- Goods accepted by mistake cannot be taken back here. Send a stock correction.
- The warehouse cannot change the name, SKU or category; ask the owner.
