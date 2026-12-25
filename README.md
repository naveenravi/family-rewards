# Family Rewards

Jobs and kindness make a little paper world grow. An offline app for children and one grown-up, made for an iPad and happy on Android phones. It installs on a home screen and needs no account.

## For children

- **A world each.** Every child has a door on the first screen, and behind it a world of their own: a treetop hideout or a rainbow lagoon, with the animal they chose living in it.
- **Jobs are things in the world.** Tap one, then **I did it!**, and it folds into a letter for the grown-up.
- **Every yes leaves something behind.** A yes comes back as a parcel. Opening it lands the stars and grows something that stays: a sunflower, a crab, a tent. Twelve things fill a place, then a new one opens. Old places are still there to visit.
- **The reward is always in sight.** Each star lights a step of the path, and the animal walks closer. At the end, the child can ask for the reward.
- **No reading needed.** Words can be full, one short word, or none, set for each child. A grown-up can record each job and reward in their own voice.

## For the grown-up

Behind a PIN: **Today** shows what is waiting for a yes, and everything else is one tap further in. Jobs, rewards, children, giving or taking stars, history by week, recordings, settings and help. A yes, a not yet and a kind star can each be undone for a few seconds.

Swapping stars for a reward always needs the PIN. Nothing is sold and nothing costs money: rewards are things the family agrees on.

## Privacy

There are no accounts, servers or analytics. Names, stars and history stay in the browser's `localStorage`, and recordings in its IndexedDB, on the device. The PIN and the answer to the recovery question are stored only as salted PBKDF2-SHA256 hashes. A backup file holds the children's names, history, recordings and the PIN hash, so keep it somewhere private.

## Install

- **iPad:** open the link in **Safari**, tap **Share**, then **Add to Home Screen**. Open it from the new icon before setting it up, because a home-screen app keeps its own storage, apart from Safari.
- **Android:** open the link in Chrome and choose **Install app** from the menu.

## Coming from version 1

The same saved data and backup files work. Version 2 adds a few optional fields that version 1 ignores, so going back works too; recordings and worlds are simply not used there. Children choose their world the first time they open it, and past jobs have already grown.

## Files

| File | What it does |
| --- | --- |
| `index.html` | App shell and iOS home-screen tags |
| `art.js` | Every drawing, as layered paper shapes |
| `scenes.js` | The two worlds: land, colours, and where things go |
| `voices.js` | Recording and playing a grown-up's voice |
| `world.js` | What children see and do |
| `app.js` | Saved data, PIN, grown-up pages, backup |
| `styles.css` | Look and feel |
| `sw.js` | Keeps the app working offline. Bump `CACHE` when files change |
| `manifest.webmanifest`, `icons/`, `fonts/` | Install details, icons and lettering |
| `tests/app.mjs` | Uses the app in a browser the way a family does |

No build step: the files are served as they are.

## Run and test

```sh
npx http-server . -p 8080 -c-1     # app at http://localhost:8080/

npm install --no-save playwright && npx playwright install chromium
node tests/app.mjs                 # everything
node tests/app.mjs day voices      # only some parts
```

To check updating an installed app, and moving a family’s data from an older version and back again:

```sh
mkdir -p /tmp/old && git archive d64053b | tar -x -C /tmp/old
OLD=/tmp/old node tests/app.mjs older update
```

## Art and lettering

All pictures were drawn for this app. Lettering is [Grandstander](https://github.com/Etcetera-Type-Co/Grandstander) and [Atkinson Hyperlegible](https://www.brailleinstitute.org/freefont/), both under the SIL Open Font License (see `fonts/`).
