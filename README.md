# Family Rewards

A bright, offline-first jobs and rewards app for kids that installs on a home screen (PWA). Built for an iPad in landscape, and it also works on Android phones.

- **Kids** tap a job, or something kind and helpful, to claim it. A grown-up approves it with the PIN, or taps **Not yet**, which can be undone for a few seconds.
- **Done today**: approved jobs show a green tick until the end of the day. Each job can be set to once a day or any number of times.
- **Stars** build towards rewards, with a progress bar to the next reward or the one the child chose to save for (🎯), and a daily streak.
- **Words** per child: pictures and words, one short word for a child who is starting to read, or pictures only.
- **Parent mode** (PIN) to add kids, jobs, kind things and rewards, approve claims, add or take off stars, and see a weekly history.
- **Backup**: export to `family-rewards-backup-YYYY-MM-DD.json` and import it again, with a reminder after 7 days.
- **Help for grown-ups**: Settings → "How to use Family Rewards" opens a cheat sheet inside the app, so it works offline too.
- **A new animated scene each open**: the kids' screens show a sky, sea, space, jungle, rainbow or farm scene, never the same one twice in a row, with fish swimming, clouds drifting, balloons and bubbles floating up and stars twinkling. Devices set to reduce motion get the still scene. Grown-up mode keeps a calm background.
- **3D pictures**: built-in pictures use Microsoft's [Fluent Emoji](https://github.com/microsoft/fluentui-emoji) 3D artwork (MIT licence, see `pics/LICENSE.txt`), so they look the same on iPad and Android. Each scene also has a drawn landscape behind it.
- **Celebrations**: approved stars wait for the child, who sees them arrive with confetti and a count-up. There's a bigger party with the reward's picture when they can now afford one, and an optional chime (Settings → Celebration sound, off to start with).
- **Stars each week**: a bar chart of the last 8 weeks per child in History (stars earned and jobs approved); kids see their last 6 weeks under 📅.
- **Forgotten PIN**: set a recovery question in Settings; "Forgot PIN?" on the PIN pad lets a grown-up answer it and choose a new PIN. The answer is stored only as a PBKDF2 hash, and wrong answers share the PIN's lockout.

Nothing is sold and nothing costs money: rewards are things the family agrees on, and swapping stars for a reward always needs the PIN.

## Privacy

There are no accounts, servers or analytics. Kids' names and everything else are stored only in the browser's `localStorage` on the device. The PIN is stored as a salted PBKDF2-SHA256 hash (Web Crypto), never as plain text. Backup files contain the kids' names, history and the PIN hash, so keep them somewhere private.

## Install on an iPad

1. Open the GitHub Pages link in **Safari**.
2. Tap **Share**, then **Add to Home Screen**, then **Add**.
3. Open it from the home screen, choose a PIN, add the kids, then add chores and rewards (or use the starter ideas).

On Android, open the link in Chrome and choose **Install app** (or **Add to Home screen**) from the menu.

Data belongs to the browser it was created in. A home-screen app on iPad keeps its own storage, separate from Safari tabs, so set it up from the home-screen icon.

## Files

| File | What it does |
| --- | --- |
| `index.html` | App shell and iOS home-screen tags |
| `app.js` | All app logic: state, PIN, screens, backup |
| `styles.css` | Look and feel |
| `sw.js` | Service worker that caches the app for offline use. Bump `CACHE` when files change. |
| `manifest.webmanifest`, `icons/` | Install metadata and icons |
| `tests/logic.mjs` | Behaviour tests that need no browser (jsdom) |
| `tests/e2e.mjs` | Headless browser test of the main flows |

No build step: the files are served as they are.

## Run locally and test

```sh
npx http-server . -p 8080 -c-1
# app at http://localhost:8080/
```

The behaviour tests run without a browser. `OLD_APP` points at an older `app.js` and also checks that saved data moves between the two versions:

```sh
npm install --no-save jsdom
git show 128a1ab:app.js > /tmp/old-app.js
OLD_APP=/tmp/old-app.js node tests/logic.mjs
```

The end-to-end test expects the app at `/family-rewards/` (like GitHub Pages):

```sh
mkdir -p /tmp/site && ln -s "$PWD" /tmp/site/family-rewards
npx http-server /tmp/site -p 8080 -c-1 &
npm install --no-save playwright && npx playwright install chromium
node tests/e2e.mjs
```
