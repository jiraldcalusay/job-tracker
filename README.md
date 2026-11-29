# Job Tracker

A Chrome / Edge extension that saves the jobs you apply to on JobStreet, Indeed, LinkedIn and company career sites into your own job list. View, edit, search and export the list in the Job Tracker page; Google Sheets is optional.

## What you get

**Saving jobs**
- **Click Apply** on a job site (including **Apply with Indeed**): the job is saved right away. A card in the corner shows its title and company, with **Undo**. If Apply takes you to the application in a new tab, even on the company's own site, the card shows there too. On pages browsers keep extensions out of, such as PDFs, a desktop notification says it instead.
- **Right-click** a job page: **Job Tracker > Add this job**.
- The toolbar button, <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd>, or **Add manually** on the Job Tracker page.

Each job gets the company, job title, source, a clean link (e.g. `https://ph.jobstreet.com/job/88412345`), the salary (`₱60,000 – ₱80,000`), the work setup (On-site, Remote or Hybrid), today's date, the status `Waiting for response`, and the first email address in the description, if any. Jobs you already saved aren't added twice, even from a different link to the same posting. That needs a job number in the link: on JobStreet it's taken from the job's own **Quick apply** button, so a job open in a panel over the results is recognised correctly.

The salary comes from the site's salary field. When there isn't one, a labelled line in the job description is used, such as *Salary Range: 50,000 to 60,000 Php* (also **Salary:**, **Pay:**, **Compensation:** and the like). Unlabelled amounts are left out, and things like "13th month pay" aren't mistaken for a salary.

**Work Setup** comes from what the posting says, in this order: the site's own label (such as *Hybrid work*), its location (*Makati City (Hybrid)*), a labelled line in the description (*Work Set-up: Hybrid*, *Work Arrangement: WFH*), the page's job data, the title (*Developer (Remote)*, *Developer - Full Onsite*), or a clear phrase in the description (*full onsite*, *permanent WFH*, *hybrid set-up*). When it says none of these, or the description says different things, the cell is left blank for you to pick. Saved jobs with a blank cell are filled in from their saved location or title after an update that reads these better.

