# AI assistant for the WMS: analysis and plan

Written 2027-01-01 from `mentour_dev/AI_ASSISTANT_BRIEF.md` and this project's code. Stages 1, 1b, 2 and 3 are built: see `AI_ASSISTANT_SETUP.md`. 21 articles instead of 16, and all of them go to every role, because together they are small (about 25 KB).

## Verdict

| Part | Doable here? | What is missing |
|---|---|---|
| 1. "How do I…" answers | Yes | The help articles (about 16) |
| 2. Guided tours | Yes | 61 tours in `src/data/tours.js`; places are found by their text, so no marks in the screens and no `driver.js` |
| 3. Answers from the user's own data | Yes, with one extra rule | The tools must limit branch and warehouse users to their own location (see "Main risk") |

**No server to buy and no second Supabase project.** It runs as one more Edge Function in the same project, next to `telegram-bot` and `telegram-notify`.

## Why it fits in the same Supabase project

- Edge Functions run on separate machines, not on the small 0.5 GB database server. The AI itself runs at Google. So the red memory warning does not get worse because of the function.
- Free plan limits: 500,000 calls a month, 256 MB memory, 2 s of CPU per request (waiting for the AI does not count), 150 s in total. 15 users will not get near them. The Telegram functions share the 500,000.
- The database gets a few small reads per data question, less than opening the sale screen, plus one small row per question for the log.

## What changes compared to Mentour

| Mentour | WMS | Why |
|---|---|---|
| Python, FastAPI, Docker server | One Edge Function (`ai-assistant`, TypeScript) | No server needed |
| Qdrant + embeddings | **None**: all articles of the user's role go into the prompt | About 16 short articles fit easily (roughly 12,000 tokens per role). Nothing to index, no wrong search results |
| Separate Postgres, 4 tables | 1 table, `ai_questions` | Daily limit, cost, and questions the articles could not answer |
| Chat history in a database | In the user's browser | Simplest. Limit: not shared between phone and computer |
| Articles in EN + RU | Articles in one language; the AI answers in the user's language | Button names come from the app's own language files, so they always match the screen |
| 130 tours | 61 | The WMS is smaller |
| Own JWT check | Supabase checks the login, the function reads the role from `users_list` | Already exists |

Move to search (`pgvector` in the same database) only if the articles of one role grow past about 50,000 tokens.

## How it works

1. The chat widget sends the question, the last few messages, the language and the user's login to `ai-assistant`.
2. The function reads the role and location with the **user's own login**. Not approved = refused, as everywhere else.
3. It sends Gemini the role's articles, the role's tour list and (stage 3) the read-only tools.
4. Gemini answers. The function checks that the role has the chosen tour, writes one row to `ai_questions` and returns the answer.

The Gemini key is an Edge Function secret, never in the browser or the repo. The service key is not used for reading business data.

## Main risk: branches can read each other's data

In the repo's SQL, any approved user may **read** all rows. Each screen filters to its own location by itself; the database does not enforce it. In Mentour the backend did enforce it, so "use the user's own token" was enough. Here it is not.

So each tool gets the location from the user's row, never from the AI or the question:

| Role | Sees |
|---|---|
| Owner | Everything |
| Warehouse | Stock everywhere (as in the app now), its own requests, deliveries and history |
| Branch | Stock everywhere (as in the app now), only its own sales, loans and requests |

Check what production really allows before stage 3 (read-only):

```sql
SELECT tablename, policyname, permissive, cmd, qual
FROM pg_policies
WHERE schemaname = 'public' AND cmd IN ('SELECT', 'ALL')
  AND tablename IN ('transactions', 'transaction_items', 'product_list', 'branch_requests',
                    'branch_request_items', 'products', 'users_list')
ORDER BY tablename, policyname;
```

## Cost

Google's prices on 2027-01-01, per 1 million tokens:

