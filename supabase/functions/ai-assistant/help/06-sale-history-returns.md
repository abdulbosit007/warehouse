roles: branch
# Sale history and customer returns
Who: branch. Path: **{nav.operations}** → **{branchOperations.tabs.sale}** → **{branchOperations.saleSection.history}**.

**{branchOperations.saleHistory.byDate}**: choose a day in the calendar; **{branchOperations.saleHistory.today}** goes back to today.
- A red dot on a day: something is ready to accept or was rejected. A yellow dot: still waiting for the other location.
- **{branchOperations.saleHistory.modeOverall}**: each product once, with all its sales of that day added up. **{branchOperations.saleHistory.modeTransactions}**: each sale separately.
- The goods may have been sold from several locations; the location text on the row opens the list.
**{branchOperations.saleHistory.byProduct}**: search one product and see its sales and returns for a year, day by day. Press a date to open that day.

Return goods from a customer:
1. Find the sale by date or by product and press **{branchOperations.saleHistory.returnBtn}**.
2. Type how many go to each place. Your own branch is marked **{returnDest.current}**. The total cannot be more than what was sold and not returned yet.
3. Write a note if you want and press **{returnDest.next}**.
4. Check the product, the quantity and the places, then press **{returnDest.approve}**.

- Goods that go back to your branch are in stock at once.
- Goods sent to another location go there as a transfer; that location must accept them.
- If a product was sold several times that day, the newest sale is returned first. To return from one exact sale use **{branchOperations.saleHistory.modeTransactions}**.
- A return cannot be undone with a button. If it was a mistake, sell the goods again.
- Goods given on loan are returned in the loan, not here.
