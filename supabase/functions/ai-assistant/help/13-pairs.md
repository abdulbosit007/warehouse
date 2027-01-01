roles: branch, warehouse, owner
# Products that go together (pairs, for example a cabinet and its washbasin)
- The owner links a product to its pair: **{nav.home}** → the pencil at the end of the product's row → **{productSet.field}**. Each product has one pair; one product can be the pair of several.
- In warehouses the two are separate products. In a branch the main product always includes its pair, so the branch sees one product.
- When the main product leaves a warehouse for a branch, both are taken from the warehouse. Ask only for the main product; the pair comes with it.
- When it comes back from a branch to a warehouse, the warehouse gets both again.
- "{productSet.withoutTitle}": no warehouse has the pair. **{productSet.goOn}** sends the product without its pair; the owner sees the mark "{productSet.tagWithout}" on it. **{productSet.back}** stops.
- "{productSet.blockedTitle}": the pair alone can be taken from a warehouse only up to the free number, and the app shows it. Free = pairs in all warehouses minus the ones needed by main products in the warehouses and by main products on the way in a sent incoming batch. Ask for the free number or fewer.
- A missing number instead of a free number means the warehouses have more main products than pairs.
- A pair that is already in a branch on its own can be sold freely.
