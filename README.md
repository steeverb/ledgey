# Ledgey

A small money manager for two people. You download statements and CSVs from your banks, drop them into Ledgey, and it builds a dashboard of spending, budgets, cash flow and net worth. Every figure links back to the file and row it came from.

Ledgey has no server, no sign-in and no bank linking. It's a set of static files. Each person opens it in their own browser, and their data stays in that browser on their own device.

## Where your data lives

- **Storage:** the browser's IndexedDB on the device you're using. Nothing is uploaded anywhere. GitHub Pages only serves the app's code.
- **Each device is separate:** your Mac and your iPhone keep their own data, and so do you and your partner. There's no sync in v1.
- **Backups:** Settings > Backups downloads one file locked with a passphrase (AES-GCM, key from PBKDF2-SHA256 with 310,000 rounds). Restoring it on another device copies everything over. Without the passphrase the file can't be opened, and Ledgey can't recover a lost passphrase.
- **Ask:** questions are read by Ledgey itself, or by Ollama running on your own Mac if you switch it on. The model only turns your words into a request like "spending, dining, October". Ledgey works out the figures from your rows, so no amounts go to the model.
- **Cost:** $0. Free GitHub Pages needs a public repository. That makes the code public, never your data. A private repository with Pages needs GitHub Pro ($4 a month).

Safari can clear site data for sites you haven't opened in a while. Installing Ledgey to the Dock or home screen avoids that, and Ledgey asks the browser to keep its storage when you import a file. Keep a recent backup anyway.

## Try it locally

You need Python 3 (already on every Mac).

```
cd ledgey
python3 -m http.server 8000
```

Open http://localhost:8000 and go to Settings > Sample data > Load sample data to see the app filled in with six months of made-up accounts. One card statement in the sample is deliberately off by a missing purchase, so you can see what a failed statement check looks like. Clear the sample from the same place before importing your own files.

The `samples/` folder has made-up Chase CSVs you can use to try the importer.

Opening `index.html` straight from Finder won't work, because browsers don't run modules or service workers from `file://`.

## Deploy to GitHub Pages

