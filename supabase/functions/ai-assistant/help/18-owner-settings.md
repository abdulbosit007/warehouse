roles: owner
# Settings: products, categories, users, locations, monthly report
Who: owner. Path: **{nav.settings}**.

New product: **{ownerSettings.tabs.categories}** → **{ownerSettings.products.addProduct}** → name and SKU (required), category, prices → save. A new category can be made in the same window. The stock starts at 0; goods come in through incoming batches. A SKU that already exists is refused. To change a product later: **{nav.home}** → the pencil at the end of the product's row.
Categories: the same tab → **{ownerSettings.categories.addCategory}**. Rename with the pencil. A category that has products cannot be deleted.

Add a person:
1. **{ownerSettings.tabs.users}** → **{userManagement.actions.addUser}**.
2. Type their Google email, full name and choose the role: a warehouse, all warehouses, or a branch. The location comes from the role by itself.
3. Press **{userManagement.actions.addUser}**. They can now sign in with that Google account.
- Stop someone's access: **{userManagement.actions.revoke}**. Give it back: **{userManagement.actions.approve}**.
- Change a name, role or location: **{userManagement.actions.editRole}** → **{userManagement.editRole.save}**.
- Telegram phone: in **{userManagement.actions.editRole}**, only after they have signed in to the app once. Your own phone: the Telegram button in your row.

Locations: **{ownerSettings.tabs.locations}** → **{ownerSettings.locations.addLocation}** → name and type (warehouse or branch). Its role is created by itself, so after this you can add a person for it. The name can be changed later, the type cannot. A location that has goods cannot be deleted.

Questions to the assistant: **{ownerSettings.tabs.assistant}** → choose the month. It shows who asked what, the answer, which data was read, what it could not answer and an estimate of the cost (the exact amount is only on the Google Cloud bill). Press a question to open it.

Monthly report: **{ownerSettings.tabs.reports}** → choose the month → **{ownerSettings.reports.download}**. An Excel file with the company totals, every location, and a sheet for each branch and warehouse: incoming, received, sold, given to other locations, loans and corrections. Months before July 2026 are approximate.
