roles: branch, warehouse, owner
# Telegram messages
- A branch or warehouse gets a message when another location sends it a request (also for a sale or a loan) or a transfer. Warehouses also get one when the owner sends new goods. The owner gets one for a new stock correction.
- There is no message when your own request is approved or rejected; look in **{nav.branchRequests}**.
- To connect:
1. The owner saves your phone number in **{nav.settings}** → **{ownerSettings.tabs.users}**. You must have signed in to the app at least once before this.
2. Open the company bot in Telegram and press Start.
3. Share your number with the button. This is done once.
- If the bot says the number is not in the system, ask the owner to save exactly that number.
- Commands: /lang changes the message language, /status shows if you are connected, /help shows help, /stop turns messages off, /start turns them on again.
- The messages only inform. Approving and accepting is done in the app.
