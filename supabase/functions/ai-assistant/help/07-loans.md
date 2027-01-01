roles: branch
# Loans: give, return, mark as sold
Who: branch. Path: **{nav.operations}** → **{branchOperations.tabs.loan}**.

Give goods on loan:
1. Open **{branchOperations.loanSection.newLoan}**, find the product, press **{branchOperations.productsTable.addBtn}** and type how many from each location.
2. Fill in **{branchOperations.cartPanel.borrowerTitle}**. Required: the name, and a phone or a store number. The due date is 3 days from today unless you change it.
3. Press **{branchOperations.cartPanel.commitLoan}**.
Goods from your own branch are given at once. Goods from another location go there as a loan request.

Accept loan goods from another location:
1. Open **{branchOperations.loanSection.activeLoans}** and open the customer's loan.
2. Under **{branchOperations.activeLoans.waitingTitle}** see what has been approved.
3. When the goods are in your hands press the accept button there. It accepts everything that has arrived for that request.
Not needed any more: press **{branchOperations.activeLoans.cancelWaiting}** on that line. It works even when the goods are already on the way; they go back to where they came from.

**{branchOperations.loanSection.activeLoans}** (late loans are first; open a loan to see its products):
- The customer brought goods back: **{branchOperations.activeLoans.btnReturn}** → type how many go to each place → **{returnDest.next}** → **{returnDest.approve}**.
- The customer paid: **{branchOperations.activeLoans.btnSell}** → type how many → **{branchOperations.activeLoans.confirm}**. It becomes a sale and is also in the sale history; the goods do not come back to stock.
- The customer paid for everything: the button at the bottom of the loan that sells all remaining items. It works at once, without asking again.
- Change the due date or the note with **{branchOperations.activeLoans.edit}**.
- The app does not keep money amounts or part payments. Mark goods as sold when they are paid.

**{branchOperations.loanSection.history}**: loans by date or by product. In the by-product list "{branchOperations.loanHistory.colOutcome}" shows how many came back or were paid for out of how many were given, for example 2/5. Press the row to see each return and sale. A finished loan leaves the active list and stays in the history.
