// Guided tours: the help chat offers one under an answer ("Show me").
// A tour only leads to the right page, tab or window and ends there. It must never point
// at a button that decides something (approve, reject, sell, send, save, delete).
//
// steps (the last one is where the tour ends, with the text in `end`):
//   "@home"                       the menu link whose address ends with /home; skipped on that page
//   "nav.home"                    the button, field or title with this text ({a|b}: b for warehouses);
//                                 a tab (aria-pressed) that is already open is skipped
//   { wait, uz, uzc, ru, en }     the user picks something themselves (a batch, a product);
//                                 the tour goes on when the next step's place appears
// `when` is for the AI: what the user wants to see.
// After a change run: node scripts/build-ai-help.mjs (checks every text) and deploy the function.

const REQUESTS = ["@branch-requests", "branchRequests.modeToggle.requests"];
const INCOMING_REQUESTS = [...REQUESTS, "branchRequests.tabs.incoming|warehouseRequests.tabs.incoming"];
const TRANSFERS = ["@branch-requests", "branchRequests.modeToggle.transfers"];
const SALE = ["@history", "branchOperations.tabs.sale"];
const SALE_DAY = [...SALE, "branchOperations.saleSection.history", "branchOperations.saleHistory.byDate"];
const LOAN = ["@history", "branchOperations.tabs.loan"];
const ACTIVE_LOANS = [...LOAN, "branchOperations.loanSection.activeLoans"];
const PICK_BATCH = {
  wait: "#main table",
  uz: "Kerakli partiyani bosing. Ro‘yxat bo‘sh bo‘lsa, hozircha partiya yo‘q.",
  uzc: "Керакли партияни босинг. Рўйхат бўш бўлса, ҳозирча партия йўқ.",
  ru: "Нажмите на нужную партию. Если список пуст, партий пока нет.",
  en: "Press the batch you need. If the list is empty, there are no batches yet.",
};
const PICK_LOCATION = {
  wait: "ownerInventoryBatches.locationsTitle",
  uz: "Pastdagi ro‘yxatdan kerakli joyni bosing.",
  uzc: "Пастдаги рўйхатдан керакли жойни босинг.",
  ru: "Ниже нажмите на нужное место: склад или филиал.",
  en: "Below, press the location you need.",
};
const PICK_PRODUCT = {
  wait: "ownerHome.searchPlaceholder",
  uz: "Mahsulotni nomi yoki SKU bo‘yicha toping va qatori oxiridagi qalamchani bosing.",
  uzc: "Маҳсулотни номи ёки SKU бўйича топинг ва қатори охиридаги қаламчани босинг.",
  ru: "Найдите товар по названию или SKU и нажмите карандаш в конце его строки.",
  en: "Find the product by name or SKU and press the pencil at the end of its row.",
};