| Model | Input | Output |
|---|---|---|
| `gemini-3.1-flash-lite` (start with this) | $0.25 | $1.50 |
| `gemini-3.8-flash` (if answers are not good enough) | $1.50 | $7.50 |

Stage 1 sends about 6,000 to 9,000 tokens per question, so 1,000 help questions cost **about $2 to $3** with Flash-Lite. Data questions (stage 3) call the AI 2 or 3 times: up to about $15 per 1,000. With `gemini-3.8-flash`, about 5 to 6 times more.

Gemini runs on **Vertex AI** (the owner's choice, 2027-01-01): it is billed to the Google Cloud account, and Google does not use the data to train its models. There is no free tier there, and the $300 trial credit does not cover Gemini for accounts opened from 2026-11-16.

No spending limit (the owner's decision): the owner sees the use and cost in Settings → Assistant. 500 questions per user per day only stop a broken account.

## Stages

### Stage 1: help answers
- About 16 articles, written from the real screens: home and stock, sale, loan, returns, Sales/Loans by product, requests (new, outgoing, incoming, from the last batch), transfers, corrections, audit, Stock Monitor, incoming batches, pairs, catalog, settings and users, Telegram, profile.
- `ai-assistant` function, `ai_questions` table (SQL + undo + test), chat button in the three layouts, texts in 4 languages.
- Turned on for the **owner only** first, then warehouses, then branches.
- Check: 40 test questions in Uzbek (Latin and Cyrillic), Russian and English. Uzbek quality is the thing to prove here.

### Stage 1b: speak instead of typing (answers stay as text)
Built 2027-01-01; real Uzbek speech not tested yet.
- A microphone button in the chat. The recording goes to `ai-assistant`, Gemini turns it into text, and **the text appears in the input box**. The user checks it and presses Send; from there it is a normal question.
- No new service or library: the browser records, Gemini accepts the formats phones and computers make (WebM, and M4A from iPhones).
- Up to 60 seconds per recording. The sound is not stored anywhere.
- Cost: about 32 tokens per second of sound, well under $1 per 1,000 spoken questions.
- Works only on HTTPS (the live site) and `localhost`, not on `http://192.168...`.
- Open question: how well Gemini hears Uzbek, product names and SKUs. Test first with about 20 real recordings from the shop. If it is poor, replace only this step with a speech service that is better at Uzbek.

### Stage 2: tours
- Built: 61 tours, a "Show me" button under the answer. A tour stops at the right page or window and never points at a button that decides something (approve, reject, sell, send, save).
- `node scripts/build-ai-help.mjs` fails when a tour names a text that no longer exists or a deciding button.
- The menu lists in `src/data/navLinks.jsx` already say which pages each role has.

### Stage 3: questions about data (read-only)
Built 2027-01-01 in `data.ts` (nine lookups), with the owner's page Settings → Assistant. The owner decided: everything may be sent to Google, no spending limit, the owner sees all use in the app.

The first idea was:

First tools, chosen from what the screens already load:

| Tool | Roles |
|---|---|
| Where is product X, how many, how many free | all |
| Sales of a day or period, by product | owner all, branch own |
| Who has open loans, which are overdue | owner all, branch own |
| Open requests and transfers, waiting for whom | all, own only for branch and warehouse |
| What is still to arrive in incoming batches | owner, warehouse |
| Products at 0 or running low | all |
| History of one product at one location | owner all, others own |

The AI passes names or SKUs; the tool finds the product. Several matches = it asks which one. Results are cut to 30 rows.

Customer names and phone numbers may be sent to the AI (the owner's decision).

### Not in the plan
Actions ("sell 2 of this"), spoken answers, chat through Telegram, a usage page (a query on `ai_questions` is enough at first).

## Needed from the owner

1. A Google Cloud project with Vertex AI enabled and billing on (see `AI_ASSISTANT_SETUP.md`).
2. A monthly limit in dollars.
3. Yes or no: may borrower names and sale numbers be sent to Google?
4. Running the SQL and deploying the function, as with Telegram.
