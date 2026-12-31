# ASCend

**Website: <https://sushantpadha.github.io/ASCend/>**

A viewer for IITB's running courses: course details, past grading stats, prerequisites, instructor history, and a week timetable planner with clash checks.

> Requires you to pull data from ASC after logging in and running a script; produces a [json](https://x.com/realarmaansidhu/status/2068461561060929786) file. A (potentially stale) json is already provided (last sync time is shown).

## Features

- Search by code, name or instructor; filter by department, type, category and slots (pick several).
- Past grade distributions per offering, with the instructor who taught it.
- Prerequisites, registration rules and division definitions from ASC.
- Instructors tab: everything a prof has taught and how they graded.
- Week timetable: add courses by slot, order backups, lock picks, see clashes in red.
- Tutorials and labs listed as separate sections (12A, XE, L5) stay with the lecture slot and count in clashes.
- Colour-blind mode (the eye button in the header): grades as points (10, 9, 8, 7, <7) with the counts written out, in colours that hold up for every type of colour blindness.
- Blacklist courses you can't take for credit.
- Export or import the plan as Excel; Ask Claude copies the filtered list as a prompt.

## Tips

- Tap an empty slot in the week grid to list the courses that run in it.
- In a slot's card, the first course is your pick; the ones below are backups.
- The sync label turns amber after 3 days and red after 14; press Resync to refresh.

## Use

1. Open the site and press **Sync from ASC**.
2. Follow the steps shown: log in to ASC, open Running Courses, paste the script into the browser console, then import the file it downloads. This step needs a desktop browser.
3. Browse courses, add them to the timetable, and export to Excel.

Data stays in your browser. Each user syncs with their own ASC login.

## Develop

- `index.html`: markup
- `css/style.css`: styles
- `js/app.js`: the app
- `js/asc-sync.js`: the script users paste into the ASC console
- `data/prereqs.json`: fallback prerequisite rules, one course per line
- `data.json`: the synced course data shipped with the site

The page fetches some of these files, so opening `index.html` directly does not work. Serve the folder, then open <http://localhost:8000>:

```bash
python3 -m http.server 8000
```

Refresh the page to see an edit.

## Deploy

The site is static files with no build step. Set **Settings → Pages → Source** to **GitHub Actions**, then run **Deploy to GitHub Pages** from the Actions tab.
