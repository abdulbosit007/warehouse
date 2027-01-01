roles: branch, warehouse, owner
# Stock Monitor: why is the quantity like this?
Path for a branch or warehouse: **{ownerAnalytics.monitor.title}** in the menu (only your own location). Path for the owner: **{nav.analytics}** → **{ownerAnalytics.tabs.monitor}** (choose any location).
It shows every stock change of a product at one location, like a bank statement: sales, loans, returns, requests, transfers, incoming goods, corrections and audits, with the date and who did it.
1. Choose the location (if you can) and find the product by name or SKU.
2. Press it to see its lines. **{ownerAnalytics.monitor.col.what}** is the reason, **{ownerAnalytics.monitor.col.change}** is plus or minus, **{ownerAnalytics.monitor.col.balance}** is the quantity after it.
3. Older lines are hidden at first; a button in the list opens them.

- **{ownerAnalytics.monitor.bucket.available}** = can be sold now. **{ownerAnalytics.monitor.bucket.in_transit}** = coming to this location, not received yet. **{ownerAnalytics.monitor.bucket.loaned}** = with customers on loan.
- The cards at the top show problems. Press a card to see only those products; products with a problem are first in the list.
- **{ownerAnalytics.monitor.cards.noDoc}**: the stock changed and the app does not know why.
- **{ownerAnalytics.monitor.cards.transitOff}** / **{ownerAnalytics.monitor.cards.loanOff}**: the in-transit or loaned number does not match the open requests, transfers or loans.
- **{ownerAnalytics.monitor.cards.auditDiff}**: the last audit changed the number. This is information, not a problem.
- Owner only, **{ownerAnalytics.monitor.waiting.title}**: goods of all locations that were approved or sent but nobody has received. Old ones are red; ask that location to press received or accept.
- The monitor only shows. To fix a wrong quantity the branch or warehouse sends a stock correction.