export const TOURS = [
  // ── branch and warehouse ──
  {
    id: "stock_why", roles: ["branch", "warehouse"], when: "why the quantity of a product is what it is, its history of changes",
    steps: ["@stock-monitor", "ownerAnalytics.monitor.search"],
    end: {
      uz: "Mahsulot nomi yoki SKU ni yozing va uni bosing. Har bir o‘zgarish ko‘rinadi: nima bo‘lgan, nechta, kim qilgan va undan keyingi qoldiq.",
      uzc: "Маҳсулот номи ёки SKU ни ёзинг ва уни босинг. Ҳар бир ўзгариш кўринади: нима бўлган, нечта, ким қилган ва ундан кейинги қолдиқ.",
      ru: "Введите название или SKU и нажмите на товар. Вы увидите каждое изменение: что произошло, сколько, кто сделал и какой остаток стал.",
      en: "Type the product's name or SKU and press it. You'll see every change: what happened, how many, who did it, and the balance after it.",
    },
  },
  {
    id: "undo_approval", roles: ["branch", "warehouse"], when: "cancel an approval given by mistake",
    steps: INCOMING_REQUESTS,
    end: {
      uz: "Siz tasdiqlagan, lekin hali qabul qilinmagan qatorni toping. Unda {branchRequests.outgoing.cancelBtn|warehouseRequests.actions.cancel} tugmasi bor: tovar qoldig‘ingizga qaytadi, qator esa yana qaroringizni kutadi.",
      uzc: "Сиз тасдиқлаган, лекин ҳали қабул қилинмаган қаторни топинг. Унда {branchRequests.outgoing.cancelBtn|warehouseRequests.actions.cancel} тугмаси бор: товар қолдиғингизга қайтади, қатор эса яна қарорингизни кутади.",
      ru: "Найдите строку, которую вы одобрили, но её ещё не получили. На ней есть кнопка {branchRequests.outgoing.cancelBtn|warehouseRequests.actions.cancel}: товар вернётся в ваш остаток, а строка снова будет ждать решения.",
      en: "Find the line you approved that nobody has received yet. It has the button {branchRequests.outgoing.cancelBtn|warehouseRequests.actions.cancel}: the goods return to your stock and the line waits for your decision again.",
    },
  },
  {
    id: "answer_request", roles: ["branch", "warehouse"], when: "answer requests from other locations (approve or reject)",
    steps: INCOMING_REQUESTS,
    end: {
      uz: "Bu yerda boshqa joylardan kelgan so‘rovlar. Mahsulot va sonini tekshiring. Tasdiqlasangiz, tovar qoldig‘ingizdan darhol chiqadi. Qarorni o‘zingiz qabul qilasiz.",
      uzc: "Бу ерда бошқа жойлардан келган сўровлар. Маҳсулот ва сонини текширинг. Тасдиқласангиз, товар қолдиғингиздан дарҳол чиқади. Қарорни ўзингиз қабул қиласиз.",
      ru: "Здесь запросы от других мест. Проверьте товар и количество. После одобрения товар сразу уходит из вашего остатка. Решение принимаете вы.",
      en: "Requests from other locations are here. Check the product and the quantity. If you approve, the goods leave your stock at once. From here you decide.",
    },
  },
  {
    id: "ask_goods", roles: ["branch", "warehouse"], when: "ask another location for goods",
    steps: [...REQUESTS, "branchRequests.tabs.new|warehouseRequests.tabs.new",
      // the page remembers the other way of a branch, which has no search; a warehouse has one way (its tab is open: skipped)
      "branchRequests.newRequest.modeSearch|warehouseRequests.tabs.new", "branchRequests.newRequest.searchPlaceholder|warehouseRequests.new.searchPlaceholder"],
    end: {
      uz: "Mahsulotni toping, har bir joydan nechta kerakligini yozing va savatga qo‘shing. O‘zingiz yubormaguningizcha hech narsa ketmaydi.",
      uzc: "Маҳсулотни топинг, ҳар бир жойдан нечта кераклигини ёзинг ва саватга қўшинг. Ўзингиз юбормагунингизча ҳеч нарса кетмайди.",
      ru: "Найдите товар, укажите, сколько нужно из каждого места, и добавьте в корзину. Пока вы сами не отправите, ничего не уйдёт.",
      en: "Find the product, type how many you want from each location and add it to the cart. Nothing is sent until you send it yourself.",
    },
  },
  {
    id: "my_requests", roles: ["branch", "warehouse"], when: "see own sent requests, receive goods that were asked for, cancel a waiting request",
    steps: [...REQUESTS, "branchRequests.tabs.outgoing|warehouseRequests.tabs.outgoing"],
    end: {
      uz: "Bu yerda siz yuborgan so‘rovlar. Kutayotganini bekor qilish mumkin. Tasdiqlangani yo‘lda: tovar qo‘lingizga tekkanda shu yerda qabul qilasiz.",
      uzc: "Бу ерда сиз юборган сўровлар. Кутаётганини бекор қилиш мумкин. Тасдиқлангани йўлда: товар қўлингизга текканда шу ерда қабул қиласиз.",
      ru: "Здесь запросы, которые отправили вы. Ожидающий можно отменить. Одобренный уже в пути: когда товар будет у вас в руках, примите его здесь.",
      en: "The requests you sent are here. A waiting one can be cancelled. An approved one is on the way: receive it here when the goods are in your hands.",
    },
  },
  {
    id: "request_history", roles: ["branch", "warehouse"], when: "find an old or finished request",
    steps: [...REQUESTS, "branchRequests.tabs.history|warehouseRequests.tabs.history"],
    end: {
      uz: "Bu yerda oxirgi 30 kunda yakunlangan so‘rovlar. Eskirog‘ini ko‘rish uchun sanani o‘zgartiring. Mahsulot nomi yoki SKU bo‘yicha qidirish ham mumkin.",
      uzc: "Бу ерда охирги 30 кунда якунланган сўровлар. Эскироғини кўриш учун санани ўзгартиринг. Маҳсулот номи ёки SKU бўйича қидириш ҳам мумкин.",
      ru: "Здесь завершённые запросы за последние 30 дней. Чтобы увидеть более старые, измените даты. Можно искать по названию или SKU.",
      en: "Finished requests of the last 30 days are here. Change the dates to see older ones. You can also search by product name or SKU.",
    },
  },
  {
    id: "send_transfer", roles: ["branch", "warehouse"], when: "send own goods to another location (transfer)",
    steps: [...TRANSFERS, "stockTransfers.tabs.send", "stockTransfers.send.destinationLabel"],
    end: {
      uz: "Avval tovar qayerga ketishini tanlang, keyin mahsulotlarni va sonini qo‘shing. O‘zingiz yubormaguningizcha hech narsa ketmaydi.",
      uzc: "Аввал товар қаерга кетишини танланг, кейин маҳсулотларни ва сонини қўшинг. Ўзингиз юбормагунингизча ҳеч нарса кетмайди.",
      ru: "Сначала выберите, куда отправить, затем добавьте товары и количество. Пока вы сами не отправите, ничего не уйдёт.",
      en: "First choose where the goods go, then add products and quantities. Nothing is sent until you send it yourself.",
    },
  },
  {
    id: "accept_transfer", roles: ["branch", "warehouse"], when: "receive goods another location sent without a request (incoming transfer)",
    steps: [...TRANSFERS, "stockTransfers.tabs.incoming"],
    end: {
      uz: "Sizga yuborilgan tovarlar shu yerda. Faqat qo‘lingizga tekkanini qabul qiling. Hech narsa bo‘lmasa, ro‘yxat bo‘sh turadi.",
      uzc: "Сизга юборилган товарлар шу ерда. Фақат қўлингизга текканини қабул қилинг. Ҳеч нарса бўлмаса, рўйхат бўш туради.",
      ru: "Здесь товары, которые вам отправили. Принимайте только то, что уже у вас в руках. Если ничего нет, список пуст.",
      en: "Goods sent to you are here. Accept only what is really in your hands. If there is nothing, the list is empty.",
    },
  },
  {
    id: "cancel_transfer", roles: ["branch", "warehouse"], when: "see or cancel a transfer that was sent",
    steps: [...TRANSFERS, "stockTransfers.tabs.outgoing"],
    end: {
      uz: "Siz yuborgan tovarlar shu yerda. Qabul qilinmagan mahsulotni bekor qilsa bo‘ladi, u qoldig‘ingizga qaytadi.",
      uzc: "Сиз юборган товарлар шу ерда. Қабул қилинмаган маҳсулотни бекор қилса бўлади, у қолдиғингизга қайтади.",
      ru: "Здесь товары, которые отправили вы. Пока товар не приняли, его можно отменить, и он вернётся в ваш остаток.",
      en: "What you sent is here. A product that is not accepted yet can be cancelled; it comes back to your stock.",
    },
  },
  {
    id: "transfer_history", roles: ["branch", "warehouse"], when: "find an old transfer",
    steps: [...TRANSFERS, "stockTransfers.tabs.history"],
    end: {
      uz: "Yuborilgan va qabul qilingan o‘tkazmalar shu yerda. Faqat yuborilganini yoki faqat qabul qilinganini ko‘rsatish mumkin.",
      uzc: "Юборилган ва қабул қилинган ўтказмалар шу ерда. Фақат юборилганини ёки фақат қабул қилинганини кўрсатиш мумкин.",
      ru: "Здесь отправленные и полученные перемещения. Можно показать только отправленные или только полученные.",
      en: "Sent and received transfers are here. You can show only the sent or only the received ones.",
    },
  },
  {
    id: "send_correction", roles: ["branch", "warehouse"], when: "the shelf count differs from the system: report it to the owner",
    steps: ["@inventory-management", "warehouseInventory.tabs.stockCorrections", "branch.stockCorrections.form.searchPlaceholder|warehouseStockCorrections.create.searchPlaceholder"],
    end: {
      uz: "Mahsulotni toping va javonda nechta borligini yozing: farqni emas, to‘liq sonni. Yuborganingizdan keyin boshqaruvchi qaror qiladi.",
      uzc: "Маҳсулотни топинг ва жавонда нечта борлигини ёзинг: фарқни эмас, тўлиқ сонни. Юборганингиздан кейин бошқарувчи қарор қилади.",
      ru: "Найдите товар и напишите, сколько его на полке: всё количество, а не разницу. После отправки решает менеджер.",
      en: "Find the product and type how many are on the shelf: the whole number, not the difference. After you send it, the manager decides.",
    },
  },
  {
    id: "correction_status", roles: ["branch", "warehouse"], when: "has the owner approved my stock correction",
    steps: ["@inventory-management", "warehouseInventory.tabs.stockCorrections", "branch.stockCorrections.search.placeholder|warehouseStockCorrections.list.searchPlaceholder"],
    end: {
      uz: "Siz yuborgan tuzatishlar holati bilan shu yerda. Birini ochsangiz, kim qaror qilganini ko‘rasiz.",
      uzc: "Сиз юборган тузатишлар ҳолати билан шу ерда. Бирини очсангиз, ким қарор қилганини кўрасиз.",
      ru: "Здесь ваши исправления и их статус. Откройте любое, чтобы увидеть, кто принял решение.",
      en: "Your corrections with their status are here. Open one to see who decided it.",
    },
  },
  {
    id: "audit_count", roles: ["branch", "warehouse"], when: "count the stock in an audit, see own old audits",
    steps: ["@inventory-management", "warehouseInventory.tabs.auditReview"],
    end: {
      uz: "Boshqaruvchi auditni boshlagan bo‘lsa, u shu sahifaning yuqorisida turadi: uni ochib sanaysiz. Oldingi auditlaringiz pastda.",
      uzc: "Бошқарувчи аудитни бошлаган бўлса, у шу саҳифанинг юқорисида туради: уни очиб санайсиз. Олдинги аудитларингиз пастда.",
      ru: "Если менеджер начал аудит, он вверху этой страницы: откройте его и считайте. Ваши прошлые аудиты ниже.",
      en: "If the manager has started an audit, it is at the top of this page: open it and count. Your old audits are below.",
    },
  },

  // ── branch ──
  {
    id: "request_from_batch", roles: ["branch"], when: "ask for goods from the last incoming batch (new goods that came to the warehouse)",
    steps: [...REQUESTS, "branchRequests.tabs.new", "branchRequests.newRequest.modeIncoming", "branchRequests.newRequest.chinese"],
    end: {
      uz: "Xitoy yoki O‘zbekistonni tanlang: oxirgi partiyadagi tovarlar chiqadi. Har birining yoniga sonini yozasiz. Qaysi ombordan olishni ilova o‘zi tanlaydi.",
      uzc: "Хитой ёки Ўзбекистонни танланг: охирги партиядаги товарлар чиқади. Ҳар бирининг ёнига сонини ёзасиз. Қайси омбордан олишни илова ўзи танлайди.",
      ru: "Выберите Китай или Узбекистан: появятся товары последней партии. Рядом с каждым укажите количество. С какого склада взять, приложение выберет само.",
      en: "Choose Chinese or Uzbek: the goods of the last batch appear. Type how many you want next to each one. The app itself chooses which warehouse gives them.",
    },
  },
  {
    id: "product_sales", roles: ["branch"], when: "all sales and returns of one product",
    steps: [...SALE, "branchOperations.saleSection.history", "branchOperations.saleHistory.byProduct", "branchOperations.saleHistory.searchPlaceholder"],
    end: {
      uz: "Bitta mahsulotni toping: uning yil davomidagi sotuvlari va qaytishlari kunma-kun chiqadi. Sanani bossangiz, o‘sha kun ochiladi.",
      uzc: "Битта маҳсулотни топинг: унинг йил давомидаги сотувлари ва қайтишлари кунма-кун чиқади. Санани боссангиз, ўша кун очилади.",
      ru: "Найдите один товар: появятся его продажи и возвраты за год по дням. Нажмите на дату, чтобы открыть этот день.",
      en: "Find one product: its sales and returns for the year appear day by day. Press a date to open that day.",
    },
  },
  {
    id: "day_sales", roles: ["branch"], when: "what was sold on a day",
    steps: SALE_DAY,
    end: {
      uz: "Kalendardan kunni tanlang. {branchOperations.saleHistory.modeOverall} har bir mahsulotning jami sonini, {branchOperations.saleHistory.modeTransactions} har bir sotuvni alohida ko‘rsatadi.",
      uzc: "Календардан кунни танланг. {branchOperations.saleHistory.modeOverall} ҳар бир маҳсулотнинг жами сонини, {branchOperations.saleHistory.modeTransactions} ҳар бир сотувни алоҳида кўрсатади.",
      ru: "Выберите день в календаре. {branchOperations.saleHistory.modeOverall} показывает итог по каждому товару, {branchOperations.saleHistory.modeTransactions} показывает каждую продажу отдельно.",
      en: "Choose a day in the calendar. {branchOperations.saleHistory.modeOverall} adds up each product, {branchOperations.saleHistory.modeTransactions} shows each sale separately.",
    },
  },
  {
    id: "accept_sale_goods", roles: ["branch"], when: "accept goods that came from another location for a customer's sale",
    steps: SALE_DAY,
    end: {
      uz: "Sotuv qilingan kunni tanlang, kalendarda qizil nuqta bor. Kelgan tovar qatorida {branchOperations.saleHistory.statusReady} deb yozilgan. Uni faqat tovar qo‘lingizda bo‘lganda qabul qiling.",
      uzc: "Сотув қилинган кунни танланг, календарда қизил нуқта бор. Келган товар қаторида {branchOperations.saleHistory.statusReady} деб ёзилган. Уни фақат товар қўлингизда бўлганда қабул қилинг.",
      ru: "Выберите день продажи, в календаре на нём красная точка. На строке пришедшего товара написано {branchOperations.saleHistory.statusReady}. Принимайте, только когда товар у вас в руках.",
      en: "Choose the day of the sale; it has a red dot in the calendar. The line of goods that came says {branchOperations.saleHistory.statusReady}. Accept it only when the goods are in your hands.",
    },
  },
  {
    id: "sale_rejected", roles: ["branch"], when: "another location rejected goods for a sale, take them from somewhere else",
    steps: SALE_DAY,
    end: {
      uz: "Sotuv qilingan kunni tanlang. Rad etilgan qatorda ikkita kichik tugma bor: biri tovarni boshqa joydan so‘raydi, X esa qatorni yopadi. Rad etilgani bo‘lmasa, hech narsa ko‘rinmaydi.",
      uzc: "Сотув қилинган кунни танланг. Рад этилган қаторда иккита кичик тугма бор: бири товарни бошқа жойдан сўрайди, X эса қаторни ёпади. Рад этилгани бўлмаса, ҳеч нарса кўринмайди.",
      ru: "Выберите день продажи. На отклонённой строке две маленькие кнопки: одна запрашивает товар из другого места, крестик закрывает строку. Если отказов нет, ничего не будет.",
      en: "Choose the day of the sale. A rejected line has two small buttons: one asks another location for the goods, the X closes the line. If nothing was rejected, there is nothing to show.",
    },
  },
  {
    id: "customer_return", roles: ["branch"], when: "a customer brings back goods they bought",
    steps: SALE_DAY,
    end: {
      uz: "Tovar sotilgan kunni tanlang va mahsulotni toping. Uning qatoridagi qaytarish tugmasi oyna ochadi: nechta va qayerga qaytishini yozasiz, keyin tekshirasiz.",
      uzc: "Товар сотилган кунни танланг ва маҳсулотни топинг. Унинг қаторидаги қайтариш тугмаси ойна очади: нечта ва қаерга қайтишини ёзасиз, кейин текширасиз.",
      ru: "Выберите день, когда товар продали, и найдите его. Кнопка возврата на его строке открывает окно: укажете, сколько и куда вернуть, затем проверите.",
      en: "Choose the day the goods were sold and find the product. The return button on its line opens a window where you type how many go back and where, and then check it.",
    },
  },
  {
    id: "make_sale", roles: ["branch"], when: "make a sale",
    steps: [...SALE, "branchOperations.saleSection.newSale", "branchOperations.saleSection.searchPlaceholder"],
    end: {
      uz: "Mahsulotni toping va {branchOperations.productsTable.addBtn} ni bosing. Oynada har bir joydan nechta olishni yozasiz. O‘zingiz yakunlamaguningizcha sotuv bo‘lmaydi.",
      uzc: "Маҳсулотни топинг ва {branchOperations.productsTable.addBtn} ни босинг. Ойнада ҳар бир жойдан нечта олишни ёзасиз. Ўзингиз якунламагунингизча сотув бўлмайди.",
      ru: "Найдите товар и нажмите {branchOperations.productsTable.addBtn}. В окне укажете, сколько взять из каждого места. Пока вы сами не завершите, продажи не будет.",
      en: "Find the product and press {branchOperations.productsTable.addBtn}. In the window you type how many to take from each location. Nothing is sold until you finish it yourself.",
    },
  },
  {
    id: "other_stock", roles: ["branch"], when: "how many pieces of a product other locations have",
    steps: [...SALE, "branchOperations.saleSection.newSale", "branchOperations.saleSection.searchPlaceholder"],
    end: {
      uz: "Mahsulotni toping. {branchOperations.productsTable.colOverall} hamma joydagi jami son. {branchOperations.productsTable.addBtn} ni bossangiz, har bir joyda nechta borligi chiqadi; hech narsa qo‘shmasdan yopsangiz bo‘ladi.",
      uzc: "Маҳсулотни топинг. {branchOperations.productsTable.colOverall} ҳамма жойдаги жами сон. {branchOperations.productsTable.addBtn} ни боссангиз, ҳар бир жойда нечта борлиги чиқади; ҳеч нарса қўшмасдан ёпсангиз бўлади.",
      ru: "Найдите товар. {branchOperations.productsTable.colOverall} показывает общее количество во всех местах. Нажмите {branchOperations.productsTable.addBtn}, чтобы увидеть, сколько в каждом; окно можно закрыть, ничего не добавляя.",
      en: "Find the product. {branchOperations.productsTable.colOverall} is the total of all locations. Press {branchOperations.productsTable.addBtn} to see how many each one has; you can close the window without adding anything.",
    },
  },
  {
    id: "give_loan", roles: ["branch"], when: "give goods to a customer on loan",
    steps: [...LOAN, "branchOperations.loanSection.newLoan", "branchOperations.loanSection.searchPlaceholder"],
    end: {
      uz: "Mahsulotlarni qo‘shing, keyin savat yonida mijozning ismini va telefonini yoki do‘kon raqamini yozing. Qaytarish muddati 3 kun, uni o‘zgartirsa bo‘ladi.",
      uzc: "Маҳсулотларни қўшинг, кейин сават ёнида мижознинг исмини ва телефонини ёки дўкон рақамини ёзинг. Қайтариш муддати 3 кун, уни ўзгартирса бўлади.",
      ru: "Добавьте товары, затем у корзины укажите имя клиента и телефон или номер магазина. Срок возврата 3 дня, его можно изменить.",
      en: "Add the products, then by the cart type the customer's name and a phone or store number. The due date is 3 days from today; you can change it.",
    },
  },
  {
    id: "close_loan", roles: ["branch"], when: "a customer returned loaned goods or paid for them",
    steps: ACTIVE_LOANS,
    end: {
      uz: "Mijozning qarzini toping va oching. Har bir mahsulot yonida ikki tugma bor: tovar qaytdi yoki puli to‘landi. To‘lansa, sotuv bo‘lib yoziladi.",
      uzc: "Мижознинг қарзини топинг ва очинг. Ҳар бир маҳсулот ёнида икки тугма бор: товар қайтди ёки пули тўланди. Тўланса, сотув бўлиб ёзилади.",
      ru: "Найдите долг клиента и откройте его. У каждого товара две кнопки: товар вернули или за него заплатили. Если заплатили, это станет продажей.",
      en: "Find the customer's loan and open it. Each product has two buttons: the goods came back, or they were paid for. Paid goods become a sale.",
    },
  },
  {
    id: "accept_loan_goods", roles: ["branch"], when: "accept goods that came from another location for a loan",
    steps: ACTIVE_LOANS,
    end: {
      uz: "Mijozning qarzini oching. Boshqa joydan kelayotgan tovarlar alohida bo‘limda turadi. Tovar qo‘lingizga tekkanda shu yerda qabul qilasiz.",
      uzc: "Мижознинг қарзини очинг. Бошқа жойдан келаётган товарлар алоҳида бўлимда туради. Товар қўлингизга текканда шу ерда қабул қиласиз.",
      ru: "Откройте долг клиента. Товары, которые едут из других мест, показаны отдельно. Примите их здесь, когда они будут у вас в руках.",
      en: "Open the customer's loan. Goods coming from other locations are in their own part. Accept them here when they are in your hands.",
    },
  },
  {
    id: "late_loans", roles: ["branch"], when: "who is late with a loan, change a loan's due date or note",
    steps: ACTIVE_LOANS,
    end: {
      uz: "Muddati o‘tganlar birinchi turadi, necha kun kechikkani yozilgan. Qarzni ochsangiz, muddat va izoh yonida {branchOperations.activeLoans.edit} bor.",
      uzc: "Муддати ўтганлар биринчи туради, неча кун кечиккани ёзилган. Қарзни очсангиз, муддат ва изоҳ ёнида {branchOperations.activeLoans.edit} бор.",
      ru: "Просроченные идут первыми, видно, на сколько дней. Откройте долг: рядом со сроком и заметкой есть {branchOperations.activeLoans.edit}.",
      en: "Late ones are first, with the number of days. Open a loan: next to the due date and the note there is {branchOperations.activeLoans.edit}.",
    },
  },
  {
    id: "product_loans", roles: ["branch"], when: "who took a product on loan and whether it came back",
    steps: [...LOAN, "branchOperations.loanSection.history", "branchOperations.loanHistory.viewByProduct", "branchOperations.loanHistory.searchPlaceholder"],
    end: {
      uz: "Bitta mahsulotni toping: uni kim olgani va nechtasi qaytgani yoki to‘langani chiqadi, masalan 2/5. Qatorni bossangiz, hammasi ochiladi.",
      uzc: "Битта маҳсулотни топинг: уни ким олгани ва нечтаси қайтгани ёки тўлангани чиқади, масалан 2/5. Қаторни боссангиз, ҳаммаси очилади.",
      ru: "Найдите один товар: увидите, кто его брал и сколько вернули или оплатили, например 2/5. Нажмите на строку, чтобы увидеть подробности.",
      en: "Find one product: you'll see who took it and how many came back or were paid for, for example 2/5. Press a row to see the details.",
    },
  },
  {
    id: "day_loans", roles: ["branch"], when: "loans given on a day, finished loans",
    steps: [...LOAN, "branchOperations.loanSection.history", "branchOperations.loanHistory.viewByDate"],
    end: {
      uz: "Kalendardan kunni tanlang: o‘sha kuni berilgan qarzlar chiqadi, yakunlanganlari ham.",
      uzc: "Календардан кунни танланг: ўша куни берилган қарзлар чиқади, якунланганлари ҳам.",
      ru: "Выберите день в календаре: появятся долги, выданные в этот день, в том числе закрытые.",
      en: "Choose a day in the calendar: the loans given that day appear, also the finished ones.",
    },
  },
  {
    id: "missing_here", roles: ["branch"], when: "products other locations have but this branch does not, or that are running low here",
    steps: ["@home", "branch1.home.filters.button", "branch1.home.filters.stock.label"],
    end: {
      uz: "{branch1.home.filters.stock.outOfStock}: boshqa joylarda bor, sizda yo‘q mahsulotlar. {branch1.home.filters.stock.lowStock}: sizda oz qolganlari. Tanlab, filtrni qo‘llang.",
      uzc: "{branch1.home.filters.stock.outOfStock}: бошқа жойларда бор, сизда йўқ маҳсулотлар. {branch1.home.filters.stock.lowStock}: сизда оз қолганлари. Танлаб, филтрни қўлланг.",
      ru: "{branch1.home.filters.stock.outOfStock}: есть в других местах, но нет у вас. {branch1.home.filters.stock.lowStock}: у вас осталось мало. Выберите и примените фильтр.",
      en: "{branch1.home.filters.stock.outOfStock}: other locations have them, you don't. {branch1.home.filters.stock.lowStock}: few are left here. Choose one and apply the filter.",
    },
  },

  // ── warehouse ──
  {
    id: "shelf_count", roles: ["warehouse"], when: "the shelf has a different number than the system while answering a request",
    steps: INCOMING_REQUESTS,
    end: {
      uz: "Har bir kutayotgan qatorda tizimdagi soningiz ko‘rinadi. Yonidagi kichik tugma oyna ochadi: javondagi haqiqiy sonni yozasiz va u boshqaruvchiga tuzatish bo‘lib boradi.",
      uzc: "Ҳар бир кутаётган қаторда тизимдаги сонингиз кўринади. Ёнидаги кичик тугма ойна очади: жавондаги ҳақиқий сонни ёзасиз ва у бошқарувчига тузатиш бўлиб боради.",
      ru: "На каждой ожидающей строке видно ваше количество в системе. Маленькая кнопка рядом открывает окно: напишите реальное количество на полке, и оно уйдёт менеджеру как исправление.",
      en: "Each waiting line shows your quantity in the system. The small button next to it opens a window: type the real number on the shelf and it goes to the manager as a correction.",
    },
  },
  {
    id: "receive_batch", roles: ["warehouse"], when: "receive new goods from the owner (incoming batch), also when fewer or more arrived",
    steps: ["@owner-requests", PICK_BATCH, "warehouseBatchDetail.tabs.needsAction"],
    end: {
      uz: "Hali qabul qilinmagan tovarlar shu yerda. Qatordagi belgi oyna ochadi: nechta kelganini yozasiz va omborni tanlaysiz. Kam kelsa, qolgani kutib turadi.",
      uzc: "Ҳали қабул қилинмаган товарлар шу ерда. Қатордаги белги ойна очади: нечта келганини ёзасиз ва омборни танлайсиз. Кам келса, қолгани кутиб туради.",
      ru: "Здесь товары, которые ещё не приняты. Галочка на строке открывает окно: укажете, сколько пришло, и выберете склад. Если пришло меньше, остаток будет ждать.",
      en: "Goods that are not accepted yet are here. The tick on a line opens a window where you type how many arrived and choose the warehouse. If fewer came, the rest keeps waiting.",
    },
  },
  {
    id: "not_arrived", roles: ["warehouse"], when: "goods of an incoming batch did not arrive",
    steps: ["@owner-requests", PICK_BATCH, "warehouseBatchDetail.tabs.needsAction"],
    end: {
      uz: "Kelmagan mahsulotni toping. Uning qatoridagi X oyna ochadi, u yerda kelmaganini tasdiqlaysiz. Boshqaruvchi buni ko‘radi va qayta yuborishi mumkin.",
      uzc: "Келмаган маҳсулотни топинг. Унинг қаторидаги X ойна очади, у ерда келмаганини тасдиқлайсиз. Бошқарувчи буни кўради ва қайта юбориши мумкин.",
      ru: "Найдите товар, который не пришёл. Крестик на его строке открывает окно, где это нужно подтвердить. Менеджер увидит и сможет отправить снова.",
      en: "Find the product that did not come. The X on its line opens a window where you confirm it. The manager sees it and can send it again.",
    },
  },
  {
    id: "more_arrived", roles: ["warehouse"], when: "more goods arrived later for a line that is already finished",
    steps: ["@owner-requests", PICK_BATCH, "warehouseBatchDetail.tabs.completed"],
    end: {
      uz: "Yakunlangan mahsulotni bosib oching. Ichida {incomingParts.extraBtn} tugmasi bor: yana nechta kelganini yozasiz. Kelmadi deb belgilangan tovar uchun ham shunday.",
      uzc: "Якунланган маҳсулотни босиб очинг. Ичида {incomingParts.extraBtn} тугмаси бор: яна нечта келганини ёзасиз. Келмади деб белгиланган товар учун ҳам шундай.",
      ru: "Нажмите на завершённый товар, чтобы открыть его. Внутри есть кнопка {incomingParts.extraBtn}: укажете, сколько ещё пришло. Так же и для товара, отмеченного как не пришедший.",
      en: "Press the finished product to open it. Inside there is the button {incomingParts.extraBtn}: type how many more came. It is the same for goods marked as not arrived.",
    },
  },
  {
    id: "free_pairs", roles: ["warehouse"], when: "how many pairs (for example washbasins) are free or missing",
    steps: ["@home", "warehouseHome.search.placeholder"],
    end: {
      uz: "Juft mahsulotni (masalan, rakovinani) toping. Nomi ostida nechta bo‘sh yoki nechta yetishmasligi yozilgan. Bo‘sh degani: ombordagi asosiy mahsulotlarga kerak emas.",
      uzc: "Жуфт маҳсулотни (масалан, раковинани) топинг. Номи остида нечта бўш ёки нечта етишмаслиги ёзилган. Бўш дегани: омбордаги асосий маҳсулотларга керак эмас.",
      ru: "Найдите парный товар, например раковину. Под названием написано, сколько свободно или сколько не хватает. Свободно значит, что они не нужны основным товарам на складах.",
      en: "Find the pair product, for example a washbasin. Under its name it says how many are free or missing. Free means the main products in the warehouses don't need them.",
    },
  },
  {
    id: "low_stock_warehouse", roles: ["warehouse"], when: "products that are running low or are out of stock in the warehouse",
    steps: ["@home", "warehouseHome.filters.title", "warehouseHome.filters.stock.label"],
    end: {
      uz: "{warehouseHome.filters.stock.lowStock} yoki {warehouseHome.filters.stock.outOfStock} ni tanlang va filtrni qo‘llang.",
      uzc: "{warehouseHome.filters.stock.lowStock} ёки {warehouseHome.filters.stock.outOfStock} ни танланг ва филтрни қўлланг.",
      ru: "Выберите {warehouseHome.filters.stock.lowStock} или {warehouseHome.filters.stock.outOfStock} и примените фильтр.",
      en: "Choose {warehouseHome.filters.stock.lowStock} or {warehouseHome.filters.stock.outOfStock} and apply the filter.",
    },
  },

  // ── owner ──
  {
    id: "not_received", roles: ["owner"], when: "goods that were sent or approved but nobody has received",
    steps: ["@history", "ownerAnalytics.tabs.monitor", "ownerAnalytics.monitor.waiting.title"],
    end: {
      uz: "Shu qatorni bosing: barcha joylardagi yo‘lda qolgan tovarlar chiqadi, eng eskisi birinchi. Eskilari qizil: o‘sha joydan qabul qilishni so‘rang.",
      uzc: "Шу қаторни босинг: барча жойлардаги йўлда қолган товарлар чиқади, энг эскиси биринчи. Эскилари қизил: ўша жойдан қабул қилишни сўранг.",
      ru: "Нажмите на эту строку: появятся все товары, которые зависли в пути, самые старые первыми. Старые выделены красным: попросите это место принять их.",
      en: "Press this line: all goods stuck on the way appear, the oldest first. Old ones are red: ask that location to receive them.",
    },
  },
  {
    id: "stock_why_owner", roles: ["owner"], when: "why the quantity of a product at a location is what it is, its history of changes",
    steps: ["@history", "ownerAnalytics.tabs.monitor", "ownerAnalytics.monitor.search"],
    end: {
      uz: "Yuqorida joyni tanlang, keyin mahsulotni toping va bosing. Har bir o‘zgarish ko‘rinadi: nima bo‘lgan, nechta va kim qilgan.",
      uzc: "Юқорида жойни танланг, кейин маҳсулотни топинг ва босинг. Ҳар бир ўзгариш кўринади: нима бўлган, нечта ва ким қилган.",
      ru: "Сверху выберите место, затем найдите товар и нажмите на него. Вы увидите каждое изменение: что произошло, сколько и кто сделал.",
      en: "Choose the location above, then find the product and press it. You'll see every change: what happened, how many and who did it.",
    },
  },
  {
    id: "what_to_order", roles: ["owner"], when: "what to order, which products will run out",
    steps: ["@history", "ownerAnalytics.tabs.restock"],
    end: {
      uz: "Oxirgi 90 kunlik sotuvga qarab butun kompaniya uchun nechta buyurtma berish kerakligi chiqadi. Bu faqat maslahat, o‘zi buyurtma bermaydi.",
      uzc: "Охирги 90 кунлик сотувга қараб бутун компания учун нечта буюртма бериш кераклиги чиқади. Бу фақат маслаҳат, ўзи буюртма бермайди.",
      ru: "По продажам за последние 90 дней видно, сколько стоит заказать для всей компании. Это только совет, само ничего не заказывает.",
      en: "From the sales of the last 90 days it shows how many to order for the whole company. It is only advice and orders nothing.",
    },
  },
  {
    id: "sales_numbers", roles: ["owner"], when: "revenue, units sold, best products, sales by branch or category",
    steps: ["@history", "ownerAnalytics.tabs.analytics"],
    end: {
      uz: "Yuqorida davrni tanlang. Pastda tushum, sotilgan dona, filiallar va kategoriyalar bo‘yicha sotuv va eng yaxshi 10 ta mahsulot. Kategoriyani bossangiz, mahsulotlari chiqadi.",
      uzc: "Юқорида даврни танланг. Пастда тушум, сотилган дона, филиаллар ва категориялар бўйича сотув ва энг яхши 10 та маҳсулот. Категорияни боссангиз, маҳсулотлари чиқади.",
      ru: "Сверху выберите период. Ниже выручка, проданные штуки, продажи по филиалам и категориям и 10 лучших товаров. Нажмите на категорию, чтобы увидеть её товары.",
      en: "Choose the period at the top. Below are revenue, units sold, sales by branch and category, and the 10 best products. Press a category to see its products.",
    },
  },
  {
    id: "inventory_value", roles: ["owner"], when: "how much the goods in stock are worth at each location",
    steps: ["@history", "ownerAnalytics.tabs.analytics", "ownerAnalytics.inventory.title"],
    end: {
      uz: "Shu qatorni bosing: har bir joydagi tovarlar sotuv narxida qancha turishi chiqadi.",
      uzc: "Шу қаторни босинг: ҳар бир жойдаги товарлар сотув нархида қанча туриши чиқади.",
      ru: "Нажмите на эту строку: увидите, на какую сумму по цене продажи лежит товара в каждом месте.",
      en: "Press this line: you'll see what the goods at each location are worth by sale price.",
    },
  },
  {
    id: "activity_logs", roles: ["owner"], when: "list of all sales, loans and returns of all branches",
    steps: ["@history", "ownerAnalytics.tabs.logs"],
    end: {
      uz: "Tanlangan davrdagi barcha sotuv, qarz va qaytishlar sanasi va joyi bilan. Davrni yuqorida o‘zgartirasiz.",
      uzc: "Танланган даврдаги барча сотув, қарз ва қайтишлар санаси ва жойи билан. Даврни юқорида ўзгартирасиз.",
      ru: "Все продажи, долги и возвраты за выбранный период с датой и местом. Период меняется сверху.",
      en: "Every sale, loan and return of the chosen period with its date and location. Change the period at the top.",
    },
  },
  {
    id: "no_price", roles: ["owner"], when: "products without a price",
    steps: ["@home", "common.filters", "ownerHome.filters.noPrice"],
    end: {
      uz: "Buni belgilang va filtrni qo‘llang: narxi yo‘q mahsulotlar qoladi. Ular tushum hisobida 0 bo‘lib turadi.",
      uzc: "Буни белгиланг ва филтрни қўлланг: нархи йўқ маҳсулотлар қолади. Улар тушум ҳисобида 0 бўлиб туради.",
      ru: "Отметьте это и примените фильтр: останутся товары без цены. В выручке они считаются как 0.",
      en: "Tick this and apply the filter: only products without a price stay. They count as 0 in the revenue.",
    },
  },
  {
    id: "unlinked_pairs", roles: ["owner"], when: "products that are not linked to a pair yet",
    steps: ["@home", "common.filters", "productSet.filterTitle"],
    end: {
      uz: "{productSet.filterUnlinked} ni tanlang va filtrni qo‘llang: jufti ulanmagan mahsulotlar qoladi.",
      uzc: "{productSet.filterUnlinked} ни танланг ва филтрни қўлланг: жуфти уланмаган маҳсулотлар қолади.",
      ru: "Выберите {productSet.filterUnlinked} и примените фильтр: останутся товары без связанной пары.",
      en: "Choose {productSet.filterUnlinked} and apply the filter: only products without a linked pair stay.",
    },
  },
  {
    id: "low_stock_owner", roles: ["owner"], when: "products that are running low or are out of stock, in all locations or in one",
    steps: ["@home", "common.filters", "ownerHome.filters.stockStatus"],
    end: {
      uz: "Kerakli holatni tanlang. Pastda joyni ham tanlasangiz, faqat o‘sha joydagi son tekshiriladi.",
      uzc: "Керакли ҳолатни танланг. Пастда жойни ҳам танласангиз, фақат ўша жойдаги сон текширилади.",
      ru: "Выберите нужное состояние. Если ниже выбрать место, проверяется количество только там.",
      en: "Choose the status you need. If you also choose a location below, only its quantity is checked.",
    },
  },
  {
    id: "edit_product", roles: ["owner"], when: "change a product's price, name, SKU or category",
    steps: ["@home", PICK_PRODUCT, "ownerHome.editModal.salePrice"],
    end: {
      uz: "Shu oynada narx, nom, SKU va kategoriyani o‘zgartirasiz. O‘zingiz saqlamaguningizcha hech narsa o‘zgarmaydi.",
      uzc: "Шу ойнада нарх, ном, SKU ва категорияни ўзгартирасиз. Ўзингиз сақламагунингизча ҳеч нарса ўзгармайди.",
      ru: "В этом окне меняются цена, название, SKU и категория. Пока вы сами не сохраните, ничего не изменится.",
      en: "In this window you change the price, name, SKU and category. Nothing changes until you save it yourself.",
    },
  },
  {
    id: "link_pair", roles: ["owner"], when: "link a product to its pair, for example a cabinet and its washbasin",
    steps: ["@home", PICK_PRODUCT, "productSet.field"],
    end: {
      uz: "Juftini shu yerda nomi yoki SKU bo‘yicha toping. Bu mahsulot o‘zi kimningdir jufti bo‘lsa, shu yerda yozilgan bo‘ladi.",
      uzc: "Жуфтини шу ерда номи ёки SKU бўйича топинг. Бу маҳсулот ўзи кимнингдир жуфти бўлса, шу ерда ёзилган бўлади.",
      ru: "Найдите здесь пару по названию или SKU. Если этот товар сам является чьей-то парой, здесь будет об этом написано.",
      en: "Find the pair here by name or SKU. If this product is itself someone's pair, it says so here.",
    },
  },
  {
    id: "new_product", roles: ["owner"], when: "add a new product",
    steps: ["@settings", "ownerSettings.tabs.categories", "ownerSettings.products.addProduct", "ownerHome.editModal.productName"],
    end: {
      uz: "Nom va SKU ni yozing, kategoriya va narxni tanlang. Qoldiq 0 dan boshlanadi: tovar kiruvchi partiya orqali keladi.",
      uzc: "Ном ва SKU ни ёзинг, категория ва нархни танланг. Қолдиқ 0 дан бошланади: товар кирувчи партия орқали келади.",
      ru: "Укажите название и SKU, выберите категорию и цены. Остаток начинается с 0: товар приходит через входящие партии.",
      en: "Type the name and SKU, choose the category and prices. The stock starts at 0: goods come in through incoming batches.",
    },
  },
  {
    id: "add_category", roles: ["owner"], when: "add, rename or delete a product category",
    steps: ["@settings", "ownerSettings.tabs.categories", "ownerSettings.categories.addCategory"],
    end: {
      uz: "Bu tugma yangi kategoriya oynasini ochadi. Borlarini pastdagi ro‘yxatda qalamcha bilan o‘zgartirasiz. Mahsuloti bor kategoriyani o‘chirib bo‘lmaydi.",
      uzc: "Бу тугма янги категория ойнасини очади. Борларини пастдаги рўйхатда қаламча билан ўзгартирасиз. Маҳсулоти бор категорияни ўчириб бўлмайди.",
      ru: "Эта кнопка открывает окно новой категории. Существующие меняются карандашом в списке ниже. Категорию с товарами удалить нельзя.",
      en: "This button opens the window for a new category. Existing ones are changed with the pencil in the list below. A category with products can't be deleted.",
    },
  },
  {
    id: "add_user", roles: ["owner"], when: "add a new employee",
    steps: ["@settings", "ownerSettings.tabs.users", "userManagement.actions.addUser", "userManagement.form.emailLabel"],
    end: {
      uz: "Xodimning Google pochtasini, ismini va rolini kiriting. Joyi roldan o‘zi aniqlanadi. Keyin u shu Google hisobi bilan kiradi.",
      uzc: "Ходимнинг Google почтасини, исмини ва ролини киритинг. Жойи ролдан ўзи аниқланади. Кейин у шу Google ҳисоби билан киради.",
      ru: "Укажите Google-почту сотрудника, имя и роль. Место определится по роли само. Потом он входит через этот аккаунт Google.",
      en: "Type the person's Google email, name and role. The location comes from the role by itself. After that they sign in with this Google account.",
    },
  },
  {
    id: "manage_user", roles: ["owner"], when: "change a user's role, stop or give back access, set the Telegram phone",
    steps: ["@settings", "ownerSettings.tabs.users", "#main tbody tr"],
    end: {
      uz: "Har bir xodim qatorida tugmalar bor: rol, ism va Telegram telefonini o‘zgartirish hamda ruxsatni to‘xtatish yoki qaytarish.",
      uzc: "Ҳар бир ходим қаторида тугмалар бор: рол, исм ва Telegram телефонини ўзгартириш ҳамда рухсатни тўхтатиш ёки қайтариш.",
      ru: "В строке каждого сотрудника есть кнопки: изменить роль, имя и телефон для Telegram, а также закрыть или вернуть доступ.",
      en: "Each person's row has buttons: change the role, name and Telegram phone, and stop or give back their access.",
    },
  },
  {
    id: "add_location", roles: ["owner"], when: "add a new branch or warehouse, rename one",
    steps: ["@settings", "ownerSettings.tabs.locations", "ownerSettings.locations.addLocation"],
    end: {
      uz: "{ownerSettings.locations.addLocation} tugmasi yangi filial yoki ombor oynasini ochadi. Uning roli o‘zi yaratiladi, keyin unga xodim qo‘shasiz. Nomini ro‘yxatdagi qalamcha o‘zgartiradi.",
      uzc: "{ownerSettings.locations.addLocation} тугмаси янги филиал ёки омбор ойнасини очади. Унинг роли ўзи яратилади, кейин унга ходим қўшасиз. Номини рўйхатдаги қаламча ўзгартиради.",
      ru: "Кнопка {ownerSettings.locations.addLocation} открывает окно нового филиала или склада. Роль для него создаётся сама, потом добавьте сотрудника. Название меняется карандашом в списке.",
      en: "The button {ownerSettings.locations.addLocation} opens the window for a new branch or warehouse. Its role is created by itself; then add a person for it. The pencil in the list changes a name.",
    },
  },
  {
    id: "monthly_report", roles: ["owner"], when: "download the monthly report (Excel)",
    steps: ["@settings", "ownerSettings.tabs.reports", "ownerSettings.reports.selectMonth"],
    end: {
      uz: "Oyni tanlang va pastdagi tugma bilan Excel faylni yuklab oling. Unda umumiy jami va har bir filial va ombor uchun alohida varaq bor.",
      uzc: "Ойни танланг ва пастдаги тугма билан Excel файлни юклаб олинг. Унда умумий жами ва ҳар бир филиал ва омбор учун алоҳида варақ бор.",
      ru: "Выберите месяц и скачайте файл Excel кнопкой ниже. В нём общий итог и отдельный лист для каждого филиала и склада.",
      en: "Choose the month and download the Excel file with the button below. It has the company totals and a sheet for each branch and warehouse.",
    },
  },
  {
    id: "assistant_use", roles: ["owner"], when: "see what people ask the assistant, its answers and its cost",
    steps: ["@settings", "ownerSettings.tabs.assistant", "##assistant-month"],
    end: {
      uz: "Oyni tanlang. Pastda har bir odam nechta savol bergani va taxminiy narxi, undan keyin savollarning o‘zi. Savolni bossangiz, javob va o‘qilgan ma’lumotlar ochiladi.",
      uzc: "Ойни танланг. Пастда ҳар бир одам нечта савол бергани ва тахминий нархи, ундан кейин саволларнинг ўзи. Саволни боссангиз, жавоб ва ўқилган маълумотлар очилади.",
      ru: "Выберите месяц. Ниже видно, сколько вопросов задал каждый человек и примерная стоимость, затем сами вопросы. Нажмите на вопрос, чтобы увидеть ответ и прочитанные данные.",
      en: "Choose the month. Below is how many questions each person asked and about what it cost, then the questions themselves. Press one to see the answer and the data that was read.",
    },
  },
  {
    id: "create_batch", roles: ["owner"], when: "create an incoming batch and send new goods to the warehouse",
    steps: ["@incoming-product", "ownerIncomingBatches.buttons.createBatch"],
    end: {
      uz: "{ownerIncomingBatches.buttons.createBatch} tugmasi tovar qayerdan kelishini so‘raydi va partiyani yaratadi. Keyin uni ochib, mahsulotlarni qo‘shasiz. O‘zingiz yubormaguningizcha ombor ko‘rmaydi.",
      uzc: "{ownerIncomingBatches.buttons.createBatch} тугмаси товар қаердан келишини сўрайди ва партияни яратади. Кейин уни очиб, маҳсулотларни қўшасиз. Ўзингиз юбормагунингизча омбор кўрмайди.",
      ru: "Кнопка {ownerIncomingBatches.buttons.createBatch} спросит, откуда товар, и создаст партию. Затем откройте её и добавьте товары. Пока вы сами не отправите, склад её не увидит.",
      en: "The button {ownerIncomingBatches.buttons.createBatch} asks where the goods come from and creates the batch. Then open it and add products. The warehouse sees nothing until you send it yourself.",
    },
  },
  {
    id: "batch_arrived", roles: ["owner"], when: "how a sent batch arrived: what came, what is missing, send not arrived goods again",
    steps: ["@incoming-product", PICK_BATCH, "ownerBatchDetail.sections.otherItems"],
    end: {
      uz: "Har bir mahsulotning holati yozilgan. Mahsulotni bossangiz, qachon va nechta kelgani ochiladi. Kelmagan qatorni bossangiz, uni qayta yuborish oynasi chiqadi.",
      uzc: "Ҳар бир маҳсулотнинг ҳолати ёзилган. Маҳсулотни боссангиз, қачон ва нечта келгани очилади. Келмаган қаторни боссангиз, уни қайта юбориш ойнаси чиқади.",
      ru: "У каждого товара виден статус. Нажмите на товар, чтобы увидеть, когда и сколько пришло. Если нажать на не пришедшую строку, откроется окно для повторной отправки.",
      en: "Each product shows its status. Press a product to see when and how many came. Pressing a line that did not arrive opens the window to send it again.",
    },
  },
  {
    id: "decide_corrections", roles: ["owner"], when: "approve or reject stock corrections from branches and warehouses",
    steps: ["@inventory-batches", PICK_LOCATION, "ownerInventoryBatchDetail.tabs.userDetected"],
    end: {
      uz: "Kerakli oyni oching: tizimdagi son, sanalgan son, farq va izoh ko‘rinadi. Kutayotganlari bo‘yicha qarorni o‘zingiz qabul qilasiz.",
      uzc: "Керакли ойни очинг: тизимдаги сон, саналган сон, фарқ ва изоҳ кўринади. Кутаётганлари бўйича қарорни ўзингиз қабул қиласиз.",
      ru: "Откройте нужный месяц: видно количество в системе, посчитанное, разницу и комментарий. По ожидающим решение принимаете вы.",
      en: "Open the month you need: you'll see the system number, the counted number, the difference and the comment. For the waiting ones, you decide.",
    },
  },
  {
    id: "audit_results", roles: ["owner"], when: "see the results of an old audit at a location",
    steps: ["@inventory-batches", PICK_LOCATION, "ownerInventoryBatchDetail.tabs.ownerAudits"],
    end: {
      uz: "Shu joyning barcha auditlari. Birining tafsilotini ochsangiz, har bir mahsulotning tizimdagi va sanalgan soni chiqadi. Eng katta farq bo‘yicha saralash mumkin.",
      uzc: "Шу жойнинг барча аудитлари. Бирининг тафсилотини очсангиз, ҳар бир маҳсулотнинг тизимдаги ва саналган сони чиқади. Энг катта фарқ бўйича саралаш мумкин.",
      ru: "Все аудиты этого места. Откройте подробности любого: по каждому товару видно, сколько было в системе и сколько посчитали. Можно отсортировать по самой большой разнице.",
      en: "All audits of this location. Open the details of one: each product shows the system number and the counted number. You can sort by the biggest difference.",
    },
  },
  {
    id: "start_audit", roles: ["owner"], when: "start an audit or see how the open audit is going",
    steps: ["@inventory-batches"],
    end: {
      uz: "Auditni boshlash tugmasi shu sahifaning yuqorisida. Audit ochiq bo‘lsa, o‘sha tugma kim sanab bo‘lganini ko‘rsatadi. Sanash paytida hech kim sotmasligi va tovar yubormasligi kerak.",
      uzc: "Аудитни бошлаш тугмаси шу саҳифанинг юқорисида. Аудит очиқ бўлса, ўша тугма ким санаб бўлганини кўрсатади. Санаш пайтида ҳеч ким сотмаслиги ва товар юбормаслиги керак.",
      ru: "Кнопка начала аудита вверху этой страницы. Если аудит уже идёт, эта же кнопка покажет, кто закончил считать. Во время подсчёта никто не должен продавать и отправлять товар.",
      en: "The button that starts an audit is at the top of this page. If one is open, the same button shows who has finished counting. Nobody should sell or send goods while counting.",
    },
  },
  {
    id: "all_requests", roles: ["owner"], when: "see all requests between branches and warehouses",
    steps: ["@branch-requests", "ownerBranchRequests.filters.search"],
    end: {
      uz: "Filial yoki mahsulot bo‘yicha qidiring, yonidan holatni, qayerdan va qayerga ekanini tanlang. Bu yerda faqat ko‘rasiz, qarorni joylarning o‘zi qabul qiladi.",
      uzc: "Филиал ёки маҳсулот бўйича қидиринг, ёнидан ҳолатни, қаердан ва қаерга эканини танланг. Бу ерда фақат кўрасиз, қарорни жойларнинг ўзи қабул қилади.",
      ru: "Ищите по филиалу или товару, рядом выберите статус, откуда и куда. Здесь можно только смотреть, решения принимают сами филиалы и склады.",
      en: "Search by branch or product, and next to it choose the status, the source and the destination. You can only look here; the locations decide.",
    },
  },
  {
    id: "catalog_suggestions", roles: ["owner"], when: "catalog website: group colours and sizes of one product into a model",
    steps: ["@catalog", "ownerCatalog.tabs.suggestions"],
    end: {
      uz: "Ilova bir modelga o‘xshagan mahsulotlarni o‘zi guruhlaydi. Guruhni ochib, nomi, o‘lchami va ranglarini tekshirasiz. Yangi model saytda o‘chiq turadi.",
      uzc: "Илова бир моделга ўхшаган маҳсулотларни ўзи гуруҳлайди. Гуруҳни очиб, номи, ўлчами ва рангларини текширасиз. Янги модел сайтда ўчиқ туради.",
      ru: "Приложение само собирает товары, похожие на одну модель. Откройте группу и проверьте название, размеры и цвета. Новая модель на сайте выключена.",
      en: "The app itself groups products that look like one model. Open a group and check its name, sizes and colours. A new model starts switched off on the site.",
    },
  },
  {
    id: "catalog_singles", roles: ["owner"], when: "catalog website: products that are not in the catalog yet",
    steps: ["@catalog", "ownerCatalog.tabs.singles"],
    end: {
      uz: "Katalogda yo‘q mahsulotlar. Keraklilarini belgilang: har biridan alohida model, hammasidan bitta model qilish yoki bor modelga qo‘shish mumkin.",
      uzc: "Каталогда йўқ маҳсулотлар. Кераклиларини белгиланг: ҳар биридан алоҳида модел, ҳаммасидан битта модел қилиш ёки бор моделга қўшиш мумкин.",
      ru: "Товары, которых нет в каталоге. Отметьте нужные: из каждого можно сделать отдельную модель, из всех одну или добавить их в существующую.",
      en: "Products that are not in the catalog. Tick the ones you need: make each its own model, make one model from all, or add them to an existing one.",
    },
  },
  {
    id: "catalog_models", roles: ["owner"], when: "catalog website: show or hide a model on the site, edit a model",
    steps: ["@catalog", "ownerCatalog.tabs.models"],
    end: {
      uz: "Barcha modellar. Har birining qatorida saytda ko‘rsatish yoki yashirish kaliti va tahrirlash uchun qalamcha bor. Bir nechtasini belgilab, birga yoqish mumkin.",
      uzc: "Барча моделлар. Ҳар бирининг қаторида сайтда кўрсатиш ёки яшириш калити ва таҳрирлаш учун қаламча бор. Бир нечтасини белгилаб, бирга ёқиш мумкин.",
      ru: "Все модели. В строке каждой есть переключатель показа на сайте и карандаш для изменения. Можно отметить несколько и включить вместе.",
      en: "All models. Each row has a switch to show it on the site and a pencil to edit it. You can tick several and switch them on together.",
    },
  },
  {
    id: "catalog_colours", roles: ["owner"], when: "catalog website: saved colours",
    steps: ["@catalog", "ownerCatalog.tabs.colours"],
    end: {
      uz: "Rangni bir marta saqlaysiz, keyin istalgan mahsulotga tanlaysiz. Bu yerda o‘zgartirsangiz, ishlatilgan hamma joyda o‘zgaradi.",
      uzc: "Рангни бир марта сақлайсиз, кейин исталган маҳсулотга танлайсиз. Бу ерда ўзгартирсангиз, ишлатилган ҳамма жойда ўзгаради.",
      ru: "Сохраните цвет один раз и выбирайте его для любых товаров. Если изменить его здесь, он изменится везде, где используется.",
      en: "Save a colour once, then pick it for any product. Changing it here changes it everywhere it is used.",
    },
  },
];
