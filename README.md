# Fred Whitton 2027: ballot group list

**Live:** https://fabiooliveira10.github.io/fred-whitton-2027/ (set up 29 November 2026; steps 1 to 4 below are done)

Riders add their details on their phones. The organiser sees them live, makes groups and exports.

🗓 **Ballot: 1 to 10 December 2026, closes 21:00.**

## 🔀 How groups work

1. Riders send their details.
2. The organiser picks the most riders per group (4, 3, 2 or solo).
3. Optional: tick the ride leaders, one per group. Each leader gets a group and is its captain.
4. A randomiser makes the groups. First-timers are split evenly.

Example: 9 riders with 3 first-timers makes 3 groups of 3, one first-timer in each.

Branding: Vobis Digital logo, colours and Manrope font (`assets/`, font licence in `assets/fonts/OFL.txt`).

## 🟦 Step 1: Firebase (about 10 minutes, free Spark plan)

Go to https://console.firebase.google.com

1. **Create a project.** Name it `fred-whitton-2027`. Google Analytics: off.
2. **Firestore:** Build > Firestore Database > Create database. Location `europe-west2` (London). Production mode.
3. **Rules:** Firestore > Rules. Delete what is there. Paste all of `firestore.rules`. Press **Publish**.
4. **Sign-in:** Build > Authentication > Get started > Email/Password > Enable.
5. **Your account:** Authentication > Users > Add user. Your email and a long password. This is your organiser passcode.
6. Copy that user's **User UID**.
7. **Make yourself organiser:** Firestore > Data > Start collection `organisers`. Document ID = your UID. Add one field: `name` = your name. Save.
8. **Web app:** Project settings (cog) > General > Your apps > Web `</>`. Register it. Copy `apiKey`, `authDomain`, `projectId`, `appId`.

## 🟩 Step 2: Add your config

Open `firebase-config.js`. Paste the four values. Set `organiserName` to your name.

These four values are safe to publish. **Never** add your password or a service account key.

## 🟨 Step 3: Push to GitHub

Create an empty repo at https://github.com/new called `fred-whitton-2027` (no README).
GitHub Pages on a free account needs the repo to be **Public**.

In Terminal, inside this folder:

```bash
git init -b main
git add .
git commit -m "Fred Whitton 2027 ballot app"
git remote add origin https://github.com/FabioOliveira10/fred-whitton-2027.git
git push -u origin main
```

## 🟪 Step 4: Go live

**GitHub Pages:** repo Settings > Pages > Deploy from a branch > `main` / `(root)` > Save.

Your link: `https://fabiooliveira10.github.io/fred-whitton-2027/`

Then in Firebase: Authentication > Settings > Authorised domains > Add `fabiooliveira10.github.io`.

(Vercel or Netlify instead: import the repo, framework "Other", no build command, output folder is the root. Add that domain in the same Firebase screen.)

## ✅ Step 5: Check before sharing

| Do this | You should see |
|---|---|
| Open the link on your phone | Green **Live sync on**, no Demo banner |
| Add a test rider on the phone | It appears on your laptop's Organiser tab in seconds |
| Add the same email again | "Not saved" message |
| Open Organiser in a private window | Sign-in box, no rider list |
| Firestore > Rules > Playground: `get` on `/riders/test@x.com`, signed out | **Denied** |
| Remove the test rider, shuffle, copy summary | All work |

## 🔒 Who can do what

| | Rider (link only) | Organiser (signed in) |
|---|---|---|
| Add themselves | Yes, once per email | Yes |
| See other riders | No | Yes |
| Edit | No | Remove and re-add |
| Delete, shuffle, export | No | Yes |

The database enforces this, not just the screen.

## Good to know

- No environment variables or build step are needed.
- Anyone with the link can add a rider, so share it only with your group. Remove unknown names.
- Someone could sign up using another person's email. Remove the entry and let the owner add it again.
- CSV and JSON files hold personal data. Delete them after the ballot.
- After the event use **Delete all data**, and delete the test user and project if you no longer need them.
- Minimum age 16 comes from the organiser FAQ. The app applies it on ride day.

## Tests

`node --test tests/logic.test.mjs`
