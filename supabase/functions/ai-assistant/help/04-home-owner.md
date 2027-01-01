roles: owner
# Owner home: all products, edit a product, price, link a pair
Path: **{nav.home}**.
- Shows products with the stock at each location, **{ownerHome.table.total}** and **{ownerHome.table.inDelivery}** (approved or sent, not received yet).
- **{ownerHome.scope.inStock}** shows products that some location has; **{ownerHome.scope.all}** shows every product.
- **{common.filters}**: category (also **{ownerHome.editModal.noCategory}**), **{productSet.filterTitle}** (linked or not linked), price, **{ownerHome.filters.noPrice}**, stock status (low is 1-10), location.
- If a location is chosen, the stock status is checked at that location; otherwise it is checked for all locations together.

Edit a product, for example its name or price (owner only):
1. Find the product and press the pencil at the end of its row.
2. In **{ownerHome.editModal.title}** change the name, SKU, category, **{ownerHome.editModal.price}** (what it costs you) or **{ownerHome.editModal.salePrice}**.
3. Press **{common.saveChanges}**.

Link a pair: in the same window find the other product in **{productSet.field}** and press **{common.saveChanges}**. Each product has one pair, but one product can be the pair of several. A product that is already someone's pair cannot get its own pair; the window says whose pair it is.

Products without a sale price: open **{common.filters}** and tick **{ownerHome.filters.noPrice}**. They count as 0 in the revenue.
Stock quantity is not edited here. It changes only through sales, loans, returns, requests, transfers, incoming goods, corrections and audits.
A product cannot be deleted in the app. To create a new one: **{nav.settings}** → **{ownerSettings.tabs.categories}**.
