roles: branch, warehouse
# Send your own goods to another location (transfer), accept goods another location sent
Who: branch and warehouse. Path: **{nav.branchRequests}** → **{branchRequests.modeToggle.transfers}**.
Use a transfer when you have the goods and want to send them without being asked. To ask for goods use a request.

Send:
1. Open **{stockTransfers.tabs.send}** and choose **{stockTransfers.send.destinationLabel}**.
2. Find products, press **{stockTransfers.send.addBtn}** and type the quantities. You can send only what you have.
3. Press **{stockTransfers.send.sendBtn}**. The goods leave your stock at once.

- **{stockTransfers.tabs.outgoing}**: what you sent. Until a product is accepted you can press **{stockTransfers.outgoing.cancelBtn}** on it; it comes back to your stock.
- **{stockTransfers.tabs.incoming}**: what was sent to you. When the goods are in your hands press **{stockTransfers.incoming.acceptBtn}** on each product. If they are wrong or did not come press **{stockTransfers.incoming.rejectBtn}**; they go back to the sender's stock.
- The quantity cannot be changed while accepting. If a different number came, reject it and ask the sender to send the right number.
- **{stockTransfers.tabs.history}**: sent and received transfers. **{stockTransfers.status.partial}** means some products were accepted and some were not.
- This cart is not saved: if you leave the page, you fill it in again.
Customer and loan returns that were sent on to another location also come as transfers.
