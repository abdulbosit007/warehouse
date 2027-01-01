roles: owner
# Analytics, sales figures, activity logs, restock advice, all requests
Who: owner. Path: **{nav.analytics}**.
- At the top choose the period: **{ownerAnalytics.presets.today}**, 7, 30 or 90 days, or **{ownerAnalytics.presets.custom}** with your own dates.
- **{ownerAnalytics.tabs.analytics}**: number of sales, units sold, revenue and average sale; the revenue line by day for all locations or one; revenue by branch; revenue by category (press a part of the circle to see its products); the 10 best products.
- **{ownerAnalytics.inventory.title}** on the same tab: how much the goods at each location are worth now, by sale price. Press it to open.
- Revenue uses today's sale price of each product, so products without a sale price count as 0. Returns are not taken off the revenue.
- **{ownerAnalytics.tabs.logs}**: every sale, loan and return in the period with date, location and products.
- **{ownerAnalytics.tabs.restock}**: what to order for the whole company, not for one location. It compares the stock with the monthly demand worked out from the sales of the last 90 days; the products that bring the most profit are first. It is advice only and orders nothing.
- **{ownerAnalytics.tabs.monitor}**: every stock change of a product at a location.

Loans: the owner has no page with open or late loans. Ask this assistant ("who is late with a loan?"); loans given in a period are in **{ownerAnalytics.tabs.logs}**, and the seller sees the open ones at the branch.

All requests between locations: **{nav.branchRequests}**. Search by branch or product, filter by status, source and destination. The owner can only look there; the locations approve and receive. Transfers are not in this list; the ones nobody has received yet are in **{ownerAnalytics.tabs.monitor}** → **{ownerAnalytics.monitor.waiting.title}**.
