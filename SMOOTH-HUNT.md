# Smoothness findings

How things move in Finance Flow, checked by Claude (see
`.claude/skills/finance-flow-smoothness-check/SKILL.md`). Ids S-NN. Started 2026-10-23.

## Fixed

- S-01 Search drop-down, offline banner and swipe-row hint ignored Reduce Motion. Fixed
  2026-10-23 (BUG-LOG S-01).
- Sub-pages switched instantly (To-Pay, Savings, Groceries, Events, Travel). Now they
  follow your finger (Cath's pick B), 2026-10-23.
- Swiping past Loans jumped to Plan, past Bills to Transactions, while Savings stopped:
  now every page stops with a soft bounce (Cath's choice), 2026-10-23.
- Switcher highlights jumped: now they glide everywhere, 2026-10-23.
- Money totals jumped to new values: now they count quickly (Left to Spend, Bills, Debts,
  Loans, Savings), 2026-10-23.

- 2026-10-23 (smoothness 2): S-04 bottom tabs follow your finger; S-05 Search uses the
  house curve; S-06 I borrowed / I lent changes the form like Bill / Debt / Loan; S-07 every
  coloured zero amount is grey (Cath's answers, batch B).
- S-08 Whole screens (welcome, set-up, sign-in, unlock, Home) changed with a blank blink.
  Now one soft dip: old fades out, new fades in, meeting in the middle (one animation;
  with two in a row the screen sat empty for 130-150 ms). Locking stays instant.
- S-09 Set-up steps swapped instantly. Now they slide like opening a page (Cath).
- S-10 Bill / Debt / Loan in the + form, and I borrowed / I lent: the fields swapped at
  once and the pop-up's top edge jumped to the new height. Now the highlight glides, the
  fields fade out and in, and the pop-up glides to its new height (Cath).
- S-11 Finger swipe between main tabs: the next tab came in EMPTY (not built yet), and at
  let-go two or three pages overlapped for a frame. Now the next tab is always built
  (1.5 s at the latest) and positions are set before the screen draws.

## Screen by screen, 2026-10-23 (hidden browser, frame recorder + by eye)

Clean (no flicker, no blank moment, no overlap, fades smooth):
- Welcome slides, set-up steps 1-4 (slide), set-up to Home (dip).
- Home: hide amounts (numbers change in place), calendar rises (one dropped first frame,
  web only), Settings (page slide; guest gate), Accounts and back, the Left to Spend card
  swipe (its wobble was the recorder's out-of-order frames).
- Tabs: tapping each tab (slide), finger swipes Home > Transactions > To-Pay > Plan and back.
- Transactions: sort (word changes in place), Search drops down over the page (allowed).
- To-Pay: Bills / Debts / Loans (finger, tap, bounce), Bill / Debt / Loan and I borrowed /
  I lent in the + form (fade + height glide).
- Plan: Savings, Yearly Goals, Shared Expenses, Groceries, Travel, Events open and go back
  (side by side, checked at full size); Savings Pots / Emergency / FI, Groceries List /
  Calculator / Meal ideas, Events Upcoming / Done (tap and finger, bounce at the end).
- Dark mode: instant, as Cath chose.

Could not be checked here (stays "Needs your phone"):
- Pop-ups opening and closing: this browser never shows a pop-up while it records frames
  or takes pictures, and never opens a second pop-up after closing one (the old version
  does exactly the same, so it isn't new). Forms, the bell and Add were checked opening
  without recording.
- Lock / unlock, PIN, fingerprint, sign-in (guest mode only here).
- A transaction's or a bill's own page (their forms are pop-ups; the page slide is the same
  one every other page uses).
- Small: opening Search, the tab bar's labels fade a moment after the rest of the page.

- S-12 "Add an account" (and Edit sheets that wait for a page) never opened when the app
  never counted as settled. Now 1 s at the latest (2026-10-23).
- S-13 / S-14 (Cath's recording + red error, 2026-10-26): opening any page showed a still
  copy of the app on Home behind the slide. The whole-screen dip's curve was inside
  interpolate(), which the phone refuses, so the old screen was never removed. Now the
  curve is written as points and the old screen is removed by the clock too.
  CORRECTION (same day): that fixed the red error but was NOT the overlap. The motion
  reviewer agent disagreed, and was right (proven with the real navigation library): "go to
  Main" from a page on top stacked a SECOND copy of the tabs (after a calendar add, search
  result, card page, Review, reminder tap). The old copy, on Home, showed through every
  sliding page. Now every place goes BACK to the one Main (goToMain).
- S-15 (Cath's screenshot, 2026-10-26): switchers drew a shadowed box around every label
  on Android. Back to the approved look (one white pill), same glide.

- S-16 (sweep 2026-10-26) Main-tab finger swipe lagged behind the finger when the app was
  busy (every move went through JavaScript). Now it moves on the animation thread.
- S-17 (sweep, jank reviewer) Every save redrew the whole app, hidden tabs and open pages
  included. Now only what changed redraws (proven: __tests__/NoRedrawOnSave).
- S-18 (sweep) All tabs were pre-built at once just after opening (short freeze). Now one
  at a time, nearest first.
- S-19 (sweep) Saving (encrypting) ran in the middle of the slide after + Add. Now it waits
  until the slide is done (still saves at once when the app is put away or you log out).
- S-20 (sweep) The Transactions list built the whole history at once. Now the newest two
  months first, older days a moment later.
- S-21 (sweep) Calendar opened with the default layout, then redrew with yours. Now yours
  from the start. Home's rain stops while Home isn't showing.
- Code review of the sweep (2026-10-27, independent agent): 1 real bug fixed (going back to
  the tabs wiped a reminder's bill and rebuilt all tabs), 2 swipe guards and 1 list detail
  added. Its other checks found the sweep sound.
- Still open (bigger changes, Claude's suggestion, not urgent): pop-up forms are fully built
  before they start rising (a short pause on big forms); dragging a pop-up down to close
  still goes through JavaScript; the pop-up jumps up after the keyboard opens.

## Waiting for Cath's decision

- Nothing waiting (S-04 to S-07 answered 2026-10-23, see Fixed).

## Noticed, not about motion (for the bug hunt list)

- As a guest, adding your first item shows the "Keep your first entry safe" sheet while the
  list behind it still looks empty; the item appears after "Not now". (seen on the emulator
  2026-10-22; likely; cosmetic)
- Hidden browser only: tapping "No trips yet" on an empty Travel page doesn't open the form
  (same before these changes; works on Cath's phone).

## Needs your phone

- The feel of the finger-following swipe, the glide and the count (speed, smoothness).
- Android: the switcher labels sit above the gliding highlight (Android draws raised
  things on top; handled, but only a phone shows it).
- Bill / Debt / Loan switch inside New bill: whether the highlight glides when the form
  hands over to the other kind.

## 3.1 (2026-10-27, night)
- Done: pop-up sheets glide up for the keyboard (and back down) instead of jumping
  (BottomSheet keyboard listeners use the shared row glide). Needs your phone; a reviewer
  noted it now finishes a moment after the keyboard is fully up.
- Not done, by choice (asked Cath in the 3.1 report): pop-up drag-down still runs through
  JavaScript, and big forms are built before they rise. Both need BottomSheet rebuilt on
  the animation library (the most-used piece of the app), a bigger and riskier change.

## 2026-10-29 (Batch 1+: peel-off switches K2e, Help & FAQ H1)
- Sweep: the peel uses the shared curve and speeds (PAGE_OPEN_MS when it comes off,
  PAGE_BACK_MS when it settles back, new PEEL_TAP_MS 1000 for a tapped steady peel, Cath's
  K2e), runs on the animation thread, and respects Reduce Motion (test:motion passes).
  Recorded the Dark mode flip frame by frame: no flash at the swap; the screen copy fades
  away only after the new look is drawn (nothing changes on screen when it goes).
  Help & FAQ answers open with the shared row glide (animateNextLayout).
- S-look (iPad, found in the iPad-size walk): every screen works and nothing is cut off,
  but pages stretch across the whole iPad width (long rows, amounts far right, full-width
  buttons). A centred column (like iPad Settings) would look better: MOCKUP FIRST.

## 2026-10-30, Cath's video (Dark mode peel)
- S-peel-1 (fixed, B-075): sticker froze half peeled while the screen copy was being drawn;
  screen peel jumped in late. Copy now prepared when Appearance opens.
- S-peel-2 (fixed, B-075): after the switch the page sat ~30 px high then jumped back (copy
  placed by window position, off by Android's status bar). Now placed relative to the host.
- S-peel-3 (fixed, B-075): "Daght" / pink corner on stickers in the copy. Face underneath and
  lifted corner only drawn while peeling.
- Look (fixed): the Forgot password email box had no border / mail icon; now matches sign-in.
- Seen in the hidden browser (both directions): copy lines up, nothing shows before the peel,
  clean sticker after. The feel on the phone: Needs your phone.

## 2026-10-31 (night): new welcome, set-up, Day & night
- S-22 FIXED: set-up S3's look switch didn't glide (decision 10-23); now SegmentedControl.
- Checked: every new motion uses motion.ts (SUN_ARC_MS, WELCOME_MOMENT_MS/HOLD_MS, FINALE_MS,
  AUTO_THEME_MS, PAGE_OPEN_MS, VOICE_*), runs on the native thread, and stops with Reduce
  Motion (the welcome doesn't play by itself). The sunset fade and the welcome's night preview
  use one shared soft fade (veil to 85%, never a blank screen). Tapping a look stays instant.
- Needs your phone: the feel of the sun arc, the sky fading between times, the sunset fade.

## Sweep 2026-11-06 (Beta)
- Drop-downs open with animateNextLayout (the house row motion); no new speed or curve.
- The Calendar's greyed days move months with the same list scroll as Today; instant with Reduce
  Motion (B-095). Trip name uses the shared BottomSheet and SheetBar.
- test:motion passes (21). Needs your phone: the feel of the row opening and of the month slide.

## Sweep 2026-11-06 (before push and build)
- No hand-typed speeds or curves in the new code; test:motion passes (21). DayMarks uses ROW_MS and
  SHEET_CLOSE_MS with the house curve on the native driver, and is off with Reduce Motion.
- Look: Calendar day lists and trip drop-downs compared in light and dark; they use the shared rows,
  buttons and fields. S-note: the date field's label sits 4 px right of the others in every form that
  uses it. It is shared, so left alone.
- Needs your phone: the day's pop, the row glow and the month slide.

## Fair timing, 2026-11-06 (same test, same small household, 3.6.0 vs current, 3 runs each in turn)
Longest freeze, middle run. Calendar Add 1.29 s to 0.21 s. Home + Add 0.85 s to 0.19 s. To-Pay tab 0.33 s to 0.16 s.
Maybe slower: Transactions tab 0.14 s to 0.22 s (every run slower), Plan to Events 0.12 s to 0.27 s, Events back 0.23 s to 0.43 s (runs overlap).
Possible cause, not proven: Main now redraws when a page opens or closes over it (B-097, QuietWhenHidden). The earlier "react" numbers used another test and a bigger household, so they can't be compared with the first map.

## Closer check of the "maybe slower" steps, 2026-11-06
Same test, 3.6.0, current, and current without useMainOnTop: 3 runs each in turn, 6 rounds per run (15 repeat visits per step per version, plus 3 first visits). Current matched or beat 3.6.0 on every step except the Plan tab (0.20 s to 0.22 s, within the spread). Transactions 0.26 s to 0.22 s, open Events 0.29 s to 0.28 s, Events back 0.44 s to 0.40 s, open Savings 0.28 s to 0.26 s, Savings back 0.44 s to 0.37 s. Taking useMainOnTop out did not help. The earlier "maybe slower" came from too few runs. Nothing changed in the app.

## Correction, 2026-11-06
The "light and dark" walks earlier today were light only: the test browser's dark setting doesn't reach the app. Dark needs the app's own colorModePreference set to dark. Rerun properly on the current code: whole-app walk and the new Calendar forms, no crashes or errors. Calendar and the Plan sheet compared by eye in dark. 14 walk steps time out the same way in light, dark and the earlier run (the script waits on text that is on screen but hidden), so those pages opened with no crash, but the script did not confirm their content.

## Smoothness hunt 2026-11-14, before the 3.9.0 Beta build
Screens: the transaction form (Borrowed, the balance note, kept-form note), Move money (Withdraw cash, Change back), Accounts (currency, rate), the account's page.
- S (fixed, snap): the "Picked up where you left off" note arrived a moment after the form and pushed it down. Now it comes in with the shared row motion (animateNextLayout), on every form.
- S (fixed, snap): Move money / Withdraw cash swapped its boxes all at once. Shared row motion now.
- S (fixed, snap): the exchange rate box on Accounts and the balance note under the date on the transaction form popped in. Shared row motion now.
- Checked, fine: every new sheet is the shared BottomSheet; no new speeds or curves (npm run test:motion passes); all of the above do nothing with Reduce Motion on (animateNextLayout checks it).
- Left as it is: Money out / Money in / Borrowed changes the fields without a fade, as that switch always has (the 10-23 fade decision names the + form's Bill / Debt / Loan switch). Ask Cath if she wants it here too.
- Look: the Accounts form keeps that page's own look (label above each box). The account's page rows use the page's existing row style with one small line added.
- Needs her phone: how all of these feel; pop-ups opening and closing.

### 2026-12-23: To-Pay lag (B-130)
- Fixed: switching Bills / Debts / Loans and moving between Home and To-Pay no longer redraws the lists. Pages with sub-pages (To-Pay, Savings, Groceries, Events...) are built once when they open. No motion, speed or curve changed.
- Needs her phone: how it feels.

### 2026-12-23: Calendar, To review (3.13)
- Fixed: today's number in the year view sits on its row at every text size (B-133); months no longer redraw on each sync (B-134). No motion, speed or curve changed.
- To review's account list is the shared BottomSheet and AccountPicker.
- Needs her phone: how opening the app and the Calendar feel.

### 2026-12-24: opening the app, Calendar taps (B-135, B-136)
- Transactions is still ready for a swipe (a screenful and a half); older days follow once it shows. No motion changed.
- Needs her phone: opening the app, first swipe to Transactions, quick scroll down.
