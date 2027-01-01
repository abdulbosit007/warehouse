roles: branch, warehouse
# Common problems: where to look when something is wrong
- I asked for goods and they are not in my stock: **{nav.branchRequests}** → **{branchRequests.tabs.outgoing|warehouseRequests.tabs.outgoing}**. If it is waiting, the other location has not approved. If it is approved, press received (or accept, for a sale) when the goods come.
- Goods came without my asking: look in **{nav.branchRequests}** → **{branchRequests.modeToggle.transfers}** → **{stockTransfers.tabs.incoming}**.
- I approved a request and my stock became smaller: this is right; approved goods leave your stock at once.
- The goods are on my shelf but the app does not let me sell them: first receive what is waiting in requests and transfers. If nothing is waiting, send a stock correction.
- The quantity is not what I expect: open the product in **{ownerAnalytics.monitor.title}** and see each change. If the shelf is really different, send a stock correction.
- I sold the wrong product: return it in the sale history and sell the right one.
- I want to take goods for a customer and my branch has none: make the sale as usual and choose another location in the window; it goes there as a sale request.
- A price or a name is wrong, or a product does not exist: tell the owner.
