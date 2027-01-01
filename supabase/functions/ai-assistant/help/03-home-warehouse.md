roles: warehouse
# Warehouse home: see the stock
Path: **{nav.home}**.
- Shows products with the quantity in the warehouse. Search by name or SKU.
- **{warehouseHome.scope.inStock}** shows only products with stock; **{warehouseHome.scope.all}** shows every product.
- **{warehouseHome.filters.title}**: category and stock status: in stock is more than 10 pieces, **{warehouseHome.filters.stock.short.lowStock}** is 1-10, out of stock is 0.
- A user of all warehouses also has a warehouse filter, a column for each warehouse and **{warehouseHome.table.total}**.
- A product that is the pair of another one also shows how many are free in all warehouses, or how many are missing (see the article about pairs).
- A warehouse cannot change a product's name or price; the owner does it. Wrong quantity: send a stock correction.
- A warehouse does not sell and does not give loans. Only branches do.
