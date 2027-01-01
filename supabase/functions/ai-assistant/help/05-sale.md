roles: branch
# Make a sale
Who: branch. Path: **{nav.operations}** → **{branchOperations.tabs.sale}** → **{branchOperations.saleSection.newSale}**.
1. Find the product by name or SKU and press **{branchOperations.productsTable.addBtn}**.
2. A window shows each location that has it. Type how many to take from each one. Your own branch is marked **{branchOperations.modal.tagCurrent}**; other locations are marked **{branchOperations.modal.tagViaRequest}**.
3. Press **{branchOperations.modal.addToCartBtn}**. Add more products the same way.
4. Check the quantities in **{branchOperations.cartPanel.title}** and press **{branchOperations.cartPanel.commitSale}**.

Goods from your own branch are sold at once. Goods from another location go there as a sale request and become a sale only after two more steps: that location approves, and you accept.

Accept goods that came from another location for a sale:
1. Open **{nav.operations}** → **{branchOperations.tabs.sale}** → **{branchOperations.saleSection.history}**.
2. Choose the day when you made the sale.
3. When the goods are really in your hands press **{branchOperations.saleHistory.acceptBtn}**.
The same can be done in **{nav.branchRequests}** → **{branchRequests.tabs.outgoing}** with **{branchRequests.outgoing.acceptSaleBtn}**. The sale is written on the day you made the request, not the day you accepted.

On that day in the sale history:
- **{branchOperations.saleHistory.statusWaiting}**: the other location has not answered. You can still press **{branchOperations.saleHistory.cancelBtn}**.
- **{branchOperations.saleHistory.statusReady}**: approved; press **{branchOperations.saleHistory.acceptBtn}** when the goods come. You cannot cancel it any more. If the customer changed their mind, ask the location that approved it to cancel its approval; or accept it and then make a return.
- **{branchOperations.saleHistory.statusRejected}**: press **{branchOperations.saleHistory.resendBtn}** to take the goods from another location that has them (your own branch too), or the X button (**{common.close}**) to drop it.

Problems:
- The product is not in the list: no location has it in stock.
- "{branchOperations.errors.stockChanged}": someone took the goods meanwhile. Lower the quantity and try again.
- No answer from the server: do not press again at once. Look in **{branchOperations.saleSection.history}** first; the sale may already be saved.
- If only a part went through, that part has already left the cart. Only what is still in the cart was not sent.
- The cart stays saved on this device until you finish or empty it.
- There is no price, discount or note in the cart. Prices are set by the owner.
- A sale cannot be edited or deleted. Return the wrong goods and make a new sale.