1. Create a new **public** repository on GitHub, for example `ledgey`.
2. Upload the contents of this folder to the root of the repository (drag them onto the repository's page, or push with git).
3. In the repository, open Settings > Pages. Under "Build and deployment", pick "Deploy from a branch", choose `main` and `/ (root)`, and save.
4. After a minute the app is at `https://YOUR-USERNAME.github.io/ledgey/`.

There's no build step. The files are served as they are.

### Shipping an update

The service worker keeps a copy of the app for offline use. When you change any file, also change the version in the first line of `sw.js`:

```
const CACHE = 'ledgey-v1.0.1';
```

and the `VERSION` in `js/views/settings.js`. Browsers pick up the new version on the next visit and use it from the visit after that. Data isn't touched by updates.

## Install it

- **Mac, Safari:** open the Pages address, then File > Add to Dock.
- **Mac, Chrome:** the install icon at the right of the address bar.
- **iPhone:** open the address in Safari, tap Share, then Add to Home Screen.

Installed, Ledgey opens in its own window and works offline.

## Adding your partner

There's nothing to set up on your side. Your partner:

1. Opens the same Pages address on their own Mac and installs it.
2. Puts their first name in Settings.
3. Adds their own accounts and imports their own files.

Their data lives in their browser and yours lives in yours. Neither of you can see the other's. To see a figure together, one of you can send the other an encrypted backup and share the passphrase in person, though restoring a backup replaces everything in the browser that restores it. For joint accounts, the person who downloads the statements imports them.

Each account has an owner and each row has a cardholder: Me, Partner or Shared. Use Shared for a joint account or a card you both use. Rows imported into an account start with that account's owner, and the Overview shows spending by cardholder.

Live shared data needs a small backend. The plan for that is in "Later" below.

## Using it

### Accounts

Add each account under Accounts: checking, savings, credit card, retirement or brokerage. Ledgey gives each one a short code (CHK, SAP and so on) that appears in file references like `SAP-2026-10 · row 14`.

### Importing CSVs

Import > choose the account > drop the CSV. Ledgey:

- recognizes Chase card and Chase checking CSVs on its own
- asks you to match the columns once for any other layout, then remembers it for that account
- skips rows it has already seen, and tells you when you drop the same file twice
- sorts rows into categories using your rules first, then the bank's own category
- offers to save the last running balance as a statement balance, for checking CSVs that have a Balance column

Each import becomes a source file with an id like `CHK-2026-10`. Row numbers are the file's own line numbers, with the header as line 1, so you can open the CSV and find the row.

### Importing statement PDFs

Ledgey reads PDFs for balances only. Transactions come from CSVs.

1. Import > choose the account > drop the PDF.
2. Ledgey lists every amount it found next to a label. Pick the closing balance (and the opening balance if you want it) and check the period dates.
3. Ledgey remembers which labels you picked for that account and selects them for you next time.

PDFs are read on your device with PDF.js. A scanned statement with no text in it can't be read; type the balance in on the account's page instead.

### Statement checks

For checking, savings and card accounts, Ledgey checks each statement: opening balance plus the rows in the period should equal the closing balance. Each account's page shows every statement as Ties, Off (with the difference) or No opening. When a month is off, the usual cause is a missing or duplicate row. The account page lets you add a reconciling row if you'd rather book the difference.

Card balances are stored as negative numbers (money owed) and shown as positive amounts owed.

### Keeping balances current

Once a month, after statements close:

- **Checking and savings:** import the CSV and tick the box that saves the running balance.
- **Cards, retirement and brokerage:** drop in the statement PDF, or use **Update balances** (in the sidebar, and on Accounts and Net worth). It lists every account with its last balance and how old it is, with one box each. Set the date, fill in the boxes you have, leave the rest empty and save once. For cards, enter the amount owed.

A balance read from a file is kept if you type one for the same account and date. A typed balance on the same date is replaced.

### Card payments and reminders

For each card, Ledgey keeps the payment due date and minimum payment from its latest statement:

- **From the PDF:** Ledgey reads the payment due date and picks the "Minimum Payment Due" line. Check both before saving; the minimum label is remembered per card like the balance.
- **Typed in:** Update balances has a due date and minimum box next to each card.

The Overview's Card payments section lists each card's due date, the minimum, what's owed, and whether it's paid, using payment rows dated after the statement closed. A payment counts once you import the card's CSV that has it. A card due within a week, or overdue, also shows under Alerts.

**Reminders:** Ledgey has no server, so it can't send notifications itself. It hands the due date to your calendar instead. Add the reminders after each month's statements are in.

- **Google Calendar** opens Google Calendar's new-event page with the payment filled in as an all-day event. Pick which calendar it goes in (yours, or a shared one so both of you see it) and save. Google applies that calendar's default notification for all-day events; change it on that page before saving if you want a different one. A link can't set reminders reliably, so Ledgey doesn't try. Set the default under Google Calendar's settings for that calendar, "All-day event notifications".
- **Apple Calendar** downloads a calendar file with alerts at 9 AM three days before and on the day. Open it from Downloads to add it to Calendar; with iCloud it reaches your iPhone. Add all to Apple Calendar puts every unpaid card in one file.

The same file can go into Google Calendar on a computer: Settings > Import & export > Import, then pick the calendar. Google often ignores the file's alerts on import, so the Google Calendar button is the better route there.

### Categories and rules

Change a row's category on Transactions and Ledgey offers to make a rule, so similar rows go there from now on. Categories, budgets and rules are all under Categories.

### Ask

Ask answers questions like:

- What's my cash flow looking like?
- How much did we spend on dining last month?
- Am I over budget this month?
- What's our net worth?
- What were my biggest expenses in the last 3 months?

Each answer links to the rows behind it. Ledgey reads these phrasings itself. For freer wording, switch on Ollama.

## Ollama (optional)

[Ollama](https://ollama.com) runs a language model on your Mac. Ledgey only sends it your question and the names of your categories and accounts.

1. Install Ollama and pull a small model:
   ```
   ollama pull llama3.2
   ```
2. Allow your Pages site to reach it. In Terminal:
   ```
   launchctl setenv OLLAMA_ORIGINS "https://YOUR-USERNAME.github.io"
   ```
   Then quit Ollama from the menu bar and open it again. This setting resets when the Mac restarts, so run it again after a restart, or add it to a login item.
3. In Ledgey, Settings > Questions with Ollama: switch Ollama on, leave the address as `http://localhost:11434`, pick the model, and press Test.

If Test fails while Ollama is running, the browser may be blocking an https page from calling localhost. Chrome allows it and may ask once. Safari is stricter and may refuse. When Ollama can't be reached, Ask falls back to Ledgey's built-in reader and says so.

The app's content security policy only allows `localhost:11434`. To use another address, change `connect-src` in `index.html`.

## Development

Plain JavaScript modules, no framework and no build step.

```
index.html             app shell, meta tags, content security policy
manifest.webmanifest   install details
sw.js                  offline cache (bump CACHE on every release)
css/app.css            all styles
js/app.js              header, sidebar, router
js/store.js            IndexedDB storage
js/model.js            accounts, categories, totals, budgets, balances, statement checks, net worth
js/csv.js              CSV parsing and bank layouts
js/importer.js         import preview, duplicate checks, commit
js/statement.js        finding balances and periods in statement text
js/pdfreader.js        PDF.js wrapper
js/ask.js              question reading, Ollama call, answers
js/crypto.js           encrypted backups
js/ics.js              calendar files for card payment reminders
js/charts.js           SVG charts
js/sample.js           made-up sample data
js/views/*.js          one file per screen: render(ctx) returns HTML, bind(root, ctx) wires events
vendor/pdfjs/          PDF.js 4.10.38 (Apache 2.0, see its LICENSE)
tests/                 Node tests for the logic
samples/               made-up CSVs for trying the importer
```

Run the tests with Node 20 or later:

```
npm test
```

They cover CSV parsing, Chase layouts, duplicate detection, statement checks on the sample data, balance and period reading from statement text, question reading and answers, and backup encryption. There's no package to install.

Money is added up in whole cents to avoid rounding drift. Amounts are signed from the account's point of view: money in is positive and money out is negative. A card purchase is negative and a card payment is positive.

To add another bank's CSV layout, add an entry to `BUILTIN_LAYOUTS` in `js/csv.js`. Otherwise the column matcher handles it and remembers it per account.

## Later

- **Shared data:** a free Supabase project with one row per user, holding data encrypted on the device before upload, so the server never sees plain figures. Each of you signs in with an email link. That's the smallest step from here that keeps the privacy model.
- **iPhone and Mac in step:** the same backend would keep a person's devices in sync.

## License

PDF.js is included under the Apache License 2.0 (`vendor/pdfjs/LICENSE`). The rest of the code is yours to license as you like.
