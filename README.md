# ASCend

**Website: <https://sushantpadha.github.io/ASCend/>**

A viewer for IITB's running courses: course details, past grading stats, prerequisites, instructor history, and a week timetable planner with clash checks.

[Open ASCend](https://sushantpadha.github.io/ASCend/) to browse the shared course data and plan your week. Check the sync date before relying on it for registration. ASCend refreshes ASC 37 times so you don't have to.

## Features

- Search by code, name or instructor; filter by department, type, category and slots (pick several).
- Past grade distributions per offering, with the instructor who taught it.
- Prerequisites, registration rules and division definitions from ASC.
- Instructors tab: everything a prof has taught and how they graded.
- Week timetable: add courses by slot, order backups, lock picks, see clashes in red.
- Tutorials and labs listed as separate sections (12A, XE, L5) stay with the lecture slot and count in clashes.
- Colour-blind mode (the eye button in the header): grades as points (10, 9, 8, 7, <7) with the counts written out, with a colour-blind-safe palette.
- Blacklist courses you can't take for credit.
- Export or import the plan as Excel; Ask Claude copies the filtered list as a prompt.

## Tips

- Tap an empty slot in the week grid to list the courses that run in it.
- In a slot's card, the first course is your pick; the ones below are backups.
- The sync label turns amber after 3 days and red after 14; press Resync to refresh.

## Refresh the course data

1. For a fresh copy, open ASCend on a desktop browser and press **Sync from ASC**.
2. Follow the steps shown: log in to ASC, open Running Courses, paste the script into the browser console, then import the file it downloads.
3. Browse courses, add them to the timetable, and export to Excel.

Your imported copy and timetable stay in your browser. Each user syncs with their own ASC login.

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