**The Job Tracker page** (toolbar button > **Open Job Tracker**)
- An editable table with the columns of the old sheet, plus **Work Setup** beside Salary Range.
- The top bar, the bar with search and the buttons, the column headings, the checkboxes and the footer with the keyboard shortcuts stay in place while you scroll. The page itself scrolls, not a box around the table, so when the columns are wider than the window, the sideways scrollbar is at the bottom of the window.
- Click a cell to edit it; <kbd>Enter</kbd> saves, <kbd>Esc</kbd> cancels, <kbd>Tab</kbd> and the arrow keys move between cells.
- Arrange the columns like in a spreadsheet: **drag a heading** to move a column, **drag its right edge** to resize it, or **double-click the edge** to fit the column to what's in it (up to 800 pixels). <kbd>Esc</kbd> cancels a drag. Your layout is remembered.
- The **last column** fills the rest of the window until you drag or double-click its right edge. After that it keeps that width and the table ends there (to widen it past the window, hold the mouse at the window's side). **View > Reset table to default** makes it fill again.
- **Click a status** to choose another from a menu of colored labels. **Work Setup** works the same way: On-site, Remote, Hybrid or Not set.
- **Right-click a row** for **Copy** (rows to paste into Google Sheets) and **Delete** (with Undo). On a checked row they apply to every checked row. The <kbd>Menu</kbd> key or <kbd>Shift</kbd>+<kbd>F10</kbd> opens it from a cell. Right-clicking a link keeps the browser's own menu, for opening or copying the link.
- The **View** menu hides or shows columns, switches between comfortable and compact rows, and resets the table. Hidden columns are still searched and still exported.
- Search, a status filter (a dropdown beside the search box that shows how many jobs each status has, with the number of jobs shown next to it), sorting by any column (click its heading), and delete with Undo: tick the rows, then **Delete** in the bar that appears above the footer. The bar also shows the keyboard shortcuts.
- With rows selected, <kbd>Esc</kbd> clears the selection and <kbd>Delete</kbd> deletes the selected rows, with **Undo** available. These shortcuts leave cell editing and dialogs to handle their own keys.
- **How to add jobs** (top bar, next to Settings) explains every way to save a job.
- Light and dark mode follow your system setting. The font is [Geist](https://vercel.com/font) (SIL Open Font License, bundled in `extension/fonts`).
- Jobs you save from other tabs appear right away.

**Export and import**
- **Download CSV** or **Download Excel (.xlsx)** (real dates, clickable links, frozen header). The columns are in the order you've arranged them in the table. Hidden columns are included, so a download is a full copy.
- **Copy rows for Google Sheets** to paste into a sheet: the column headings, then a row per job, in the same column order.
- Select rows with their checkboxes and press <kbd>Ctrl</kbd>+<kbd>C</kbd> (<kbd>Cmd</kbd>+<kbd>C</kbd> on Mac) to copy them for Google Sheets. When editing a cell or selecting text, the shortcut copies that text as usual.
- **Import CSV** brings in a list from a spreadsheet, skipping jobs you already have.

## Install (2 minutes)

1. Open `chrome://extensions` (Edge: `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and choose this project's `extension` folder. The Job Tracker page opens.
3. Pin the extension: click the puzzle-piece icon in the toolbar, then the pin next to **Job Tracker**.

**Moving from your Google Sheet:** in the sheet choose **File > Download > Comma-separated values (.csv)**, then click **Import CSV** in Job Tracker. Columns are matched by name; dates like `2026-11-28`, `11/28/2026` and `Nov 28, 2026` are understood.

## Your data

Your jobs are stored by the extension in this browser profile. They don't sync to other computers or browsers, and **removing the extension deletes them**, so download a copy (Export) now and then. To move to another computer, Download CSV here and use Import CSV there.

Nothing is sent anywhere unless you connect a Google Sheet (below).

## What the extension can access

- **Job sites** (JobStreet, JobsDB, SEEK, Indeed, LinkedIn, Glassdoor, Kalibrr, OnlineJobs.ph, Bossjob, Greenhouse, Lever, Workday, SmartRecruiters, Workable, Ashby): to notice Apply clicks and read jobs.
- **All other websites**: only to show the card on the page Apply takes you to, often a company's own site. Those pages aren't read; Job Tracker reads one only when you right-click it or use the toolbar button there.
- **script.google.com** and **localhost**: only for the optional Google Sheet connection.

## Optional: Google Sheets

The simple ways need no setup:
- **Export > Download CSV**, then in Google Sheets **File > Import > Upload**, as a new sheet.
- **Export > Copy rows for Google Sheets**, then click cell A1 of an empty sheet and paste.

Both start with the column headings and follow the column order of your table, hidden columns included. To add to a sheet that already has jobs, paste below its last row and delete the pasted headings; its columns need to be in the same order. That includes **Work Setup**: give an older sheet a column of that name in the same place first.

To have jobs added to a sheet automatically, set up the Job Tracker web app (a small Google Apps Script attached to the sheet). Then in Job Tracker open **Settings > Google Sheets**, paste its address, and turn on **Also add each new job to the sheet**. **Send all jobs to the sheet now** copies everything, skipping jobs already there. The web app writes into your **Job Updates** table, so the table keeps its formatting and dropdowns. It fills the columns the table has, matched by name, so add a **Work Setup** column to get that too.

### Set up the web app (about 10 minutes)

**Option A: copy and paste**

1. Open your sheet and go to **Extensions > Apps Script**.
2. Click **Project Settings** (gear icon) and tick **Show "appsscript.json" manifest file in editor**.
3. In the **Editor**, replace `appsscript.json` with `src/appsscript.json`, and `Code.gs` with `src/Code.js`.
4. Add files with **+**, named exactly: **Script** `Job` (`src/Job.js`), **Script** `Bookmarklet` (`src/Bookmarklet.js`), **HTML** `Index` (`src/Index.html`).
5. **Save**, then **Deploy > New deployment > Web app**. Set Execute as **Me** and Who has access **Only myself**.
6. Click **Deploy > Authorize access**. Google says it "hasn't verified this app" because it's your own private script: choose **Advanced > Go to ... (unsafe) > Allow**.
7. Open the **Web app** URL. Under **Job Tracker extension**, click **Copy**, then paste the address in Job Tracker's Settings.

**Option B: with clasp, from this folder**

```sh
npm install
npm run link -- <SCRIPT_ID>   # Script ID: Extensions > Apps Script > Project Settings
npx clasp login               # first turn on "Google Apps Script API" at https://script.google.com/home/usersettings
npm run deploy                # web app URL: https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec
```

**After changing the code**, update the existing deployment so its address stays the same: `npm run redeploy -- <DEPLOYMENT_ID>`, or in the editor **Deploy > Manage deployments >** pencil **> New version > Deploy**.

The web app page also works on its own, e.g. on a phone: paste a link, add jobs by hand, or use its **Track job** bookmark in browsers without the extension. Its settings (`TABLE_NAME`, `DEFAULT_STATUS`, ...) are at the top of `Code.js`.

## Troubleshooting

- **Clicking Apply did nothing.** Check that **Add jobs when I click Apply** is on (Settings, or the toolbar button). Job pages that were open while you reloaded the extension work without a refresh; if one still does nothing, refresh it. The right-click menu works either way.
- **No card on a company's site.** Reload Job Tracker if it offers to, and check that its **Site access** is **On all sites** (`chrome://extensions` > Job Tracker > **Details**). For pages browsers keep extensions out of, such as PDFs, you get a desktop notification instead: allow your browser's notifications in Windows **Settings > System > Notifications**, with **Do not disturb** off.
- **The card on job sites or the Apply button doesn't match this guide.** After the files change, Chrome keeps running the old version on job sites until the extension is reloaded, while the Job Tracker page already looks new. The page then shows **Reload Job Tracker**: click it (your jobs stay), or click **Reload** for Job Tracker in `chrome://extensions`.
- **LinkedIn says "No job details on this page".** Reload Job Tracker in `chrome://extensions`, then refresh LinkedIn and open a job in the details panel before using Apply or the right-click menu. The reader supports the search-results view as well as individual job pages, including jobs you've already applied to (no Apply button): it then works from the job's **About the job** section, so let that section load first.
- **A saved job is missing its salary.** After reloading the extension and refreshing the posting, use **Job Tracker > Add this job** again. If the page supplies a salary and the saved salary is empty, the existing row is updated and the card says **Salary added to saved job**. An existing salary and your other saved fields are kept.
- **A field is missing or wrong.** Sites change their pages from time to time. Click the cell and fix it. The page readers are in `src/Bookmarklet.js`.
- **Google Sheets: "didn't answer".** The connection uses your Google sign-in in this browser. Open the web app once while signed in to the account that owns the sheet. If you're signed in to several Google accounts, the sheet's owner must be the default one.

## Development

```sh
npm install
npm test                  # all tests
npm run build:extension   # after changing src/Job.js or src/Bookmarklet.js (also copies the fonts); then reload the extension
npm run dev               # local preview of the web app with a practice sheet (http://localhost:3456)
```

The `test/` folder is not part of this repository. `npm test` and `npm run dev` (which uses the tests' practice sheet) work only in a copy that has it.

To fill the table with made-up jobs, open the Job Tracker page with `?dev` at the end of its address (`chrome-extension://<ID>/app.html?dev`) and click **Add 50 dummy jobs**. They're saved in the same list as your own jobs. To remove them later, search for `Dummy job`, tick the box in the table's header and click **Delete**.

To try the Google Sheet connection without touching a real sheet, run `npm run dev` and paste `http://localhost:3456/` in Job Tracker's Settings. Jobs then go to the practice sheet at http://localhost:3456/sheet/edit.

| File | Role |
| --- | --- |
| `extension/app.*` | The Job Tracker page: table, editing, import, export, settings |
| `extension/base.css`, `icons.js`, `fonts/` | Shared look: fonts, colors, controls and line icons |
| `extension/background.js` | Saving jobs (Apply, menu, popup, shortcut), the confirmation card, the Google Sheet connection |
| `extension/store.js` | The job list in extension storage, and the status colors |
| `extension/dev.js` | Made-up jobs for the developer button (`app.html?dev`) |
| `extension/export.js` | CSV, Excel (.xlsx) and copy-for-Sheets export; CSV import |
| `extension/content.js` | Notices Apply clicks on job sites |
| `extension/popup.*` | The toolbar button |
| `src/Bookmarklet.js` | Reads job details from a page (copied to `extension/extractor.js`) |
| `src/Job.js` | Clean-up rules: links, salary, duplicates (copied to `extension/job.js`) |
| `src/Brand.js` | JT monogram geometry; the extension build generates its SVG and transparent PNG icons |
| `src/Code.js`, `src/Index.html` | The optional Google Sheets web app |
| `scripts/dev-server.mjs` | `npm run dev` |
