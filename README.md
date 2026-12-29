# Jobsave

A Chrome / Edge extension that saves the jobs you apply to on JobStreet, Indeed, LinkedIn and company career sites into your own job list. View, edit, search and export the list in the Jobsave page, as a table or a board, get reminded of interviews and follow-ups, and see how your search is going.

## What you get

**Saving jobs**
- **Click Apply** on a job site (including **Apply with Indeed**): the job is saved right away. A card in the corner shows its title and company and the sheet it went into, with **Undo**. If Apply takes you to the application, in the same tab or a new one, the card shows there too, once: the application's next steps (**Continue**) don't bring it back. If the application opens over the page instead, as LinkedIn's **Easy Apply** does, the card shows in front of it; where it would cover the form's buttons, it gets smaller or takes another corner. On career pages run by Greenhouse, Lever, Workday, SmartRecruiters, Workable or Ashby, **Submit application** saves the job too, for when you came straight to the form; a job you've already saved stays as it is, with no card. On a company's own site that needs your OK first (see [What the extension can access](#what-the-extension-can-access)); until then, and on pages browsers keep extensions out of, such as PDFs, a desktop notification says it instead.
- **Settings > Confirmation card > Card style** chooses that card: **Default** (title, company and sheet, **Undo**, **Open Jobsave**), **Minimal** (one line, *Added to Jobsave*, with **Undo**) or **Hidden** (nothing on the page; the Jobsave icon in the toolbar shows a tick). Jobs you add yourself (right-click, toolbar button, shortcut) always get the full card. **Card appearance** makes the card Light, Dark or System (like your computer; the default), and **Test** shows a sample of the card you chose.
- **Right-click** a job page: **Jobsave > Add this job**. It works on any website, and is the way to add a job on sites where Apply isn't noticed, such as Upwork.
- **Save for later**, for a job you haven't applied to yet: **Jobsave > Save for later** in the right-click menu, or **Save for later** in the toolbar button's window. The job is kept under **To apply**, without a date. When you click its Apply button later, that same job is marked as applied, with today's date, instead of being added again; the card says **Marked as applied**, and its **Undo** puts the job back as it was.
- The toolbar button, <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd>, or **Add manually** on the Jobsave page.
- **Save jobs to**, in the toolbar button's window, chooses the sheet new jobs go into, however you save them. It's the sheet open on the Jobsave page, which switches to it too. When **Add this job** can't save the job, that window says why, with no desktop notification as well.

Each job gets the company, job title, source, a clean link (e.g. `https://ph.jobstreet.com/job/88412345`), the salary (`₱60,000 – ₱80,000`), the work setup (On-site, Remote or Hybrid), today's date, the status `Waiting for response`, and the first email address in the description, if any. Jobs you already saved aren't added twice, even from a different link to the same posting. Where the page's address doesn't say which job is open (Indeed's home page, for one), the same title at the same company counts as the same job; the card then offers **Add anyway**. That needs a job number in the link: on JobStreet it's taken from the job's own **Quick apply** button, so a job open in a panel over the results is recognised correctly.

When a page has no job details Jobsave can read, the card says so and offers **Save the link**, to fill in the rest yourself, and **Report it**, which opens the feedback form with the page's address in it.

The salary comes from the site's salary field. When there isn't one, a labelled line in the job description is used, such as *Salary Range: 50,000 to 60,000 Php* (also **Salary:**, **Pay:**, **Compensation:** and the like). Unlabelled amounts are left out, and things like "13th month pay" aren't mistaken for a salary.

**Work Setup** comes from what the posting says, in this order: the site's own label (such as *Hybrid work*), its location (*Makati City (Hybrid)*), a labelled line in the description (*Work Set-up: Hybrid*, *Work Arrangement: WFH*), the page's job data, the title (*Developer (Remote)*, *Developer - Full Onsite*), or a clear phrase in the description (*full onsite*, *permanent WFH*, *hybrid set-up*). When it says none of these, or the description says different things, the cell is left blank for you to pick. Saved jobs with a blank cell are filled in from their saved location or title after an update that reads these better.

**The Jobsave page** (toolbar button > **Open Jobsave**)
- **Three views** of the open sheet, with the buttons at the top left: **Table**, **Board** and **Stats**. Jobsave opens with the table or the board, whichever you used last.
- **Table:** an editable table with the columns of the old sheet, plus **Work Setup** beside Salary Range.
- **Board:** a column for each stage (To apply, Applied, Interview, Offer, Closed) and a card for each job, in the table's order, with the search and the filter working as in the table. Drag a card to another column and let go on the status you want, or click the status on the card for the same menu as in the table. A click on a card opens its details, and a right-click has the same menu as a row. From the keyboard, <kbd>Tab</kbd> goes to a card, the arrow keys to the others and <kbd>Enter</kbd> opens it.
- **Stats:** how many jobs you've applied to, how many you've heard back from (and in how many days, usually), interviews, offers and applications without a reply; your applications week by week, as a chart or a table; the interviews of the next two weeks and the applications to follow up; and which sites your applications and replies come from. All of it is worked out in your browser from the open sheet.
- **What needs you is marked** beside its date: *in 3d* or *today* for an interview in the next two weeks, and *21d* for an application that has waited 21 days without a reply (from 14 days on, up to 60; after an interview the days count from it). **Needs follow-up** in the status filter lists those applications. Once you've written to them, right-click the job and choose **Mark as followed up**: the wait starts again.
- **Reminders:** a desktop notification the day before an interview and another on the day, and one for each application when it may be time to follow up. They show once a day, from 7 in the morning, while your browser is open; a click opens the job, or the list of them. **Settings > Reminders** switches each kind off, sets the days without a reply (7, 10, 14, 21 or 30) and shows a sample (**Test**).
- **Add interview to Google Calendar** (right-click a job with an interview date, or in its details) opens Google Calendar with the event filled in, for you to check and save there. It's for the whole day: Jobsave keeps no time, so set it there.
- **New jobs are highlighted** in light blue, with a blue edge on the left: those saved since you last looked, whether from a job site, by hand, by import or by pasting (copies made by **Duplicate** aren't). A job's highlight fades when you move the mouse over it or move to one of its cells with the keyboard. The rest go when you move on to another page of the list, another filter or another sheet, or leave the tab, but only for the jobs you had in view: a new job you haven't seen yet (on another page or sheet) stays highlighted until you have.
- The top bar, the bar with search and the buttons, the column headings, the checkboxes and the footer (sheets on the left, keyboard shortcuts on the right) stay in place while you scroll. The page itself scrolls, not a box around the table, so when the columns are wider than the window, the sideways scrollbar is at the bottom of the window.
- Click a cell to edit it; <kbd>Enter</kbd> saves, <kbd>Esc</kbd> cancels, <kbd>Tab</kbd> and the arrow keys move between cells.
- Arrange the columns like in a spreadsheet: **drag a heading** to move a column, **drag its right edge** to resize it, or **double-click the edge** to fit the column to what's in it (up to 800 pixels). <kbd>Esc</kbd> cancels a drag. Your layout is remembered.
- The **last column** fills the rest of the window until you drag or double-click its right edge. After that it keeps that width and the table ends there (to widen it past the window, hold the mouse at the window's side). **View > Reset table to default** makes it fill again.
- **Click a status** to choose another from a menu of colored labels. To change several jobs at once, tick them and click **Status** in the bar that appears. A job that goes from **To apply** or **Applying** to **Applied** or **Waiting for response** gets today as its Date Applied, if it has none. **Work Setup** works the same way: On-site, Remote, Hybrid or Not set.
- **Click a date** (Date Applied or Interview Date) to open a calendar under it, with the date filled and today in blue. Click a day to save it, **Today** for today's date or **Clear** to empty the cell; the arrows beside the month go back and forward. From the keyboard: the arrow keys move a day or a week, <kbd>Page Up</kbd> and <kbd>Page Down</kbd> a month (with <kbd>Shift</kbd>, a year), <kbd>Enter</kbd> picks the day, <kbd>Tab</kbd> goes to the calendar's buttons and <kbd>Esc</kbd> closes it without a change.
- **Add manually** works the same way: its **Status** and **Work Setup** open the table's menus (the status with its colored labels), and its dates open the same calendar. <kbd>Esc</kbd> closes just the menu or calendar, not the form.
- **Right-click a row** for **Copy** (rows to paste into Google Sheets, or into another sheet here), **Paste** (after a Copy), **Favorite**, **Move to** another sheet (with Undo) and **Delete** (to the trash, with Undo). On a checked row they apply to every checked row. The <kbd>Menu</kbd> key or <kbd>Shift</kbd>+<kbd>F10</kbd> opens it from a cell. Right-clicking a link keeps the browser's own menu, for opening or copying the link.
- **Favorites:** tick jobs and click **Favorite** in the bar that appears (next to Copy), or right-click a job and choose **Favorite**. A favorite has a star by its title and stays at the top of the table, however you sort it. Choose **Favorites** in the status filter to see only them. When every chosen job is a favorite already, the button says **Unfavorite**.
- The **View** menu hides or shows columns, switches between comfortable and compact rows, and resets the table. Hidden columns are still searched and still exported.
- Search, a status filter (a dropdown beside the search box that shows how many jobs each status has, how many are favorites, how many need a follow-up and how many are in the trash, with the number of jobs shown next to it), sorting by any column (click its heading), and delete with Undo: tick the rows, then **Delete** in the bar that appears above the footer. The bar also shows the keyboard shortcuts.
- **Tick rows by dragging:** press a row's checkbox and, still holding the button, move up or down: every row you pass is ticked (or unticked, if the first one was ticked). Moving back unticks the rows you leave; near the headings or the footer the page scrolls. <kbd>Esc</kbd> before letting go puts them back as they were.
- **Pages:** the table shows 50 jobs at a time. With more, the count beside the filter says which ones (*51–100 of 230 jobs*) and the arrows next to it go to the page before and after. Searching, filtering or sorting starts again from the first page. The checkbox in the headings ticks the jobs on the page; the bar then offers **Select all 230**. Exports and Copy take every page.
- **The trash:** deleted jobs go to the trash rather than away. Choose **Trash** at the bottom of the status filter to see them; tick them (or right-click one) and choose **Restore** to put them back in the list, or **Delete forever** (<kbd>Delete</kbd>) to remove them for good, which still offers **Undo** while its message shows. Jobs in the trash can't be edited, aren't counted or exported with the rest, and don't count as already saved: applying to one again saves it anew.
- **Sheets:** up to three separate lists, as tabs at the bottom left (**+** adds one). Each has its own jobs, filter, trash and pages; the open sheet is where new jobs go, whether saved from a job site, added by hand or imported, and a job counts as already saved only if it's in that sheet. Double-click a tab (or press <kbd>F2</kbd> on it) to rename it; the arrow on each tab, or a right-click, has **Rename**, **Duplicate** and **Delete**. **Duplicate** makes *Copy of …* beside it, with copies of its jobs (not those in its trash), and opens it. Deleting a sheet asks first, then deletes it with all its jobs, those in its trash too, for good (no Undo); the last sheet can't be deleted. The table's columns and layout are the same in every sheet.
- **Jobs from one sheet to another:** right-click a job (or one of the ticked jobs) and choose **Move to** and the sheet. To copy them instead, **Copy** them (right-click, or tick them and press <kbd>Ctrl</kbd>+<kbd>C</kbd>), open the other sheet, then press <kbd>Ctrl</kbd>+<kbd>V</kbd> or right-click the table and choose **Paste**. Jobs that sheet already has are skipped; when it has them all, the message offers **Paste anyway**. Pasting works in another Jobsave tab too, but not into the trash.
- With rows selected, <kbd>Esc</kbd> clears the selection and <kbd>Delete</kbd> moves the selected rows to the trash (in the trash, deletes them forever), with **Undo** available. These shortcuts leave cell editing and dialogs to handle their own keys.
- <kbd>Ctrl</kbd>+<kbd>Z</kbd> (<kbd>Cmd</kbd>+<kbd>Z</kbd> on Mac) takes back what you did to your jobs on this page, one change at a time, the last first: an edit, a status, a favorite, a delete, a move, a paste, an import. A message says what was taken back. It remembers the last 50 changes, until you close or reload the page. (In a text box it undoes typing, as usual.) Deleting a sheet can't be taken back.
- **Messages** at the bottom (*Copied successfully*, *Added to favorites*, *Moved 2 jobs to the trash* and the like) fade out after 2 seconds. While the mouse is over one, or its **Undo** has the keyboard, it waits, so there's time to click **Undo**. Error messages stay 12 seconds. The card on job sites keeps its own timing.
- **How to add jobs** (top bar, next to Settings) explains every way to save a job.
- **Settings > Theme**: **System** (the default) follows your computer's light or dark setting, or choose **Light** or **Dark** to keep one. The toolbar button's window follows it too; the card on job sites stays as it is. The font is [Geist](https://vercel.com/font) (SIL Open Font License, bundled in `extension/fonts`).
- **Website** (top bar, left of **How to add jobs**) opens Jobsave’s website in a new tab. In a narrow window it shows only its globe icon.
- **Settings > About**: the version, **Leave a tip** (see [Tips](#tips)), the website and the privacy policy. **Leave a tip** is in the top bar too (only its heart in a narrow window).
- Jobs you save from other tabs appear right away.
- **Feedback** (top bar, also in **Settings > About**) sends a problem or an idea to Jobsave's inbox, with your email address if you'd like a reply. Below the message it shows the details that go along (versions, language, window size), which you can leave out; your jobs, resume and account are never sent. When it can't be sent, the form keeps your text and offers to open it as an email.

**Job details, and writing for a job**
- **Right-click a row > Job details** (or click a card on the board) opens everything about a job. **Details** has its columns to edit, saved as you type; what to do next, such as opening its page, adding the interview to Google Calendar or marking it as followed up; and its **History**: when it was saved, and each change of status and follow-up since. The × beside a line takes out a slip, such as a status chosen by mistake, so that Stats doesn't count it.
- **Posting** has the posting's text: Jobsave keeps it when you click Apply, so you can read it after the posting is taken down. For jobs saved before 1.20.0, or added by hand, paste it in; changes are saved as you type. Applying again to a job whose posting is blank fills it in.
- **Writing** (once it's set up, see [Writing with AI](#writing-with-ai)): **Cover letter**, **Interview prep**, **Follow-up email**, **Thank-you email** and **Form answers** for any job in your list, written from your resume and the job's posting. Open them from the job's details, from **Right-click > Write a cover letter**, or from **Cover letter** on the card after Apply. What's written is kept with the job: change it, copy it, or **Write it again**. Writing goes on if you close the details; a message says when it's ready.
- It needs you to be signed in (Settings > Account) and a resume (**Settings > Resume**: paste it, or choose a PDF, Word .docx or text file). The resume stays in this browser; before it's sent, Jobsave leaves out email addresses, phone numbers, your address, age, birthday, civil status, religion, height, weight and ID numbers.
- **Credits:** a cover letter, a follow-up or thank-you email, or a form answer uses 1, interview prep uses 2. Every account starts with 3 free. **Settings > Account** shows how many you have and sells more: ₱49 for 10, ₱149 for 35 and ₱349 for 90 (GCash, Maya, QR Ph or a card, through PayMongo), or US$5 for 40 and US$12 for 110 outside the Philippines (through Freemius). Credits don't expire. Writing that fails, or that Claude declines, uses none.
- **Asking for a rating:** once you've saved about ten jobs (the first at least three days ago), a bar asks once for a rating in the store Jobsave came from. When you set a job's status to **Offer**, a bar congratulates you and asks for a rating, or a tip. It never asks twice within 30 days, and never again once you've rated it.

**Export and import**
- **Download CSV** or **Download Excel (.xlsx)** (real dates, clickable links, frozen header). The columns are in the order you've arranged them in the table, then a **Favorite** column (Yes for favorites). Hidden columns are included, so a download is a full copy, and **Import CSV** reads the favorites back.
- **Copy rows for Google Sheets** to paste into a sheet: the column headings, then a row per job, in the same column order.
- Select rows with their checkboxes and press <kbd>Ctrl</kbd>+<kbd>C</kbd> (<kbd>Cmd</kbd>+<kbd>C</kbd> on Mac) to copy them for Google Sheets, or to paste into another of your sheets with <kbd>Ctrl</kbd>+<kbd>V</kbd>. When editing a cell or selecting text, the shortcut copies that text as usual.
- **Import CSV** brings in a list from a spreadsheet into the open sheet, skipping jobs it already has.
- Downloads and copies take the open sheet's jobs.
- **Backups** (Settings > Your data): **Download a backup** saves one file with every sheet and everything kept with the jobs: their postings and history, what was written for them, the favorites and the trash (a CSV has only the table's columns). **Restore a backup** adds the jobs in the file that aren't in Jobsave; nothing there is changed or deleted, and **Undo** takes them out again. Your resume and your settings aren't in the file.
- **Rather keep a spreadsheet?** Jobsave's website has a [free template](https://jiraldcalusay.github.io/job-tracker/job-application-tracker-template.html) for Excel and Google Sheets with the same columns and statuses. **Import CSV** reads a CSV saved from it, so you can move over later.

## Install

- **From the Chrome Web Store:** open [Jobsave - Automatic Job Tracker](https://chromewebstore.google.com/detail/jobsave-automatic-job-tra/epfkolfaddiipikcopmdjjncmgbghnbp) and click **Add to Chrome**. Microsoft Edge can install it from there too, once you allow extensions from other stores.
- **From this folder,** to run your own copy or try changes: open `chrome://extensions` (Edge: `edge://extensions`), turn on **Developer mode**, click **Load unpacked** and choose this project's `extension` folder. The Jobsave page opens.

Then pin it: click the puzzle-piece icon in the toolbar, then the pin next to **Jobsave - Automatic Job Tracker** (its full name, as in the Chrome Web Store; elsewhere it's just Jobsave).

The two are separate copies, each with its own list, so keep only one turned on: with both, every Apply is saved twice, once in each. To move your jobs from one to the other, use **Download a backup** in one and **Restore a backup** in the other (Settings > Your data), or sign in to your account in both (Settings > Account).

**Moving from your Google Sheet:** in the sheet choose **File > Download > Comma-separated values (.csv)**, then click **Import CSV** in Jobsave. Columns are matched by name; dates like `2026-11-28`, `11/28/2026` and `Nov 28, 2026` are understood.

## Your data

Your jobs are stored by the extension in this browser profile. Signed out, they don't sync to other computers or browsers, and **removing the extension deletes them**, so download a backup now and then (Settings > Your data). To move to another computer, download a backup here and restore it there.

**Signed in** (Settings > Account > **Sign in with Google**, once it's set up, see below): your job list is also kept in your account, saved as you go, and comes back on any computer where you sign in. The jobs already in the browser join the account's when you sign in; when both computers changed the same job, the later change wins. Signing out keeps the jobs in the browser. Your sheets go with them, so every computer has the same sheets with each job in its own; which sheet is open (where new jobs go) is up to each computer. Sheets you had before signing in are added to the account's, up to three. **Delete account** (same place, asked twice) deletes the account and the copy of the jobs saved in it; the jobs in the browser stay.

Signed out, nothing is sent anywhere, except what you send yourself: a message with **Feedback**, or an interview you add to Google Calendar (its job title, company, contact and link go to Google in the address of the page that opens). Signed in, your jobs go only to the Supabase project named in `extension/cloud-config.js`, where each account can reach only its own jobs. A job's posting and what was written for it go with the job; your resume doesn't. A job too long for the account (over 100 kB, with very long notes for example) stays in the browser, and Settings > Account names it until it's shorter.

**Writing** sends your resume (without the personal details above), the job's details and posting, and what you type for it, to the project's `jobsave-ai` function, which asks Anthropic's Claude to write the text and sends it back. The function keeps none of it: only your credits and, for each use, its kind, credits, model and size in tokens.

## What the extension can access

- **Job sites** (JobStreet, JobsDB, SEEK, Indeed, LinkedIn, Glassdoor, Kalibrr, OnlineJobs.ph, Bossjob, Greenhouse, Lever, Workday, SmartRecruiters, Workable, Ashby): to notice clicks on Apply (and on a career page's **Submit application**) and read jobs.
- **All other websites**, only if you allow it: to show the card on the page Apply takes you to, often a company's own site. Jobsave asks the first time it's needed: after an Apply that leads to such a site, the desktop notification offers **Show the card on every site**, and the Jobsave page shows a bar with **Allow** and **Not now**; Chrome then asks you to confirm. It's also a switch in **Settings > Confirmation card > Show the card on every site**, which takes it back too. Those pages aren't read (to keep the card off a form's buttons, Jobsave checks where they are, not what the form says); Jobsave reads one only when you right-click it or use the toolbar button there (that click gives it the page). Versions before 1.12.0 had this access from the start, and keep it after updating.
- **Notifications:** for reminders, and to say what the card would have said on pages where it can't be shown.
- **Alarms:** once an hour, to see whether there's something to remind you of, and every 5 minutes, only while you're signed in, to check for changes from your other computers.
- **Signing in** (Settings > Account) happens in the Jobsave tab itself: it goes to Google and comes back to the extension's small `signin.html` page, which only Google's and Supabase's sign-in pages may send you to.

## Using Google Sheets

There's no connection to Google Sheets, but two ways to get your jobs into one:
- **Export > Download CSV**, then in Google Sheets **File > Import > Upload**, as a new sheet.
- **Export > Copy rows for Google Sheets**, then click cell A1 of an empty sheet and paste.

Both start with the column headings and follow the column order of your table, hidden columns included. The CSV also ends with a Favorite column; copied rows don't have it. To add to a sheet that already has jobs, paste below its last row and delete the pasted headings; its columns need to be in the same order. That includes **Work Setup**: give an older sheet a column of that name in the same place first.

## Troubleshooting

- **Clicking Apply did nothing.** Check that **Add jobs when I click Apply** is on (Settings, or the toolbar button). Job pages that were open while you reloaded the extension work without a refresh; if one still does nothing, refresh it. The right-click menu works either way.
- **No card on a company's site.** Reload Jobsave if it offers to, check that **Settings > Confirmation card > Card style** isn't **Hidden**, and turn on **Show the card on every site** there (or set **Site access** to **On all sites** in `chrome://extensions` > Jobsave > **Details**). For pages browsers keep extensions out of, such as PDFs, you get a desktop notification instead: allow your browser's notifications in Windows **Settings > System > Notifications**, with **Do not disturb** off.
- **The card on job sites or the Apply button doesn't match this guide.** After the files change, Chrome keeps running the old version on job sites until the extension is reloaded, while the Jobsave page already looks new. The page then shows **Reload Jobsave**: click it (your jobs stay), or click **Reload** for Jobsave in `chrome://extensions`.
- **LinkedIn says "No job details on this page".** Reload Jobsave in `chrome://extensions`, then refresh LinkedIn and open a job in the details panel before using Apply or the right-click menu. The reader supports the search-results view as well as individual job pages, including jobs you've already applied to (no Apply button): it then works from the job's **About the job** section, so let that section load first.
- **A saved job is missing its salary.** After reloading the extension and refreshing the posting, use **Jobsave > Add this job** again. If the page supplies a salary and the saved salary is empty, the existing row is updated and the card says **Salary added to saved job**. An existing salary and your other saved fields are kept.
- **No reminders.** They need an interview date, or a date applied, and show once a day from 7 in the morning while your browser is open. Click **Settings > Reminders > Test**: if nothing appears, allow your browser's notifications in Windows **Settings > System > Notifications**, with **Do not disturb** off.
- **A field is missing or wrong.** Sites change their pages from time to time. Click the cell and fix it, and tell us with **Feedback**, with the job's link. The page readers are in `src/Bookmarklet.js`.

## Saving to an account (Supabase)

Sign-in needs a free [Supabase](https://supabase.com) project, set up once by whoever installs Jobsave. Until then Settings > Account says it isn't set up, and everything works in the browser as before.

1. **Create the project.** At supabase.com, create a project. In **SQL Editor**, run [`supabase/schema.sql`](supabase/schema.sql): it makes the `jobs` table, the rules that keep each account's jobs to itself, size limits (100 kB a job, 10,000 per account) and the function behind **Delete account**. It's safe to run again after it changes; do so when you update Jobsave.
2. **Google sign-in client.** In the [Google Cloud console](https://console.cloud.google.com/apis/credentials), set up the OAuth consent screen, then **Create credentials > OAuth client ID > Web application**. Under **Authorized redirect URIs** add `https://<project-ref>.supabase.co/auth/v1/callback` (Supabase shows this address in step 3).
3. **Turn on Google in Supabase.** **Authentication > Sign In / Providers > Google**: enable it and paste the client ID and secret from step 2.
4. **Let the extension receive the sign-in.** **Authentication > URL Configuration > Redirect URLs**: add `chrome-extension://*/signin.html` (Jobsave's own page that Google sends the tab back to; the `*` stands for the extension's ID, so Chrome and Edge both work). Without it, signing in ends on Supabase's Site URL instead (usually a `localhost` page that doesn't load).
5. **Point the extension at the project.** In **Project Settings > API keys** (or **Data API**), copy the project URL and the **anon** public key into [`extension/cloud-config.js`](extension/cloud-config.js). Both are meant to be public: the rules from step 1 do the protecting.
6. **Turn off email sign-in.** **Authentication > Sign In / Providers > Email**: disable it. Jobsave only uses Google, and an open email sign-up would let anyone make accounts with the public key.
7. **Reload Jobsave** (`chrome://extensions` > **Reload**, or the button the page offers). Then Settings > Account > **Sign in with Google**.

While Google's consent screen is in "Testing", only the Google accounts you add as test users can sign in (up to 100). To let anyone sign in, publish the consent screen; Google may ask to review it.

## Feedback by email

What people send with **Feedback** goes to a function in the same Supabase project. It checks the message, keeps it in the `feedback` table and mails it to Jobsave's inbox through [Resend](https://resend.com). Until this is set up, the form keeps what was typed and offers to write an email instead. Once:

1. **Make a free Resend account** at [resend.com](https://resend.com/signup) with the address the messages should go to, `jobsave.app@gmail.com`. It has to be that one: without a domain of your own, Resend sends only to the address the account was made with. The free plan sends up to 100 mails a day; the form stops at 60.
2. **Make a key** there, under **API Keys**, with the permission **Sending access**, and copy it: it's shown only once. Never put it in this folder, since the repository and the extension are public.
3. **Run [`supabase/feedback.sql`](supabase/feedback.sql):** in the Supabase dashboard, **SQL Editor > New query**, paste the whole file and click **Run**. It's safe to run again.
4. **Give the project the key:** in another new query, paste this with your key in it, and click **Run**. It goes into Supabase's Vault, which keeps it encrypted. Then delete the query, so the key isn't kept there as text. (The dashboard's own page for the Vault works too: the secret's name is `resend_api_key`.)

   ```sql
   select vault.create_secret('re_your_key', 'resend_api_key');
   ```

5. **Send yourself a message** with the form. It should arrive within a minute. If Gmail put it in Spam, open it there and click **Report not spam**.

**Against abuse:** a sender gets 3 messages in 10 minutes and 10 a day, and everyone together 60 a day; other websites can't send through their visitors' browsers; a message is plain text of up to 2,000 characters; and mail goes only to the address in `feedback_mail`, whatever the message says. The limits hold in the database, so changing the extension doesn't get around them. A sender is known only by a scrambled form of their internet address, cleared after a day.

**Reading them later:** Table Editor > `feedback`. Messages stay there for 12 months. A mail that failed is tried again every hour, up to 5 times in all, and `mail_error` says why it failed.

**To change the key,** run `select vault.update_secret(id, 're_new_key') from vault.secrets where name = 'resend_api_key';`. **To switch the form off,** run `revoke execute on function public.send_feedback from anon, authenticated;` (the form then offers an email); running `feedback.sql` again switches it back on.

On Supabase's free plan, a project that is hardly used for a week can be [paused](https://supabase.com/kb/faqs/platform/free-project-pausing): signing in, the account and Feedback stop until you click **Resume project** in the dashboard. Supabase sends an email before it does that.

## Tips

**Leave a tip** opens the website's tip page, `docs/tip.html`, whose button leads to Jobsave's page on Ko-fi, [ko-fi.com/jobsave](https://ko-fi.com/jobsave). The money goes to Jobsave's PayPal Business account. The link is in Jobsave (`tip` in `extension/links.js`) and in the website's footers.

How the Ko-fi page was made:

1. **[Open a PayPal Business account](https://www.paypal.com/ph/business/open-business-account) for Jobsave,** with `jobsave.app@gmail.com`, and Jobsave as the business name. It's free, and PayPal says individuals can leave out the business registration number. A personal account, which can stay as it is beside it, would work too, but [people who tip would see your legal name and email](https://help.ko-fi.com/hc/en-us/articles/115004001294-What-personal-information-is-shared-on-Ko-fi-as-a-creator).
2. **Check two things in PayPal's Account Settings.** Under **Payment preferences**, click **Update** beside **Block payments**: **Accept all payments and convert all to PHP** should be chosen, since tips come in US dollars. Under **Website payments**, click **Update** beside **Website preferences** and turn on **PayPal Account Optional**, so people can pay by card without a PayPal account.
3. **Sign up at [ko-fi.com](https://ko-fi.com)** with the same email address, and name the page Jobsave. Under **Settings > Payment**, connect PayPal, and choose US dollars (Ko-fi's help pages don't list pesos).
4. **Turn off Ko-fi's 5%:** in **Settings > Payment**, under **Advanced**, open **Details** on the Ko-fi Standard card and choose **Prefer 0% on tips**. PayPal's own fee stays: about 3.4% + ₱15 for a tip from the Philippines, and 4.4% and a fixed fee from abroad.

How the tip page was opened (to close it again, undo these steps):

1. **In `docs/tip.html`,** give the Ko-fi button the page's address and take its `data-todo` off. Take `hidden` off its box and off the small print under the boxes, and delete the line "Tips aren't open yet".
2. **In every page's footer,** take `data-todo="TIPS"` off **Leave a tip**. The stylesheet hides the link until then.
3. **Push `docs/` to `main`,** and ask a friend to leave a small tip, to see that it arrives and what their receipt says. If it's on hold, PayPal's Activity page says why.
4. **In `extension/links.js`,** make `tip` the page's address, `https://jiraldcalusay.github.io/job-tracker/tip.html`. People get the button with the next version in the store. `npm run package` refuses if the page isn't online yet.

The page has a second box, for a QR code that GCash, Maya and bank apps can scan, which stays hidden until there is one. [GCash for Business](https://gcash.com/business/msme/micro) gives solo entrepreneurs a code in their business's name (GCash says a verified GCash account is enough). Use that, not your personal code, which shows your own name. Save its picture as `docs/assets/tip-qr.png`, cropped to the code and its white edge, then take `hidden` off the box and `data-todo` off the picture.

Keep calling them tips: in the Philippines, asking the public for donations to charity needs a [permit from the DSWD](https://newsinfo.inquirer.net/2362865/dswd-urges-public-to-check-for-permit-before-donating).

## Writing with AI

Cover letters and the rest are written by a small server, two [Supabase Edge Functions](https://supabase.com/docs/guides/functions) in `supabase/functions/`, that check the user's credits and ask Claude (`claude-opus-5-5`). `ai` in `extension/cloud-config.js` shows or hides all of it. It's `true`; until the server is deployed you can add a resume (a Word or text file, or pasted), but a PDF can't be read and pressing Write says the server hasn't been set up. To give the extension to others without the server, build the store package with `npm run package -- --no-ai`: it turns writing off in the zip only. The posting's text is kept either way. It needs [Saving to an account](#saving-to-an-account-supabase) set up first.

1. **Run [`supabase/ai.sql`](supabase/ai.sql)** in the SQL Editor, after `schema.sql`: credits, uses and payments, and the functions that change them, which only the server can call. It's safe to run again.
2. **An Anthropic API key**, made in [the Claude Console](https://platform.claude.com/keys/api-keys). Its data retention settings say how long Anthropic keeps requests: the privacy policy promises at most 30 days, so leave them at that or less.
3. **Deploy the functions** with the [Supabase CLI](https://supabase.com/docs/guides/cli), from this folder (if it says the folder isn't set up, run `npx supabase init` first):

   ```sh
   npx supabase login
   npx supabase link <project-ref>
   npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
   npx supabase functions deploy jobsave-ai --no-verify-jwt
   npx supabase functions deploy jobsave-pay --no-verify-jwt
   ```

   `--no-verify-jwt` because `jobsave-ai` checks the sign-in itself, and `jobsave-pay` is called by PayMongo and Freemius, with their own signatures. Supabase gives the functions the project's address and keys.
4. **Optional secrets** (`npx supabase secrets set NAME=value`): `JOBSAVE_AI_MODEL` (default `claude-opus-5-5`), `JOBSAVE_AI_EFFORT` (default `medium`) and `JOBSAVE_AI_RESUME_EFFORT` (reading a PDF resume, default `low`); `JOBSAVE_SITE`, where the payment pages send buyers back (default the GitHub Pages address, whose `thanks.html` says thank you).
5. **Check that `ai` is `true`** in `extension/cloud-config.js` and reload Jobsave. Settings has **Resume**, and Settings > Account shows the credits.

**Selling credits.** The packs and prices are in `supabase/functions/_shared/catalog.mjs`; the free credits per account (3) and what each kind of text costs too. A pack shows in Settings only when its payment provider is set up:

- **PayMongo** (pesos): in its dashboard, **Developers > API keys** for the secret key, and **Developers > Webhooks** > add `https://<project-ref>.supabase.co/functions/v1/jobsave-pay?provider=paymongo` for the event `checkout_session.payment.paid`. Then `npx supabase secrets set PAYMONGO_SECRET_KEY=sk_... PAYMONGO_WEBHOOK_SECRET=whsk_...`. Try it with the test keys first; live keys need PayMongo to activate the account. `PAYMONGO_METHODS` chooses the payment methods (default `gcash,paymaya,qrph,card`).
- **Freemius** (US dollars, outside the Philippines; Freemius sells as merchant of record, so it handles taxes): make a product with two one-time (lifetime) plans, US$5 and US$12. Set `FREEMIUS_PRODUCT_ID`, `FREEMIUS_PLANS` (`{"us40":"<plan id>","us110":"<plan id>"}`) and `FREEMIUS_SECRET_KEY` (the product's secret key). Add a webhook to `https://<project-ref>.supabase.co/functions/v1/jobsave-pay?provider=freemius` for `payment.created`, and set the checkout's success address to `https://jiraldcalusay.github.io/job-tracker/thanks.html`. Freemius doesn't pass anything of Jobsave's through, so a payment is matched to the account with the same email address, which the checkout fills in and locks. Check the first webhook in Freemius's log: the fields the function reads are from its documentation, not yet seen in a real payment.

Each use is recorded with its tokens in `ai_uses`, to see what writing really costs, for example in the SQL Editor: `select kind, count(*), avg(input_tokens), avg(output_tokens) from ai_uses where ok group by kind;`. Requests ask Anthropic to retry on another Claude model when the first declines (server-side fallbacks, `fallbacks: "default"`); that answer is billed at the other model's price.

The server's tests (`test/ai-server.test.mjs`) run the real handlers against stand-ins for the database, PayMongo and Claude.

## Development

```sh
npm install
npm test                  # all tests
npm run build:extension   # after changing src/Job.js or src/Bookmarklet.js (also copies the fonts, and the landing page's fonts and icons); then reload the extension
npm run build:template    # after changing a column, a status or a label's color: the website's spreadsheet template
npm run package           # dist/jobsave-<version>.zip, the file to upload to the Chrome Web Store or Edge Add-ons
npm run package -- --no-ai   # the same, with writing turned off in the zip (extension/ keeps its setting)
```

`npm run package` refuses to build if `extension/cloud-config.js` holds a secret key, or has `ai: true` while the writing server isn't deployed (it asks the server first). It only says so when feedback by email isn't set up, since the form then offers an email. Raise `version` in `extension/manifest.json` before each upload (the stores refuse a version they already have). It also refuses when a page `extension/links.js` leads to isn't online (404); one left blank there isn't shown in Jobsave.

The `test/` folder is not part of this repository, so `npm test` works only in a copy that has it.

**The landing page** is `docs/`: plain HTML, CSS and a little JavaScript, no build step. Its pictures of Jobsave are HTML too, with made-up jobs: when the table, the board, Stats, the reminders, the card or the feedback form changes, change them as well. To put it online with GitHub Pages: the repository's **Settings > Pages**, **Deploy from a branch**, branch `main`, folder `/docs`. Before that, give its links their addresses: each one still to fill in is `href="#"` with `data-todo="…"` (the Edge Add-ons listing; the tip page has steps of its own, see [Tips](#tips)). The privacy policy is `docs/privacy.html`, which the landing page, Settings > About and the store listing link to: when what Jobsave reads, keeps or sends changes, change it and its date too. Its own address (GitHub Pages) is in four tags of its `<head>` (canonical link, `og:url`, `og:image`, `twitter:image`) and in `extension/links.js` (`home`, the Jobsave page’s **Website** button); if it moves, to a domain of its own for example, change them together. Its share picture, `docs/assets/og-image.png`, is drawn from `design/og-image/og-image.html` by `node design/og-image/render.mjs og-image`. The job sites’ logos under “Where Apply is detected” are one-colour symbols at the end of `index.html`’s sprite (`logo-…`), each its owner’s trademark; to change one, replace its symbol.

**The free template** is on its own page, `docs/job-application-tracker-template.html`, for people who search for a job tracker spreadsheet. `npm run build:template` writes the file itself (`docs/assets/job-application-tracker-template.xlsx`) from the extension's columns, statuses and colors. The page's pictures are HTML, with made-up jobs; its share picture is drawn by `node design/og-image/render.mjs og-template`. A new page goes in `docs/sitemap.xml` too.

**The Chrome Web Store listing** is in `store/`: `listing.md` holds what goes into each part of the store's dashboard (description, permission justifications, privacy answers, test instructions, and what to do before submitting), and `store/images/` the store icon, five screenshots and two promo tiles. `node design/store/render.mjs` draws the pictures again from the real extension, with made-up jobs, in headless Chrome and a throwaway profile, so your own jobs are never touched.

To fill the table with made-up jobs, open the Jobsave page with `?dev` at the end of its address (`chrome-extension://<ID>/app.html?dev`) and click **Add 50 dummy jobs**. They're saved in the same list as your own jobs. To remove them later, search for `Dummy job`, tick the box in the table's header, click **Select all** in the bar if there's more than a page, and click **Delete**; then delete them forever from the trash.

| File | Role |
| --- | --- |
| `extension/app.*` | The Jobsave page: table, editing, import, export, settings |
| `extension/base.css`, `theme.js`, `icons.js`, `fonts/` | Shared look: fonts, the light and dark colors (`theme.js` applies the chosen one), controls and line icons |
| `extension/background.js`, `toast.js` | Saving jobs (Apply, menu, popup, shortcut); the confirmation card and the code that draws it |
| `extension/cloud.js`, `cloud-config.js` | Google sign-in and keeping the job list in the Supabase project the config names |
| `extension/links.js` | Jobsave's website (the **Website** button), tip page and privacy policy (Settings > About) |
| `supabase/schema.sql` | The Supabase table, its row-level security, limits and account deletion; run in the project's SQL Editor |
| `extension/signin.*` | Where Google sends the tab back after signing in |
| `scripts/package-extension.mjs` | Builds the store upload (`npm run package`) |
| `scripts/build-template.mjs` | Builds the website's spreadsheet template (`npm run build:template`) |
| `scripts/zip.mjs` | Writes zip files, for those two |
| `extension/store.js` | The job list in extension storage, with each job's history, and the statuses, their colors and stages |
| `extension/board.js`, `stats.js` | The page's Board and Stats views |
| `extension/remind.js` | What is worth a reminder or a mark: interviews coming up, applications without a reply |
| `extension/backup.js` | Backups of the whole list, and restoring one |
| `extension/feedback.js`, `supabase/feedback.sql` | The Feedback form's sending, and the function in Supabase that checks, keeps and mails a message |
| `extension/dev.js` | Made-up jobs for the developer button (`app.html?dev`) |
| `extension/export.js` | CSV, Excel (.xlsx) and copy-for-Sheets export; CSV import |
| `extension/content.js` | Notices Apply clicks on job sites |
| `extension/popup.*` | The toolbar button |
| `src/Bookmarklet.js` | Reads job details from a page (copied to `extension/extractor.js`) |
| `src/Job.js` | Clean-up rules: links, salary, duplicates (copied to `extension/job.js`) |
| `src/Brand.js` | The logo (Keepsake: a J whose dot is a bookmark): its path and colors. The extension build draws the pages' J, the toolbar icons and the app icon from it, and the landing page's icons |
| `docs/` | The website: the landing page (`index.html`, `styles.css`, `script.js`), the free template's page (`job-application-tracker-template.html`), the privacy policy (`privacy.html`), the tip page (`tip.html`), and `sitemap.xml`, the list of pages for search engines; `docs/assets` holds its fonts and icons (copied by the build), the template and the share pictures |
| `store/`, `design/store/` | The Chrome Web Store listing's text (`listing.md`) and pictures (`images/`), and the pages and script that draw the pictures |
