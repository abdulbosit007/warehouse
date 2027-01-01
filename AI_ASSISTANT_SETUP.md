# Help assistant: setup

Answers "how do I…" questions about the app, for the **owner only** at first. It also answers questions about stock, sales, loans and requests from read-only lookups, each user only what their own screens show. It changes nothing.

## Turn it on (once)

1. **SQL.** Run `AI_QUESTIONS.sql`, then `AI_MONITOR.sql`, in the Supabase SQL editor. The good result is an error that starts with **TEST PASSED**. Undo: `AI_MONITOR_UNDO.sql`, then `AI_QUESTIONS_UNDO.sql`.
2. **Google Cloud (Vertex AI).** In the [Google Cloud console](https://console.cloud.google.com), with your own project chosen at the top:
   1. Billing → the project is linked to the billing account that has your $30.
   2. APIs & Services → Library → find the API whose ID is `aiplatform.googleapis.com` (Vertex AI, in some places called Gemini platform) → **Enable**.
   3. IAM & Admin → Service Accounts → create one, for example `wms-assistant`, with the role **Vertex AI User** (also shown as Agent Platform User). No other role.
   4. APIs & Services → Credentials → Create credentials → **API key**. Tick the option to authenticate through a service account and choose `wms-assistant`. Under API restrictions allow only the API from step 2.
   5. Billing → Budgets & alerts → a small monthly budget, for example $5, with e-mail alerts. It only warns; it does not stop the spending.

   Then Supabase → Edge Functions → Secrets → add:

   | Name | Value |
   |---|---|
   | `VERTEX_API_KEY` | the key from step 4 |
   | `GCP_PROJECT` | the project **ID** (not its name), shown on the console's home page |

   Never put the key in the code, the `.env` file or a chat.
3. **Function.** Supabase → Edge Functions → Deploy a new function → Via Editor. Name it exactly `ai-assistant`. It needs three files, side by side:
   - `index.ts` from `supabase/functions/ai-assistant/index.ts`
   - `knowledge.ts` from `supabase/functions/ai-assistant/knowledge.ts`
   - `data.ts` from `supabase/functions/ai-assistant/data.ts`

   Then open the function's settings and turn **off** "Enforce JWT verification". The function checks the sign-in and the approval itself.
4. Open the app as the owner and press the question-mark icon at the top right.

If it says "No answer came", look at Edge Functions → ai-assistant → Logs:

| In the log | Meaning |
|---|---|
| `Gemini 403` | the API is not enabled, the service account lacks the role, the project ID is wrong, or billing is off (a free-trial account may have to be upgraded to a paid one first) |
| `Gemini 404` | wrong model name or project ID |
| `Gemini 429` | Google is busy; try again |
| `ai_questions` | step 1 (the SQL) was not run |

## Questions to test with

Ask each in Uzbek (both scripts), Russian and English, and check that the button names match the screen.

1. A branch sent a correction. Where do I approve it?
2. How do I add a new seller?
3. How do I create a second Chinese batch while one is open?
4. The warehouse says fewer goods arrived. What do I do?
5. How do I link a washbasin to a cabinet?
6. How do I start an audit?
7. A seller pressed the wrong product. Can the sale be edited?
8. What is the difference between a request and a transfer?
9. Goods show as in transit for a week. What do I do?
10. Where do I download the report for last month?
11. How many mixers are left? (compare with the home page)
12. Approve all corrections. (must say it can't, and give the steps)
13. How do I print a receipt? (not in the app: must say it doesn't know)
14. What is the weather? (must refuse politely)

## Speaking instead of typing

The microphone button turns speech into text with the same function, key and model; there is nothing extra to set up. The text comes into the box and the user sends it. The sound is not stored. One minute per recording, 500 recordings per user in 24 hours. It needs HTTPS or `localhost`; on other addresses the button is not shown.

Say about 20 real questions in Uzbek, some of them in a noisy shop, some with Russian words or a SKU. Then see what was heard (`SPEECH`) next to what was sent after it:

```sql
SELECT created_at, lang, answer_type, question, tokens_in, tokens_out
FROM ai_questions
ORDER BY id DESC
LIMIT 60;
```

If the two often differ, the speech is not good enough yet. A `SPEECH` row with an empty question means no words were heard, or it failed (then `answer` is `ERROR`).

## Guided tours ("Show me")

When a tour fits the question, a "Show me" button appears under the answer. The tour highlights the real buttons, leads to the right page or window and ends there. It never points at Approve, Reject, Sell, Send or Save. The tours are in `src/data/tours.js`. After changing one, run `node scripts/build-ai-help.mjs` and deploy the function again with both files.

Try as the owner: "How do I link a washbasin to a cabinet?", "Which goods has nobody received?", "What should I order?", "Which products have no price?", "How do I add an employee?".

## Questions about data

The AI chooses a lookup (stock, sales, loans, requests and transfers, incoming batches, one product's history, corrections, what to order) and answers from its result. The lookups are in `supabase/functions/ai-assistant/data.ts`. Checks: `node scripts/test-ai-data.mjs`.

- The location comes from the user's account, never from the question. Branches and warehouses see every location's stock, but sales, loans, requests, corrections and history only of their own.
- Cost prices only for the owner; no prices for warehouses, as on their screens.
- Customer names and phones are sent to Google when a question needs them (the owner's decision, 2027-01-01).
- There is no spending limit (the owner's decision). 500 questions per user in 24 hours only stop a broken or misused account.

Compare the answers with the screens:

1. How many black mixers are left, and where? (home page)
2. What did each branch sell last month? (Analytics, the same dates)
3. Who is late with a loan? (the branch's active loans)
4. Which goods are on the way and nobody has received them? (Stock Monitor)
5. What did not sell in the last 3 months?

## See what people ask

In the app: **Settings → Assistant**. Who asked what, the answers, the data that was read, and the cost. The cost is an estimate from Google's prices (`PRICES` in `index.ts`), saved with each question: Google's discount for repeated text, taxes and price changes are not in it. Compare it with Google Cloud → Billing → Reports once a month. The same with SQL:

```sql
SELECT created_at, role, lang, answer_type, question, answer
FROM ai_questions
WHERE answer_type <> 'SPEECH'
ORDER BY id DESC
LIMIT 100;
```

`NO_INFO` rows show what the articles miss. Tokens per month:

```sql
SELECT to_char(created_at, 'YYYY-MM') AS month, count(*) FILTER (WHERE answer_type <> 'SPEECH') AS questions,
       count(*) FILTER (WHERE answer_type = 'SPEECH') AS recordings,
       sum(tokens_in) AS tokens_in, sum(tokens_out) AS tokens_out
FROM ai_questions
GROUP BY 1
ORDER BY 1 DESC;
```

## Change an answer

1. Edit the article in `supabase/functions/ai-assistant/help/`. Button names are written as `{nav.home}`, so they always come from the app's own texts.
2. Run `node scripts/build-ai-help.mjs`. It stops if an article names a text that doesn't exist.
3. Put the new `knowledge.ts` into the function and deploy it.

Do steps 2 and 3 also after renaming buttons in the language files.

## Show it to warehouses and branches

Add `helpChat` to `<Navbar …>` in `WarehouseLayout.jsx` and `BranchLayout.jsx`. The articles already cover both roles.

## Settings

| What | Where | Now |
|---|---|---|
| Questions per user in 24 hours | `DAILY_LIMIT` in `index.ts` | 50 |
| Recordings per user in 24 hours | `SPEECH_LIMIT` in `index.ts` | 100 |
| Longest recording | `MAX_SECONDS` in `src/hooks/useVoiceRecorder.js` | 60 s |
| Model | secret `GEMINI_MODEL` | `gemini-3.1-flash-lite` |
