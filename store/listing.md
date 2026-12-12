# Jobsave in the Chrome Web Store

What goes into each part of the Chrome Web Store dashboard for Jobsave 1.19.0, ready to paste. The text in the boxes is what store visitors and reviewers read; the notes around them are for you. Microsoft Edge Add-ons takes the same package, text and pictures (see the end).

Redraw the pictures with `node design/store/render.mjs` after the extension's look changes, and build the package with `npm run package`.

## Before you submit

1. **Turn on GitHub Pages** (the repository's Settings > Pages: branch `main`, folder `/docs`), so the privacy policy below opens. Reviewers check it.
2. **Fill in the publisher account** (dashboard > Account): a display name such as Jobsave, and a contact email, which is shown on the listing. Declare yourself a **non-trader** while Jobsave is free; switch to trader before selling Pro.
3. **Build the package:** `npm run package` writes `dist/jobsave-1.19.0.zip`. Upload that file under Package.
4. **Move your own jobs across after the store version is installed.** It gets a new extension ID, so it starts with an empty list. Either sign in to your account in both (the store version pulls the list down), or use Export > Download CSV in the unpacked Jobsave and Import CSV in the store one. Then turn the unpacked one off in `chrome://extensions`: with both on, every Apply is saved twice, once in each list.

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

```text
Click Apply, and Jobsave saves the job.

Jobsave keeps a list of every job you apply to, so you don't have to copy anything into a spreadsheet. When you click Apply on a job site, Jobsave saves the company, job title, salary, work setup (on-site, remote or hybrid) and link to your list, and shows a small card so you know it worked. Changed your mind? Click Undo on the card.

Where it works
• JobStreet, JobsDB, SEEK, Indeed, LinkedIn, Glassdoor, Kalibrr, OnlineJobs.ph and Bossjob
• Company career pages run by Greenhouse, Lever, Workday, SmartRecruiters, Workable and Ashby
• Any other page: right-click and choose Jobsave > Add this job, click the toolbar button, or press Alt+Shift+J

Your list
• Edit it like a spreadsheet: status, dates, contact person and notes
• Nine colored statuses, from To apply to Offer
• Search, filter by status, sort, and star your favorites
• Move, resize and hide columns
• Up to three sheets, for example one for jobs at home and one for jobs abroad
• Deleted jobs go to a trash, so you can restore them
• Light and dark themes

Take it anywhere
• Download your list as an Excel or CSV file
• Copy rows and paste them into Google Sheets
• Import a CSV file, such as the sheet you've been keeping by hand
• Optional: sign in with Google to keep your list in your account and open it on another computer

Private by default
Your list is kept in your browser. Jobsave reads a job page only when you click Apply or ask it to add the job, and nothing leaves your computer unless you sign in. No ads, no analytics, no tracking.

Jobsave is free.

Privacy policy: https://jiraldcalusay.github.io/job-tracker/privacy.html

Jobsave is not affiliated with or endorsed by JobStreet, Indeed, LinkedIn or the other sites it works on.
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
| Screenshot 3 | `screenshot-3.png`: "Change a status in one click" | 1280 x 800 |
| Screenshot 4 | `screenshot-4.png`: "Download Excel or CSV, or copy into Google Sheets" | 1280 x 800 |
| Screenshot 5 | `screenshot-5.png`: "Light or dark, and up to three sheets" | 1280 x 800 |
| Small promo tile (optional) | `small-tile.png` | 440 x 280 |
| Marquee promo tile (optional, used if the store features Jobsave) | `marquee.png` | 1400 x 560 |

No promo video.

### Links

- **Official URL:** None. It needs a site verified in Google Search Console; worth doing once Jobsave has its own domain.
- **Homepage URL:** `https://jiraldcalusay.github.io/job-tracker/`
- **Support URL:** `https://github.com/jiraldcalusay/job-tracker/issues`. Change it to the contact email's page or a form once you have one: GitHub issues are public.
- **Mature content:** No.

## Privacy practices tab

### Single purpose

```text
Jobsave keeps a list of the jobs a user applies to. When the user clicks Apply on a supported job site, or asks Jobsave to add the job on any other page, it saves that job's details (company, title, salary, work setup and link) to a list in the browser, where the user can edit, organize and export it.
```

### Permission justifications

**activeTab**

```text
When the user chooses Jobsave > Add this job from the right-click menu, clicks Add this job in the toolbar popup or presses Alt+Shift+J, Jobsave reads the job's details from the open tab. activeTab gives it that one tab, at that moment, on sites outside its list of job sites.
```

**scripting**

```text
Runs Jobsave's own job-reading function in the tab when the user saves a job (on a supported job site, or a tab given through activeTab), and draws the confirmation card ("Added to Jobsave", with Undo) on the page afterwards. Both are part of the extension package; no code is loaded from anywhere else.
```

**contextMenus**

```text
Adds Jobsave > Add this job and Open Jobsave to the right-click menu, so the user can save a job from any page.
```

**notifications**

```text
Where the confirmation card can't be drawn (a PDF, a browser page, or a site Jobsave has no access to), a notification tells the user that the job was saved, or why it couldn't be. It can also offer the optional "Show the card on every site" access.
```

**alarms**

```text
While the user is signed in to keep their list in their account, an alarm every 5 minutes copies changes between the browser and the account. When they aren't signed in, it does nothing.
```

**storage**

```text
Keeps the user's job list, sheets and table layout in chrome.storage.local, and their settings (theme, card style, status for new jobs) in chrome.storage.sync.
```

**unlimitedStorage**

```text
A job search can mean hundreds of saved jobs, each with notes, kept for months. chrome.storage.local is otherwise limited to 10 MB; reaching it would make saving new jobs fail.
```

**Host permissions** (the 19 job-site patterns, and the optional all-sites access)

```text
Jobsave's content script runs on the job sites listed in the manifest (JobStreet, JobsDB, SEEK, Indeed, LinkedIn, Glassdoor, Kalibrr, OnlineJobs.ph, Bossjob, and Greenhouse, Lever, Workday, SmartRecruiters, Workable and Ashby career pages) to notice when the user clicks an Apply button. Only then does it read that job's details from the page and save them to the user's list.

Access to all sites (*://*/*) is optional and requested at run time, only after the user agrees from a notification or in Settings. Many applications continue on a company's own site after Apply; with this access Jobsave draws its confirmation card there. It does not read those pages. The user can turn it off in Settings.
```

### Remote code

**No, I am not using remote code.** Everything Jobsave runs is in the package. Its only server is the optional account (Supabase), which sends and receives job data as JSON, never code.

### Data usage

The store asks you to declare data Jobsave handles even when it stays on the computer. Tick these four:

| Data type | Tick? | Why |
| --- | --- | --- |
| Personally identifiable information | Yes | The sign-in email address, and the contact names and emails the user saves with a job (some come from the posting). |
| Authentication information | Yes | The sign-in session (access and refresh tokens), kept in the browser and sent to the account server. |
| Website content | Yes | The job details read from job pages: company, title, salary, location, work setup, link. |
| User activity | Yes | On job sites, Jobsave listens for clicks to notice an Apply button. |
| Web history | No | Jobsave keeps the links of jobs the user saves, not a list of pages they visit. This is a judgement call: tick it if you'd rather declare too much. |
| Health, Financial and payment, Personal communications, Location | No | None handled. A job's salary and location are about the job, not the user. |

Tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

### Privacy policy

```text
https://jiraldcalusay.github.io/job-tracker/privacy.html
```

It's `docs/privacy.html`, and it holds the Limited Use statement the store asks for, word for word.

## Distribution tab

- **Payments:** Free; no in-app purchases.
- **Visibility:** Public. (Unlisted, if you want to try the store version yourself first: only people with the link can install it.)
- **Regions:** All regions.

## Test instructions tab

```text
No account or sign-in is needed to test Jobsave.

1. Open a job posting on a supported job site, for example any job on https://ph.jobstreet.com/.
2. Click the posting's Apply button. Jobsave saves the job and shows an "Added to Jobsave" card in the bottom right corner of the page, with Undo and Open Jobsave.
3. Click Open Jobsave (or the toolbar icon, then Open Jobsave) to see the job in the list. Click any cell to edit it.
4. On any other page, right-click and choose Jobsave > Add this job, or press Alt+Shift+J.

Signing in with Google (Settings > Account) is optional: it copies the list to the user's account so it can be opened on another computer.

Access to all sites is optional and is requested only after the user agrees. It lets Jobsave show its card on a company's own site when an application moves on there.
```

## Review

The 19 job-site permissions and the optional access to all sites may send Jobsave to a longer, in-depth review. The justifications above answer what reviewers ask about them.

## Microsoft Edge Add-ons

Registering in Partner Center is free. Upload the same zip, and reuse the description, privacy policy and pictures above. Partner Center asks for its own logo and image sizes, so check them there; `extension/icons/logo-512.png` is the logo at 512 x 512 if it needs a larger one.
