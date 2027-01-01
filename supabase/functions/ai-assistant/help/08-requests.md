roles: branch, warehouse
# Ask another location for goods, approve or reject requests, receive the goods that were asked for
Who: branch and warehouse. Path: **{nav.branchRequests}** → **{branchRequests.modeToggle.requests}**.

Ask for goods:
1. Open **{branchRequests.tabs.new|warehouseRequests.tabs.new}** and find the product by name or SKU.
2. Type how many you want from each location and add it to the cart.
3. Press **{branchRequests.newRequest.sendRequest|warehouseRequests.new.sendRequest}**. Each location gets its own request.
Only locations that have the goods are shown. To change a quantity before sending, find the product again or press it in the cart.

Ask for goods of the last incoming batch (branch only):
1. In **{branchRequests.tabs.new}** choose **{branchRequests.newRequest.modeIncoming}** and then the origin (**{branchRequests.newRequest.chinese}** or **{branchRequests.newRequest.uzbek}**).
2. Type how many you want next to each product. The numbers stay saved on this device until you send them.
3. Send. The app itself chooses which warehouse gives the goods, so there can be several requests.

Your own requests: **{branchRequests.tabs.outgoing|warehouseRequests.tabs.outgoing}**.
- Waiting: you can press **{branchRequests.outgoing.cancelBtn|warehouseRequests.actions.cancel}**.
- Approved: the goods are on the way. When they have really arrived press **{branchRequests.outgoing.receivedBtn|warehouseRequests.actions.received}**. Only then are they in your stock. After approval you cannot cancel it yourself; ask the other location to cancel its approval.
- A branch also sees its sale and loan requests here. For a sale press **{branchRequests.outgoing.acceptSaleBtn}**. A loan has one button that accepts all its approved goods together.

Requests from others: **{branchRequests.tabs.incoming|warehouseRequests.tabs.incoming}**.
- **{branchRequests.incoming.approveBtn|warehouseRequests.actions.approve}**: the goods leave your stock at once and are on the way.
- **{branchRequests.incoming.rejectBtn|warehouseRequests.actions.reject}**: nothing changes in stock.
- Approved by mistake and not received yet: press **{branchRequests.outgoing.cancelBtn|warehouseRequests.actions.cancel}** on that line. The goods return to your stock and the line waits for your decision again, so then reject it or approve it later.
- The whole asked quantity is approved; it cannot be changed while approving. If you have fewer, reject and ask them to send a new request.

Labels: **{requestType.restock}** is for stock, **{requestType.sale}** is for a customer's sale, **{requestType.loan}** is for a customer's loan.
**{branchRequests.tabs.history|warehouseRequests.tabs.history}**: finished requests of the last 30 days; choose other dates to see older ones. You can choose outgoing or incoming, the status, and search by product.

Warehouse only, in **{warehouseRequests.tabs.incoming}**: each waiting line also shows your own quantity in the system; it is red if you have less than they ask for. If the shelf has a different number, the small button next to it sends the real number to the owner as a stock correction. Do not count goods you have already approved for someone.
