# ASCend

A viewer for IITB's running courses: course details, past grading stats, prerequisites, instructor history, and a week timetable planner with clash checks.

> Requires you to pull data from ASC after logging in and running a script; produces a [json](https://x.com/realarmaansidhu/status/2068461561060929786) file. A (potentially stale) json is already provided (last sync time is shown).

## Use

1. Open the site and press **Sync from ASC**.
2. Follow the steps shown: log in to ASC, open Running Courses, paste the script into the browser console, then import the file it downloads. This step needs a desktop browser.
3. Browse courses, add them to the timetable, and export to Excel.

Data stays in your browser. Each user syncs with their own ASC login.

## Deploy

The whole site is `index.html`. Set **Settings → Pages → Source** to **GitHub Actions**, then run **Deploy to GitHub Pages** from the Actions tab.
