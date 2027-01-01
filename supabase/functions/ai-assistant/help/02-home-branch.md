roles: branch
# Branch home: see the stock
Path: **{nav.home}**.
- The table shows product, SKU, category, sale price and quantity. The quantity is only what this branch has now.
- **{branch1.home.scope.inStock}** shows products that at least one location has, so some can be 0 here; the ones you have are first. **{branch1.home.scope.all}** shows every product.
- Search by name or SKU. **{branch1.home.filters.button}**: category, price range, stock status.
- Numbers at the top: **{branch1.home.stats.products}** = products you have here, **{branch1.home.stats.totalItems}** = pieces in this branch, **{branch1.home.stats.lowStock}** = products with 1-5 pieces here, **{branch1.home.stats.outOfStock}** = products that other locations have but this branch does not.

How many do other locations have: **{nav.operations}** → **{branchOperations.tabs.sale}** → **{branchOperations.saleSection.newSale}**. In the table **{branchOperations.productsTable.colBranch}** is your branch and **{branchOperations.productsTable.colOverall}** is all locations together. Press **{branchOperations.productsTable.addBtn}** to see the quantity at each location; you can close the window without adding anything.

Cannot find a product: choose **{branch1.home.scope.all}** and clear the filters. In the sale table a product that no location has is not shown at all.
A branch cannot change a product's name, price or quantity here. Wrong quantity: send a stock correction. Wrong name or price: tell the owner.
