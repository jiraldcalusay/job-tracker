# Jobsave in the Chrome Web Store

What goes into each part of the Chrome Web Store dashboard for Jobsave, ready to paste. It's for 1.21.0, with writing turned off (its server isn't deployed yet); "Uploading a new version" says what to change in the dashboard. The text in the boxes is what store visitors and reviewers read; the notes around them are for you. Microsoft Edge Add-ons takes the same package, text and pictures (see the end).

Redraw the pictures with `node design/store/render.mjs` after the extension's look changes, and build the package with `npm run package -- --no-ai` (plain `npm run package` once the writing server is deployed).

## Uploading a new version

For 1.21.0. New in it: the board and Stats, reminders and follow-ups, Save for later, each job's history, Ctrl+Z, backups and the Feedback form. It also has everything in 1.20.1 to 1.20.3, which were never uploaded: jobs saved properly on every site Jobsave lists, its card in front of an application form that opens over the page, and asking for a rating once someone has saved about ten jobs.

1. **Check that feedback by email works** (README, "Feedback by email"; set up and tried on December 29, 2026). If it ever stops, the form offers to write an email instead.
2. **Put the new privacy policy online first** (dated December 29, 2026): push `docs/` to `main`. It says what this version adds: what a feedback message sends and how long it's kept, the link to Google Calendar, each job's history and how tips are paid; and from the versions before, that a career page's **Submit application** button counts as applying, and that the card checks where a form's buttons are.
3. **Build the package:** `npm run package -- --no-ai` writes `dist/jobsave-1.21.0.zip`. Each upload needs a higher `version` in `extension/manifest.json` than the one in the store.
4. **Upload it:** in the [dashboard](https://chrome.google.com/webstore/devconsole), open Jobsave > **Package** > **Upload New Package**, and choose the zip.
5. **On the Store listing tab,** paste the description again, replace screenshots 2 to 5 (the first one is the same), and change the Support URL.
6. **On the Privacy practices tab,** paste the single purpose and the justifications again (all but **scripting** and **unlimitedStorage** changed). The boxes ticked under Data usage stay the same; the table below says why, with two judgement calls about the Feedback form. **On the Test instructions tab,** paste the instructions again.
7. **Submit for review.** People keep the version they have until the new one is approved; then Chrome updates it by itself, and their lists stay. Nobody is asked for a permission again: this version needs no new ones, and Chrome counts the two new addresses, `au.seek.com` and `nz.seek.com` (where SEEK moved), with the SEEK addresses Jobsave already has.

## Before you submit (the first release, done)

1. **Check that the privacy policy opens:** https://jiraldcalusay.github.io/job-tracker/privacy.html, dated December 22, 2026 (the one that says postings are kept). Reviewers check it. GitHub Pages is on (branch `main`, folder `/docs`) and shows what's pushed to `main`.
2. **Turn off email sign-in** in Supabase (Authentication > Sign In / Providers > Email), so accounts are made only with Google, as the listing and the privacy policy say.
3. **Sign in with Google once yourself** in the unpacked Jobsave (Settings > Account), and check that your jobs arrive in Supabase's Table Editor (table `jobs`). It hasn't been tried against the real project yet.
4. **Fill in the publisher account** (dashboard > Account): a display name such as Jobsave, and a contact email, which is shown on the listing. Declare yourself a **non-trader** while Jobsave is free; switch to trader before selling anything.
5. **Build the package:** `npm run package -- --no-ai` writes `dist/jobsave-1.20.0.zip`, with writing off in the zip only (`extension/` keeps `ai: true`). Upload that file under Package. Plain `npm run package` refuses while the writing server isn't deployed.
6. **Move your own jobs across after the store version is installed.** It gets a new extension ID, so it starts with an empty list. First use Export > Download CSV in the unpacked Jobsave, as a backup. Then either sign in to your account in both (the store version pulls the list down), or use Import CSV in the store one. Once your jobs show there, turn the unpacked one off in `chrome://extensions` (off, not removed, until you're sure): with both on, every Apply is saved twice, once in each list.

## Store listing tab

### Title and summary

These come from `extension/manifest.json` (`name`, and `description`, which must stay within 132 characters; it's exactly 132, so any change to it must not make it longer).

```text
Jobsave - Automatic Job Tracker
```

```text
Saves each job you apply to the moment you click Apply, on JobStreet, Indeed, LinkedIn and company sites. Edit and export your list.
```

### Description

Name five sites at most, and link to the website for the rest. The first submission (2026-12-22) was rejected as keyword spam ("Yellow Argon") for listing all fifteen; Google's spam FAQ says not to list more than five supported sites, and to link to a longer list instead.

```text
Click Apply, and Jobsave saves the job.

Jobsave keeps a list of every job you apply to, so you don't have to copy anything into a spreadsheet. When you click Apply on a job site, Jobsave saves the company, job title, salary, work setup (on-site, remote or hybrid) and link to your list, and shows a small card so you know it worked. Changed your mind? Click Undo on the card.

Where it works
• Job sites such as JobStreet, Indeed and LinkedIn, and many companies' career pages. See the full list: https://jiraldcalusay.github.io/job-tracker/#sites
• Any other page: right-click and choose Jobsave > Add this job, click the toolbar button, or press Alt+Shift+J
• Not applying yet? Choose Save for later. When you click the job's Apply button, it's marked as applied

Your list
• Edit it like a spreadsheet: status, dates, contact person and notes
• Or see it as a board, and drag each job along, from Applied to Interview to Offer
• Search, filter by status, sort, and star your favorites
• Up to three sheets, for example one for jobs at home and one for jobs abroad
• Keeps each job's posting, so you can read it after it's taken down
• Each job's history: when you applied, followed up and heard back
• Undo with Ctrl+Z, and a trash to restore deleted jobs from
• Light and dark themes

Don't miss a step
• A reminder the day before an interview, and on the day
• A reminder when an application has waited two weeks for a reply. You choose how long, or switch it off
• Add an interview to Google Calendar from its job
• Stats: your applications each week, how many got a reply, and which sites the replies came from

Take it anywhere
• Download your list as an Excel or CSV file, or copy rows into Google Sheets
• Import a CSV file, such as the sheet you've been keeping by hand
• Back up everything in one file, and restore it on another computer
• Optional: sign in with Google to keep your list in your account and open it on another computer

Private by default
Your list is kept in your browser. Jobsave reads a job page only when you apply or ask it to add the job, and nothing leaves your computer unless you sign in or send it yourself. No ads, no analytics, no tracking.

Something not working, or an idea? Click Feedback in Jobsave, or write to jobsave.app@gmail.com.

Jobsave is free.

Privacy policy: https://jiraldcalusay.github.io/job-tracker/privacy.html

Jobsave is not affiliated with or endorsed by the job sites it works on.
```

### Category and language

- **Category:** Workflow & Planning, under Productivity. That's the closest fit as far as I know; the dashboard's list wasn't checked, so pick Tools if it isn't there.
- **Language:** English.

### Pictures

All in `store/images/`, drawn from the real extension with made-up jobs.

| Field | File | Size |
| --- | --- | --- |
| Store icon (required) | `store-icon-128.png`, a copy of `extension/icons/icon128.png` | 128 x 128 |
| Screenshot 1 (at least one required) | `screenshot-1.png`: "Click Apply, and Jobsave saves the job" | 1280 x 800 |
| Screenshot 2 | `screenshot-2.png`: "Every job you apply to, in one list" | 1280 x 800 |
| Screenshot 3 | `screenshot-3.png`: "Drag jobs along, from Applied to Offer" | 1280 x 800 |
| Screenshot 4 | `screenshot-4.png`: "See how your search is going" | 1280 x 800 |
| Screenshot 5 | `screenshot-5.png`: "Download Excel or CSV, or copy into Google Sheets" | 1280 x 800 |
| Small promo tile (optional) | `small-tile.png` | 440 x 280 |
| Marquee promo tile (optional, used if the store features Jobsave) | `marquee.png` | 1400 x 560 |

No promo video.

### Links

- **Official URL:** None. It needs a site verified in Google Search Console; worth doing once Jobsave has its own domain.
- **Homepage URL:** `https://jiraldcalusay.github.io/job-tracker/`
- **Support URL:** `https://jiraldcalusay.github.io/job-tracker/#faq`, which says beside the questions how to write to you. (It was the GitHub issues page, which is public and needs a GitHub account.)
- **Mature content:** No.

## Privacy practices tab

### Single purpose

```text
Jobsave keeps a list of the jobs a user applies to. When the user clicks Apply on a supported job site, or asks Jobsave to add the job on any other page, it saves that job's details (company, title, salary, work setup, link and the posting's text) to a list in the browser, where the user can edit, organize and export it, and be reminded of interviews and follow-ups.
```

### Permission justifications

**activeTab**

```text
When the user chooses Jobsave > Add this job or Save for later from the right-click menu, clicks either in the toolbar popup or presses Alt+Shift+J, Jobsave reads the job's details from the open tab. activeTab gives it that one tab, at that moment, on sites outside its list of job sites.
```

**scripting**

```text
Runs Jobsave's own job-reading function in the tab when the user saves a job (on a supported job site, or a tab given through activeTab), and draws the confirmation card ("Added to Jobsave", with Undo) on the page afterwards. Both are part of the extension package; no code is loaded from anywhere else.
```

**contextMenus**

```text
Adds Jobsave > Add this job, Save for later and Open Jobsave to the right-click menu, so the user can save a job from any page.
```

**notifications**

```text
Reminds the user of an interview, the day before and on the day, and of an application that has waited a while for a reply. Both can be switched off in Settings. Also, where the confirmation card can't be drawn (a PDF, a browser page, or a site Jobsave has no access to), a notification tells the user that the job was saved, or why it couldn't be. It can also offer the optional "Show the card on every site" access.
```

**alarms**

```text
Once an hour, an alarm checks the dates of the saved jobs, in the browser, to show the interview and follow-up reminders once a day. While the user is signed in to keep their list in their account, another alarm copies changes between the browser and the account every 5 minutes. When they aren't signed in, that one does nothing.
```

**storage**

```text
Keeps the user's job list (with each job's history), sheets and table layout in chrome.storage.local, and their settings (theme, card style, status for new jobs, reminders) in chrome.storage.sync.
```

**unlimitedStorage**

```text
A job search can mean hundreds of saved jobs, each with its posting's text (up to 12,000 characters) and notes, kept for months. chrome.storage.local is otherwise limited to 10 MB; reaching it would make saving new jobs fail.
```

**Host permissions** (the 21 job-site patterns, and the optional all-sites access)

```text
Jobsave's content script runs on the job sites listed in the manifest (JobStreet, JobsDB, SEEK, Indeed, LinkedIn, Glassdoor, Kalibrr, OnlineJobs.ph, Bossjob, and Greenhouse, Lever, Workday, SmartRecruiters, Workable and Ashby career pages) to notice when the user clicks an Apply button or, on the career pages, the button that sends the application ("Submit application"). Only then does it read that job's details from the page and save them to the user's list.

Access to all sites (*://*/*) is optional and requested at run time, only after the user agrees from a notification or in Settings. Many applications continue on a company's own site after Apply; with this access Jobsave draws its confirmation card there. It does not read those pages; to keep the card from covering a form's buttons, it only checks where they are. The user can turn it off in Settings.
```

### Remote code

**No, I am not using remote code.** Everything Jobsave runs is in the package. Its only server (Supabase) keeps the optional account and takes the Feedback form's messages; it sends and receives JSON, never code.

### Data usage

The store asks you to declare data Jobsave handles even when it stays on the computer. Tick these four:

| Data type | Tick? | Why |
| --- | --- | --- |
| Personally identifiable information | Yes | The sign-in email address, the email address someone types into the Feedback form to get a reply, and the contact names and emails the user saves with a job (some come from the posting). |
| Authentication information | Yes | The sign-in session (access and refresh tokens), kept in the browser and sent to the account server. |
| Website content | Yes | The job details read from job pages: company, title, salary, location, work setup, link, and the posting's text, kept with each job. |
| User activity | Yes | On job sites, Jobsave listens for clicks to notice an Apply button, or a career page's Submit application button. |
| Web history | No | Jobsave keeps the links of jobs the user saves, not a list of pages they visit. This is a judgement call: tick it if you'd rather declare too much. |
| Personal communications | No | Jobsave doesn't read anyone's emails or messages. What someone writes in the Feedback form goes to Jobsave's own inbox, like an email to support. Also a judgement call. |
| Location | No | A job's location is about the job, not the user. The store counts internet addresses as location: the Feedback form's server keeps a scrambled form of the sender's for about a day, only to limit how many messages one person sends. Also a judgement call. |
| Health, Financial and payment | No | None handled. A job's salary is about the job, not the user. |

Tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

### Privacy policy

```text
https://jiraldcalusay.github.io/job-tracker/privacy.html
```

It's `docs/privacy.html`, and it holds the Limited Use statement the store asks for, word for word. It already describes writing and buying credits, which this release doesn't have: a policy may say more than the item does, never less.

## Distribution tab

- **Payments:** Free; no in-app purchases. **Leave a tip** changes nothing here: it opens the website's tip page, which leads to Ko-fi. Nothing is sold, and no feature depends on it.
- **Visibility:** Public. (Unlisted, if you want to try the store version yourself first: only people with the link can install it.)
- **Regions:** All regions.

## Test instructions tab

The box takes 500 characters. Leave the username and password blank.

```text
No account or sign-in is needed.

1. Open any job on https://ph.jobstreet.com/ and click Apply. Jobsave saves the job and shows an "Added to Jobsave" card at the bottom right.
2. Click Open Jobsave on the card to see the job in the list. Click a cell to edit it.
3. On any other page: right-click > Jobsave > Add this job.
4. Table, Board and Stats (top left) show the same jobs.

Optional: Google sign-in (Settings > Account), and access to all sites.
```

## Review

The 21 job-site permissions and the optional access to all sites may send Jobsave to a longer, in-depth review. The justifications above answer what reviewers ask about them.

## Microsoft Edge Add-ons

Registering is free. Sign in to Partner Center (https://partner.microsoft.com/dashboard/microsoftedge/public/login) with a personal Microsoft account or a personal GitHub account; work and school accounts aren't accepted. Register as an **Individual**, with the publisher display name Jobsave. The publisher name, website and support contact are shown on the listing; the registration form's contact details are for Microsoft only.

Then **Create new extension** and upload the same zip. Most answers are the Chrome ones above:

- **Availability:** Public, all markets.
- **Properties:** Category **Productivity**. Website `https://jiraldcalusay.github.io/job-tracker/`. Support contact `jobsave.app@gmail.com`. Mature content unticked.
- **Privacy:** as in the Privacy practices tab above: the single purpose, one justification per permission, remote code No, the four data types, the three certifications and the privacy policy URL.
- **Store listings** (English, **Edit details**): the description above. Extension logo `extension/icons/logo-512.png` (Edge wants a square of at least 128 x 128, ideally 300 x 300 or more; `store-icon-128.png` would look soft). Small promotional tile `small-tile.png`, large promotional tile `marquee.png`, the five screenshots (Edge takes up to six). The short description is the manifest's. Search terms, one per box (at most 7 terms of up to 30 characters, 21 words in all; not shown to users):

```text
job tracker
job application tracker
application tracker
job search
job hunt
job applications
career tracker
```

- **Publish:** paste this into **Notes for certification** (or the shorter test instructions above, if it doesn't fit):

```text
No account or sign-in is needed to test Jobsave.

1. Open a job posting on a supported job site, for example any job on https://ph.jobstreet.com/.
2. Click the posting's Apply button. Jobsave saves the job and shows an "Added to Jobsave" card in the bottom right corner of the page, with Undo and Open Jobsave.
3. Click Open Jobsave (or the toolbar icon, then Open Jobsave) to see the job in the list. Click any cell to edit it.
4. On any other page, right-click and choose Jobsave > Add this job, or press Alt+Shift+J.
5. Table, Board and Stats, at the top left, show the same jobs in three ways. Settings > Reminders > Test shows a sample reminder.

Feedback, at the top right, is for writing to the developer.

Signing in with Google (Settings > Account) is optional: it copies the list to the user's account so it can be opened on another computer.

Access to all sites is optional and is requested only after the user agrees. It lets Jobsave show its card on a company's own site when an application moves on there.
```

Certification takes up to seven business days.

## When writing is turned on (writing and credits)

Everything above is for a version with writing off. Once the writing server is deployed, a later version (1.22.0) turns it on: cover letters and the rest, for credits. Change these then, and leave the rest as it is.

### Before you submit the version with writing

1. Deploy the writing server (README, "Writing with AI"), and raise `version` in `extension/manifest.json`. `extension/cloud-config.js` already has `ai: true`.
2. Before turning payments on, switch the publisher account to **trader** (dashboard > Account). A trader's name, address, phone and email are shown on the listing.
3. `npm run package` writes `dist/jobsave-<version>.zip` with writing on. It checks that the writing server answers first.

The privacy policy already describes writing and buying credits, and `docs/thanks.html` (where payment pages send buyers back) is up.

### Description

Replace the line "Jobsave is free." with this block:

```text
Write with your resume (optional)
• A cover letter for any job in your list, written from your resume and the job's posting
• Interview prep: the questions you're likely to be asked, and how to answer them from your experience
• Follow-up and thank-you emails, and answers to the questions on application forms

Jobsave is free. Writing uses credits: your first three are free, and more can be bought with GCash, Maya or a card.
```

And in "Private by default", after "unless you sign in or send it yourself.", add:

```text
When you ask Jobsave to write, your resume (without your contact details) and the job's posting are sent to Anthropic's Claude to write it; Jobsave's server keeps neither.
```

### Single purpose

```text
Jobsave keeps a list of the jobs a user applies to and helps with those applications. When the user clicks Apply on a supported job site, or asks Jobsave to add the job on any other page, it saves that job's details (company, title, salary, work setup, link and the posting's text) to a list in the browser, where the user can edit, organize and export it, and be reminded of interviews and follow-ups. If the user asks, it writes a cover letter, interview notes, an email or a form answer for a job in that list, from the user's resume.
```

### Data usage

| Data type | Tick? | Why |
| --- | --- | --- |
| Personally identifiable information | Yes | As before, and the resume the user adds (kept in the browser, sent to the writing server only when they ask for something to be written). |
| Authentication information | Yes | As before. |
| Website content | Yes | As before. |
| User activity | Yes | As before. |
| Financial and payment information | Yes, once payments are on | The server keeps a record of each payment (provider, reference, pack, amount): payment history. Card and e-wallet details go to PayMongo or Freemius, never to Jobsave. |
| Personal communications | No | Jobsave writes emails for the user to send, but doesn't read their emails or messages. A judgement call, like Web history. |

The three certifications stay ticked: sending text to Anthropic to write what the user asked for is part of the single purpose.

### Remote code

Still **No**: the writing server returns plain text, never code.

### Distribution

- **Payments:** say the item contains in-app purchases (credits, bought on PayMongo's or Freemius's page), once payments are on.

### Test instructions

Replace the text in the Test instructions tab with this (the box takes 500 characters):

```text
Main feature, no sign-in: open any job on https://ph.jobstreet.com/, click Apply, then Open Jobsave on the card.

Writing (needs a Google sign-in; 3 free credits):
1. Settings > Account > Sign in with Google.
2. Settings > Resume: type "Ana Reyes. Frontend Developer, Example Corp, 2022 to now. React, TypeScript, CSS."
3. In the list, right-click the job > Write a cover letter > Write a cover letter. It's kept with the job.
```
