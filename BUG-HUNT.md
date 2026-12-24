# Finance Flow bug hunt

Found by reading the real code before Cath runs into them (rule 4 of
`.claude/skills/finance-flow-bug-check/SKILL.md`). Nothing here is fixed until its row
says so, with proof.

**How sure:** certain (read in the code, no doubt) / likely (the code allows it; needs a
check to prove) / possible (depends on timing or phone behaviour).
**How bad:** could lose data / breaks a task / confusing / cosmetic.

## Areas

| Area | Status |
|---|---|
| 1. Data safety: saving, syncing, storage limit, Clear all, backup export | Done 2026-10-22 (part 1) |
| 1b. Data safety: leaving / dissolving a household, linking, recovery key, Firestore rules | Next (needs a Firebase test setup; see 'Ideas') |
| 2. Home | Done 2026-10-22 (H-08, H-09, H-11; Home opens with older and full data, amounts checked) |
| 3. Transactions | Done 2026-10-22 (H-16, H-17) |
| 4. To-Pay (Bills / Debts / Loans) | Checked 2026-10-22: payments, carry-over, undo, Feb 29 yearly bills, Still-to-pay total, overdue - no new bugs found |
| 5. Plan pages (Savings, Goals, Shared, Groceries, Travel, Events) | Done 2026-10-22: all open with older and full data, amounts checked (H-22) |
| 6. Settings | Done 2026-10-22 (H-20); saves after pop-ups checked |
| 7. Sign-in / unlock / linking screens | Done 2026-10-22: H-18 fixed; sign-in reviewed (wrong password vs missing account vs someone else's username handled). Low-priority note H-19 |
| 8. Notifications and the calendar | Reviewed 2026-10-22: reminders skip past times and logged paydays; calendar months change by swipe (checked on Cath's phone in L/M). Notifications themselves need a real phone |

## Good news first (checked 2026-10-22)

The progress log's "Known issues" still lists three data risks as "NONE fixed yet". The real
code says otherwise:
- **RISK 3 (two phones saving at once) is handled.** Every save reads the online copy and
  merges both phones' changes in one step (`household.ts` saveHouseholdDataChecked,
  `DataContext.tsx` pushHousehold, `merge3.ts`, 12 logic checks in `tests/merge3.test.mjs`).
  Changes made offline are merged, not thrown away.
- **RISK 1 (huge receipt photos) is partly handled.** Receipts are shrunk before saving
  (`avatars.ts` makeReceiptDataUri). They are still big for the space available: see H-02.

## Findings, area 1 (data safety), ranked

| id | What Cath would see | How sure | How bad | Where |
|---|---|---|---|---|
| H-01 | In a shared household, Settings > Clear all data & start fresh wipes the household for BOTH people. The warning only says "this profile". | certain | could lose data | `screens/SettingsScreen.tsx` ~1877-1890 (button, warning), `handleClearAllData` ~1188 |
| H-02 | After about three receipt photos (plus profile photos), "Online storage is full" appears and the partner stops seeing new changes. Real households still keep everything in one online copy of about 1 MB; the "parts" system that removes that limit is switched on for test accounts only. One receipt can use about a quarter of the space. | certain | breaks syncing | `householdPartsSync.ts` line 27 (`partsEnabledFor`: usernames starting with "test"), `avatars.ts` RECEIPT_MAX_BASE64_CHARS = 200,000, `DataContext.tsx` STORAGE_LIMIT_CHARS = 1,000,000 |
| H-03 | If the connection drops partway through opening the app, Home opens EMPTY and as if not linked. Anything added then overwrites the phone's own saved copy and the personal online backup with almost-empty data. (The shared household online is not touched, so reopening normally brings everything back.) | likely | could lose data (backup copies) | `DataContext.tsx` loadModel, the `catch` near line 618 (falls back to `defaultModel()`) |
| H-04 | On a slow connection, "Sync Failed" pops up although the save may still finish a moment later. Nothing is lost (it is re-sent and merged), but the message is alarming and wrong. | likely | confusing | `DataContext.tsx` persistModel ~1103-1124 (8-second limit on the online save) |
| H-05 | Settings > Export backup puts ALL money details in a plain, unlocked file on the phone and never deletes it; the line right under it says everything is encrypted. | certain | privacy | `screens/SettingsScreen.tsx` handleExportBackup ~1161, footer text ~1852 |
| H-06 | A change made while offline and then closing the app straight away might not be kept: the phone's own copy is written in the background without waiting. | possible | could lose a change | `DataContext.tsx` persistModel ~1063-1091 |

## Status after 2026-10-22 lunch batch (Cath's decisions: H-01 owner-only + option b, H-02 a, H-05 a)

| id | Status | Proof |
|---|---|---|
| H-01 | Fixed: owner only; warning names the others; members told why + offered Leave household | Proven: `__tests__/ClearAllData.test.tsx` (11 checks) and on the real Settings page as member and owner `__tests__/SettingsClearAll.test.tsx` (old behaviour fails both). AG1/AG2 are look-arounds |
| H-02 | Fixed: bigger storage on for every account; the household only moves into it when every phone reports 2.2+ | Proven (rules): `tests/partsGate.test.mjs` (red-green). Needs your phone: AG4 (two phones) |
| H-03 | Fixed (Cath's yes, 2026-10-22): opens this phone's copy, still linked, reconnects in the background | Proven: `__tests__/OpenOnBadConnection.test.tsx` (fix off: empty + not linked; on: phone copy, linked, nothing empty saved). Needs your phone: AH1 |
| H-04 | Cath, 2026-10-22: leave as is | - |
| H-05 | Fixed: backup locked with the account password, cache copies removed | Proven: `tests/backupFile.test.mjs` and on the real Settings page `__tests__/SettingsBackup.test.tsx` (this morning's page fails both). Needs your phone: AG3 (the share sheet itself) |
| H-06 | Cath, 2026-10-22: leave as is | - |
| H-07 | NEW + fixed: hooks after the loading return could crash Income and Settings (one was from today's backup change) | Proven: `npm run test:hooks` (3 errors -> 0), now a permanent check |
| H-08 | NEW + fixed: Home card's last-month line ran past the right edge (Oct -> Nov, Jan -> Feb) | Proven: `tests/homeChart.test.mjs` (red-green) |
| H-09 | NEW + fixed: Home / bell / To-Pay stayed on yesterday when the app was left open overnight | Proven: `__tests__/useToday.test.tsx` (red-green); seen in the hidden browser across midnight. Needs your phone: AG5 |
| H-10 | NEW + fixed: a quick second tap on Save/Add while a form closed could add it twice | Proven: shared Save bar (13 forms) `__tests__/SheetBar.test.tsx`; New transaction form `__tests__/TransactionDoubleTap.test.tsx` (without the guard it saved twice, with it once). Account form: a guard was added too, but the double save could not be reproduced there (a check with the guard off still passed, so it was dropped); not yet confirmed |
| H-11 | NEW + fixed: spending exactly what an account held could show "-₱0.00" and "Over budget" (rose) | Proven: `tests/centavos.test.mjs` (4 red -> green) |
| H-12 | NEW + fixed: 9 screens could show raw technical error text | Proven: `tests/friendlyError.test.mjs` (red-green) |
| H-14 | NEW + fixed: clearing the Running-low box and pausing saved 0 and showed 0 mid-typing | Proven on the real Settings page: `__tests__/SettingsRunningLow.test.tsx` (fix off: saved 0; fix on: nothing saved). AG7 is a look-around |
| H-13 | Cath, 2026-10-22: leave as is. Was PARKED: account balances aren't rounded to centavos; a card can show ₱0.00 in red. Rounding them changes what's saved when balances are baked in, so ask first | - |

## Recommendations for the parked ones (Cath decides)

- H-03 (opening with a bad connection shows an empty household): instead of an empty
  household, open from the copy saved on this phone and keep trying to connect in the
  background (the same way the app already opens when it starts offline). Nothing empty is
  ever saved over your copies.
- H-04 (false "Sync Failed"): when a save takes longer than 8 seconds, show "Still saving…
  it will finish when the connection allows" instead of the alarm, and only say "Sync
  Failed" if it really didn't arrive.
- H-06 (offline change + closing the app at once): wait for the phone copy to finish saving
  before the change counts as saved (a fraction of a second).
- H-13: round account balances to centavos everywhere they're worked out.

| H-15 | Fixed (Cath: grey when zero): red money totals (Bills still to pay, Debts, Loans, Groceries Bought, trip paid, event spent, Transactions Out) are grey at ₱0.00; Out drops its minus at zero | Proven: `__tests__/ZeroAmountsGrey.test.tsx` (Debts + Groceries red before, grey after), `tests/moneyColor.test.mjs`; seen in the hidden browser |
| H-16 | NEW + fixed: an expense waiting for a refund, edited to Money in, kept its expected refund (refund badge on income; Mark received could add the money twice) | Proven: `__tests__/RefundDirection.test.tsx` (red: refund kept; green: dropped). List and transaction page also only show a pending refund on money out |
| H-17 | NEW + fixed: deleting a refund entry left its expense saying "received" | Proven: `tests/refundDelete.test.mjs` (red-green). All three delete paths now use one shared delete |
| H-18 | NEW + fixed (security, Cath's rule): 5 wrong PINs only switched the lock screen to password until the app was reopened, so a PIN could be guessed by reopening again and again. Now the PIN is blocked for 5 minutes (saved on the phone); password and fingerprint still work; the password lifts the block | Proven: `__tests__/PinLockout.test.tsx`, `__tests__/PinLockScreen.test.tsx` (this morning's code fails). Needs your phone: AJ1 |
| H-19 | Fixed (Cath agreed): signing in on a new phone to a shared household, a dropped connection while reading the household now says "Check your connection" instead of asking for the recovery key. A wrong password still goes to recovery | Proven: `tests/signInRestore.test.mjs`, `__tests__/SignInNewPhoneOffline.test.tsx` (old sign-in fails). Needs a new phone or a reinstall to see on a phone |
| H-20 | NEW + fixed: turning on reminders / weekly recap saved the data from before the phone's permission pop-up, quietly undoing anything that arrived meanwhile (e.g. the partner's change) | Proven: `__tests__/SettingsNotifyStale.test.tsx` (partner's bill lost before, kept after) |
| H-21 | Fixed (Cath agreed): 25 "Delete...?" pop-ups (and two similar spots: event Done, subscription status) now start from the newest data when tapped, so a change arriving while the pop-up is open is kept | Proven: `__tests__/DeleteConfirmStale.test.tsx` (partner's transaction lost before, kept after) |
| - | Screen sweep: all 18 main screens open with older data AND with a full household (no crashes, no NaN/undefined on screen, data shown) | `__tests__/OldDataScreens.test.tsx` (36 checks; proven to fail when data is missing) |
| H-22 | NEW + fixed: a pot's target date had the year on the Savings list but not on its own page ("by Aug 18" for Aug 2027) | Proven: `__tests__/PotTargetYear.test.tsx` (red-green) |
| - | Detail pages sweep: bill, subscription, debt, loan, credit + debit card, pot, transaction pages, and pages for something deleted elsewhere, all open with full and older data | `__tests__/OldDataScreens.test.tsx` |

## Small questions (not bugs, Cath's taste) - ANSWERED 2026-10-22: grey when zero (H-15)

- Zero amounts shown in red: To-Pay > Debts "Total debt logged ₱0.00" and Groceries "Bought
  ₱0.00" are red even at zero. Keep red, or grey when it's zero?

## Question for Cath (2026-10-22, evening) - ANSWERED: yes, year only when not this year (done, dateText)

- About 30 places show dates without a year ("Nov 11", "Aug 18"). Fine for dates this
  year, misleading for next year (a trip, event or goal in 2027). Add the year only when the
  date isn't in this year ("Aug 18, 2027", but still "Nov 11")?

## Question for Cath (2026-10-22, not a bug) - ANSWERED: stay as is (renames don't carry over)

- Renaming a category (Settings > Categories) only renames it in the list; past
  transactions, bills, rules and watched categories keep the old name. Your web app did
  this on purpose ("everywhere they're already used stays as free text"). Keep it, or should
  a rename carry over to everything that used the old name?

## Ideas

- Sign-in, linking and two-phone syncing can't be tested in Claude's workspace yet: the
  Firebase emulator download is blocked there (storage.googleapis.com). Firestore rules
  can still be read and reviewed.

## Decisions needed from Cath before fixing (data rules: ask first) - ANSWERED 2026-10-22

- H-01: in a shared household, should Clear all clear only your own things, clear the
  whole household with a stronger warning that names your partner, or not be offered?
- H-02: turn the "parts" system on for real households (it was built and tested on test
  accounts in 2.1), or limit receipts / profile photos instead?
- H-05: keep Export backup (and lock the file with your password, then delete it after
  sharing), or remove it until there's a matching Restore?

## Security review 2026-10-26 (independent reviewer agent, checked by Claude) - WAITING FOR CATH

Nothing below has been changed: security changes need Cath's OK first, and database rules
are published by Cath in the Firebase Console. Claude re-read the code for SEC-1 and SEC-2
and confirmed them; the others are the reviewer's reading of the code.

- SEC-1 (serious, confirmed) Joining a household: any signed-in account can make its own
  invite code that points at someone else's household (the code's create rule allows extra
  fields), and the join rule never checks who made the code. Anyone who knows a household's
  ID (a removed member, or anyone who saw an invite) could add themselves. Removing a member
  also keeps the same household key, so a removed member who rejoins can read everything.
  Proposed: rules check that the code was made by the household's owner/a member and only
  allow the expected fields (Cath publishes); later, a new household key when someone is
  removed (encryption change, needs her OK).
- SEC-2 (medium, confirmed) Bill / payday reminders with amounts keep arriving after signing
  out, a "sign out other device" or unlinking (only cleared when they're rescheduled).
  Proposed: clear them on sign-out / revoke / unlink.
- SEC-3 (medium) A pending invite keeps the raw household key in ordinary phone storage
  until linking finishes. Proposed: keep it in the phone's secure vault.
- SEC-4 (medium) Peer recovery hands the household key over under a 6-digit code, readable
  by every member, no expiry in the rules. Proposed: longer code / requester-only reading /
  expiry.
- SEC-5 (low-medium) Lock-screen PIN: after each 5-minute block, 5 new tries, forever; moving
  the phone's clock ends the block. Proposed: growing wait, password after N rounds.
- SEC-6 (low) Saved data has no tamper check (AES-CBC without a MAC); 100k PBKDF2 rounds is
  below today's advice. Encryption change: Cath's decision.
- SEC-7 (low) A financeflow://join link starts the first join step without asking. Proposed:
  "Join X's household?" first. Also: the link code is written to the log; the recent-apps
  preview shows amounts.
- Checked and OK: secure random everywhere, recovery key strength, vault storage for stay
  signed in / quick unlock, no keys in logs, backup file encrypted, members-only reads,
  this week's new code (no old screen or callback survives lock or sign-out).

## Cath's list, 2026-10-29 (her priority order; not started)

Reported by Cath on 2026-10-29. Nothing here is checked in the code yet; each gets read,
red-green proof and a phone step as usual. Visual ones get a mockup first (marked).

| id | What Cath sees / wants | Kind |
|---|---|---|
| H-39 | Transactions sorted "Newest" don't show her newest one at the top; must be newest to the second | bug (fix directly) - **PROVEN 2026-10-29 (B-053)** |
| H-40 | Debts don't show what's already paid; should match Bills | bug / rule - **moved into the Debts mockup with H-41 (same layout change)** |
| H-41 | Debts need Bills' "still to pay this month" total, plus a separate total for debts with no due date; also every other place it applies | rule (ask if it changes the look) |
| H-42 | Idle lock: the timer must keep running in the background; back after a minute = amounts hidden | bug (security: check with Cath before changing lock code) - **PROVEN 2026-10-29 (B-054); background timing needs your phone** |
| H-43 | "Who added it" tag on everything people add, not just Transactions, Bills, Debts | rule (fix directly where the tag already exists) - **PROVEN 2026-10-29 (B-055)** |
| H-44 | Trips: everything editable (e.g. budget item added with a name only, amount later), and log an item with no account (e.g. plane tickets paid before) | bug / rule - **editing PROVEN 2026-10-29 (B-056); "log with no account" exists as "Just record it" when ticking, asked Cath if more is wanted** |
| H-45 | Paid items struck through everywhere it applies | visual: MOCKUP FIRST |
| H-46 | Every form choice a real dropdown; category guessed and preselected | visual: MOCKUP PER SCREEN FIRST - **DONE: built 2026-10-29 (B-065), phone-tested TEST-3 s16** |
| H-47 | Loans still show the wrong next payment due (came back after B-047). PROVEN 2026-10-29 (B-052): Custom loans now tracked; Cath's rule "a payment before the First payment date means the loan started then" | bug (came back) - fixed, phone check TEST-3 section 12 |

## Cath's additions, 2026-10-29 afternoon (after "device test is as described" for TEST-3 s12)

| id | What Cath wants | Kind |
|---|---|---|
| H-48 | Undo only for 15 minutes (bill/debt/loan payments, shared expense payments, transfers, Edit loan's remove x). After: add receipt, raise amount (never lower), fix date / account; short note | rule (her answers 2026-10-29) - **mockup round, built together with editing so Undo is never limited before Edit exists** |
| H-49 | Confirm before anything that deletes or does something like it, everywhere | rule - **PROVEN 2026-10-29 (B-057)** |
| H-50 | Edit loan's logged-payments list doesn't look like the rest of the app | visual: MOCKUP FIRST - **DONE: D1 (B-061) + D2 (B-066), phone-tested TEST-3 s16** |
| H-51 | On opening / coming back: show changes another household member made | new: MOCKUP FIRST (in-app card and banner, she picks) - **DONE: F2 + F3 (B-067), phone-tested TEST-3 s16** |

## Cath's picks and new asks, 2026-10-29 evening (TEST-3 s13 "as described")

- Picks: A2, E2, F2 then F3, C1-C3 and D1-D2 approved. H-44 "log with no account": "Just record it" is enough (closed).
- H-45: wants the WHOLE ROW struck through: new mockup first.
- H-52: Left to Spend only seemed to count bills. Rule (her answers): take off past due unpaid, bills, dated debts, unpaid loan payments, groceries list, trips before payday, events before payday, savings plans, other planned amounts; not no-date debts; one breakdown line each.
- Flaky checks (2026-10-29, not app bugs): `__tests__/TransactionDoubleTap.test.tsx` and `__tests__/InlineHeights.test.tsx` sometimes fail only in the full `check:all` run (the form / page isn't ready yet under load) and pass alone every time. To do: make them wait for the element instead of a fixed moment.

### Status 2026-10-29 night
- PROVEN: H-40/H-41 Debts A2 (B-059), H-52 Left to Spend (B-060), H-48 Undo 15 min + Edit payment (B-061), H-50 D1 look (B-061), B-058 double-tap saves.
- (Done since: see the rows above and PROGRESS7.md 2026-10-29 17:15.) Next batch then: H-46 dropdowns E2 on every form; H-51 household changes banner F2 then list F3; H-50 D2 (inside Edit loan: "Log a payment" opens the pay sheet, tap a payment to edit: needs a sheet over the form); H-45 strikethrough waits for Cath's B3/B4 pick.
- H-53 (found 2026-10-29 in the hidden browser, not checked yet): Home's "YOU PICKED" card says "Your first bill goes here" in a household that already has bills.

### Cath, 2026-10-29 evening (TEST-3 s14 "as described")
- H-45: neither B3 nor B4. New options on the canvas: B5-B10 (her idea first: amount beside the name, one clean line through both). Waiting for her pick.
- H-54 (new): tapping Left to Spend opens a detailed "why" page (e.g. why it's over). Mockups L1 (why + every item), L2 (bars from what you have to what's left), L3 (day by day: when it goes below zero). Waiting for her pick.
- Cath picked B14 (H-45) and L4 (H-54), 2026-10-29.

- 2026-10-29 (Batch 1+ sweep, store readiness): H-55 iPad layout is stretched full width
  (works, nothing cut off; centred column = mockup first, see SMOOTH-HUNT). H-56 the web
  pages (support, privacy, delete account) aren't live until published to Firebase
  Hosting (Cath runs the deploy). H-57 privacy and delete-account pages hold 3 choices for
  Cath to confirm: deletion "within 30 days", "not meant for children under 13", and what
  happens to items a member added to a shared household (written neutrally until she
  decides; same question as the in-app Delete account in batch 2). Data, rules, idle lock
  and hidden amounts untouched; no Firestore, sync or encryption code changed.

## Fresh bug hunt 2026-10-30 (Cath: "1 through 7"), data safety first, new batch-2 code first
- H-58 (data safety, FIXED, proven red-green, B-073): Delete account stopping part way
  could leave the account stuck. A second try failed on the household already left, and the
  username had already been freed while the sign-in still existed. Now a second try skips
  what's done, and the username is put back if the sign-in can't be deleted.
- H-59 (low, not fixed, Cath decides): ✕ on the email note hides it for a week on this
  phone for every account on it, not only the one signed in. Two accounts on one phone is
  rare; fix is small if she wants it.
- Checked, nothing wrong: unused-code cleanup (code goes first, only own unfinished
  non-invite codes, household only while 1 member); Forgot password (no hint whether an
  email has an account); email note never blocks anything and does nothing for guests.
- 17 old bugs with no check (BUG-LOG "none yet"): 7 now have new checks (B-004, B-015,
  B-016, B-025, B-030, B-031 in tests/oldBugs.test.mjs; red-green for B-016 and B-025),
  4 point to existing checks (B-012, B-022, B-033, and partly B-006/B-009/B-014/B-028),
  2 are removed features (B-010 swipe-to-delete, B-029 Reports Customize), and 4 can only
  be seen on a phone (B-007, B-013, B-017 two phones).
- Saving / syncing / encryption (2026-10-30): H-60 a save that couldn't read the online
  copy wrote over it ("save as before"). Harmless today, but after a re-lock it would have
  overwritten the re-locked data with old-key data. FIXED as K5 step 5 (a save names its key
  number; red-green proven in __tests__/KeyChain.test.tsx "step 5"). Envelope v2 reader,
  merge-before-save, waiting changes and the save line checked: nothing else wrong found.

## Full sweep 2026-10-30 night (before the 3.2.0 build): bug-check + smoothness skills
Scope: everything since 3.2.0's main (batch 2, K3/K5, peel, voice entry, R1, widgets).
- Data: S-W1 FIXED: the widgets' Due soon left out overdue bills that Home's Due soon shows
  first (and the "left to pay" total missed them). Now the same as Home (Widgets.test.tsx).
  Left to spend on the widgets uses the same calculation as Home (computeLeftToSpend).
- Consistency: Say it now shows only when ADDING (Bills / Debts / Loans / + showed it while
  editing too). Voice-added grocery / trip items get the added-by tag like typed ones
  (whoStamp). Delete account and other removals still confirm first.
- Smoothness: Say it sheet uses the shared curve and speeds (motion.ts VOICE_* added with
  mockup V), Reduce Motion stills the pulse and bars; test:motion passes. Peel confirmed on
  her phone. Look: Say it chip matches across forms (hidden browser, light).
- Security: widgets keep a small display summary on the phone (not the household data);
  with Hide amounts on it's ••••, and it's removed on sign out / switch account. Nothing in
  encryption, sync or Firestore rules changed in this sweep. No new Firestore writes.
- Open (not bugs, for Cath): widgets show amounts while the app is locked (that's what a
  widget is; the eye / Hide amounts switches them to ••••). Island (live chip) not built yet:
  needs Android 16 phone-side code, planned after this build proves the new native parts.

- 2026-10-31 (B-087 sweep): the save gate (`npm run check:all`) could not run on Windows at all
  (npx/npm need the shell there; fixed in tools/check-all.mjs), and two logic checks failed only on
  Windows (motion.test.mjs folder path, webPages.test.mjs line endings; fixed, same checks). The
  flaky screen checks above struck again once (InlineHeights, HomeData, EditLoanPayments timed out
  in the full run, pass alone and on the next full run). Still to do: make them wait properly.
- H-61 (was mislabelled H-57 earlier today; possible, not checked): Say it asks for on-phone recognition whenever the phone supports
  it; if the phone's offline English pack isn't downloaded, some phones may refuse instead of
  using online recognition. Only a real phone can show it: check with Cath's build.

## Bug + smoothness hunt 2026-10-31 (night): this batch's new code first, then its siblings
Areas: Day & night (theme, Home menu, Appearance), welcome O3a, set-up S1-S4, widgets, voice on
8 more forms. Read as a stranger + hidden-browser walk (welcome, set-up in dark, Home's menu).
- FIXED (B-088, smoothness rule 10-23 "Light / Dark in set-up" glides): set-up's look switch was
  its own static buttons; now the shared SegmentedControl. Check: SetupDay (red-green).
- FIXED (B-089): voice read the 2 in "MP2" as an amount. Check: voiceParse (red-green).
- Checked, nothing wrong: a look picked right at start isn't undone by the saved one loading (it
  saves first); the welcome's night preview never saves; leaving the welcome fades to the real
  look; set-up's "You're all set" blocks taps until Home; transfers by voice never put a credit
  card in "From"; event items by voice only drop blank rows; nothing new writes to Firestore.
- H-62 ANSWERED 2026-11-03 (keep the mood colour when hidden, like Home): with "Hide amounts" on, the widgets show ₱ •••• but still take
  the mood colour, so a red widget tells someone looking that you're over. Home's card does the
  same today. Keep it (same as Home), or make hidden widgets always green?
- Can't reach in the hidden browser: Settings (account only) — Appearance covered by
  PeelSwitches "Day & night sticker" instead.

## Sweep 2026-11-03 (P1 trip due dates, P2 From your plans, W1 Widgets page, voice/keyboard fixes)
- Data: trip items due now agree on To-Pay (Bills › From your plans + Still to pay this month),
  Home's Due soon and Left to Spend (shared tripDue.ts; a trip starting before payday still
  counts whole, no double count: tripDue.test.mjs).
- H-63 DONE 2026-11-03 (Calendar, bell, Due soon / Month widgets; checks tripDue, BellTrips, Widgets): trip items due are not yet on
  the Calendar, the bell's Due soon, or the Due soon / Month widgets.
- H-64 DONE 2026-11-03 (retaken green with tools/widget-previews.cjs; shows after a new build): the widgets' preview pictures in the phone's widget list are still the old
  crimson ones (assets/widget-preview); they should be redrawn green. Needs a new build.
- Smoothness: new date rows open with animateNextLayout like the to-do date; the Widgets page
  uses the shared SettingsGroup rows; nothing new animates on its own.
- Safety: nothing new writes to Firestore except the trip save (same path as before, with
  withTimeout); the widget library is still never loaded in Expo Go (Widgets check extended).

## Bug + smoothness sweep 2026-11-06 (Beta: Travel drop-downs, Calendar shows everything)
- Data: trip item changes now save with the trip's budget and pot in one place (commitChecklist).
  A pot is never removed when the budget reaches nothing: only the switch or Delete trip removes
  it, because it can hold money (checked). Calendar reminders never change a balance (checked:
  projected balances identical; computeMonthEvents never returns them).
- Consistency: Remove asks first (H-49 check caught the first version; the question now lives in
  TripItemDrop); to-dos and items open the same way; who-added stays on the rows.
- Found and fixed: B-094 (cost of 0), B-095 (Reduce Motion on month moves).
- Safety: encryption, sync and Firestore rules untouched. Trips still save through saveModel.
  New optional to-do fields (cost, note) travel inside the trip like every other field.
- Hidden browser: set-up, trip, both drop-downs, Add, Cancel, To-do, Calendar greyed days both
  ways, in dark and light. Not walked: a new trip through the sheet's Add (screen check covers it).
- Could not run tools/flicker-check.py (no Python on this computer); 111 recorded frames were
  looked at by hand instead (no flash, no blank frame). The web build has no row animation, so
  the row opening itself stays "Needs your phone".

## Navigation map 2026-11-06
- Map and timings: design/nav-flow/index.html. Found B-096 and B-097 (fixed).
- H-65 corrected: the stuck form was measured as a guest, the only way the hidden browser can run.
  A signed-in save already closed the form first (since 2.2). Guests now match (B-098), so no
  close-first change or reopen-on-failure was needed. Still open: after a save the screen redraw
  itself takes about 0.8 to 0.9 s on the slowed test on Home's +, while Transactions opens.
  Profile: nearly all drawing, little money maths.
- H-66: most of going back to Plan is getRect, react-native-web's own layout measuring, which
  phones don't run. The redraw part is about a quarter of that time. Needs Cath's phone.
- Open: H-67 opening a form from the Calendar builds a whole form host each time (1.2 s of redraw
  on the slowed test). H-68 tab switches and opening Savings or Events are about 0.7 to 1.3 s of
  redraw on the slowed test. Both left alone until her phone test says they matter.

## Bug + smoothness sweep 2026-11-06 (after Cath's "device test is as described", before push and build)
Reviewed every change since 7a7c5c6, then walked Home, Calendar (all views), every kind of Calendar
row, Transactions, To-Pay, every Plan page in light and dark: no crashes, no errors.
- Fixed: B-101 to B-105.
- Confirmed in the browser: a tab under a page counts as hidden, and only then (B-097).
- Open, low: H-69 setTripSaving builds from the screen's data, not the newest. A save in the same
  frame could be lost. Touches saving, so ask first. Possible, rare.
- Open, cosmetic: H-70 after New trip's Add, the Travel list can show for one frame before the trip
  opens, behind the closing sheet. Possible, needs phone.
- Open, cosmetic: H-71 changing the date in the Calendar's form leaves you on the first day; the
  item is on its new date, but nothing points to it.
- Untouched: encryption, sync, Firestore rules, deleting. Guest saves changed order only (B-098).
- Not run: tools/flicker-check.py (no Python here); frames looked at by hand.
- Closed: H-72 Plan pages looked slightly slower since 3.6.0. A closer test (15 repeat visits per version) found no slowdown, so nothing was changed. See SMOOTH-HUNT.md.

## Bug + smoothness sweep 2026-11-06, second batch (after Cath's device test of add-from-Plan and ribbons)
Reviewed every change in the batch: calendarAll, calendarBands, planForm, the Calendar, and the Event, Goal, Pot, Shared, Investment, Grocery and Trip forms.
- Fixed: B-106 (two quick taps opened a form twice).
- Checked, not a bug: Buy by is kept by every grocery save and on sync. Clearing it saves safely (the data is encrypted as text, so an empty field just drops out). Past days are allowed on pots, goals, events and trips. Hosted forms make no saves of their own: only the form's Add saves.
- Safety: encryption, sync, merging, parts and Firestore rules files unchanged since 3.6.0. DataContext changed only for B-098 (guest save order).
- Walks: Calendar views and event add, light and forced dark, 0 errors. Whole-app crawl light and dark, 0 errors. The same 14 steps time out as before (the script waits on hidden text), so those pages opened with no crash but the script did not confirm their content.
- Not run: tools/flicker-check.py (no Python here). Feel: her phone test passed before B-106, and B-106 has no visible motion change.
- Open: when a day under a ribbon gets something new, the ribbon pops with the day's marks. Harmless, ask Cath only if she notices.
- Open, low: H-73 Live weather with the phone's location service switched off (permission still allowed) stays On with a clear sky and no explanation. Possible.
- Open: H-74 Live weather shows rain on dry days (Cath, 2026-11-06, with the B-107 fix on). Open-Meteo sample 2026-11-07 09:15 Philippine time: Manila code 51 with 0.1 mm and 27% cloud, Cebu code 53 with 0.2 mm, Tacloban code 51 with 0.1 mm. weatherFromCode counts every drizzle code as rain, however little falls. Her own city's reading not seen. Her pick: real rain only. Fixed, B-108.
- Note: in the hidden browser, List's Today bar sits below the screen because the web page grows with its content (the app root has min-height 100%). Her phone screenshot shows the bar in place, so this is the browser only.

## Bug + smoothness sweep 2026-11-07 (Calendar date page, Compact and List swap, rows with lines, Live weather)
Read every change since 3.7.0. Every row uses one shared piece, so each still opens its page. Date page motion uses the shared page speeds and respects Reduce Motion.
- Fixed: B-109 (Today on the date page). Also stopped a needless slide-away running when the Calendar opens.
- Safety: encryption, sync, merging, parts, Firestore rules and DataContext unchanged since 3.7.0. Live weather changes stay on this phone; only the fields asked of Open-Meteo changed, with the same rounded location.
- Walks: all views, date page, scrolling into later months and adding from the date page, light and forced dark, 0 errors.
- Not run: tools/flicker-check.py (no Python here). Feel: Cath's phone test as described before B-109.
- Open: H-73 (Live weather with the location service off), H-69, H-70, H-71, H-67, H-68.

## Bug + speed hunt 2026-11-13 (Cath: "the app lags and you won't get directed to the appropriate screen immediately")
Hidden browser, 3.8.0 code, CPU slowed 4x, two rounds, longest single freeze after each tap. A phone is not this browser: these show where, not how long.
- H-76 (open, likely): going Back from any Plan page freezes 0.4 to 1.6 s (Savings 1.19 / 0.93, Events 0.92 / 0.93, Groceries 0.81 / 1.02, Travel 0.65 / 1.20, Yearly Goals 0.84 / 1.29, Investments 0.49 / 1.56, Shared 0.41 / 1.16). Opening one: 0.4 to 1.1 s. Closing the Calendar with Done: 1.44 / 1.11 s. Opening the Calendar from Home: 1.01 / 0.68 s. Transactions tab: 0.42 / 1.13 s. Cause not found yet (H-72's test ruled out useMainOnTop). Same area as H-68.
- 2026-11-14, H-76: a recording of what the app is busy with on Back from Savings and Travel (browser, 4x slower) shows mostly the browser's own animation and styling work plus screens redrawing after the data provider changes. That part does not exist on a phone, so the cause on her phone is still not found. Nothing changed. Next: timings from her phone, and which tap lands on the wrong screen (asked).
- 2026-11-14 sweep of the money batch: B-111 fixed. Known gaps told to Cath: deleting a Borrowed transaction leaves its loan or debt; a foreign wallet's balance shows in pesos when edited in Accounts; Bills, Debts, Loans, Savings, Shared and Investments kept forms have no check of their own (the shared piece does); "Move anyway" is not checked in the browser (no pop-ups there).
- Fine: Calendar date tap 0.18 / 0.13 s, back to month 0.24 / 0.14 s, + sheet 0.17 / 0.10 s, form Cancel 0.13 s, To-Pay sub-pages 0.09 to 0.19 s.
- H-75 (certain): Move money shows each account's saved balance, not what is in it now (TransferScreen.tsx:146 uses a.amount; the Wallet uses accountCurrentBalance). Fix goes with her Move money mockup.
- Checked, no bug found: no screen change waits on a timer except the guest set-up picks (400 ms, on purpose); saves do not hold up a screen change (they wait until after it).
- Not done yet: reading every screen file again for the other bug kinds (dates, offline, two phones). No errors in the two timing rounds.

## Deep sweep 2026-11-14 (Cath: "check if there are things that our app could improve on, and make sure everything is logical")
Fixed: B-112 (borrowed money in the In totals), B-113 (an account's See all). Open, all need her answer:
- H-77 (certain, breaks a task): a transaction dated BEFORE the balances were last typed in, added afterwards, never changes the account's balance, and nothing says so (payments ask "take it off my balance?", PayFromSheet S4; plain transactions do not). The account page now says "dated before your last balance update" on that row. Ask: should the form ask the same question?
- H-78 (certain, breaks a task): deleting or editing a Borrowed transaction leaves its loan or debt as it was (and the other way round). Touches deleting: ask.
- H-79 (certain, annoying): Accounts shows and edits a foreign wallet's balance in pesos; everywhere else it is in its own currency. Needs a mockup.
- H-80 (likely, annoying): the account's page shows amounts while Home's eye hides them (it never hid them). Ask whether the eye should cover this page.
- H-81 (cosmetic): the account page's empty note says "Nothing paid from this card yet" for cash and bank accounts too.
- H-82 (possible): before and after on a foreign wallet's older rows are shown at today's average rate, not the rate of that day.
- H-83 (idea): Place B and C of the mockup (before and after on a transaction's details and in the form) were not picked; the form for Move money already has it.
- H-76 lag: still open, cause on the phone not found.
- 2026-11-14, Cath's answers: H-77 yes ask (B-114), H-78 yes (B-115), H-79 mockup design/3.0-mockups/accounts-foreign.html sent (waiting), H-80 yes (B-116), H-81 yes (B-116), H-82 keep the wallet's rate as it is now, H-76 "when a form is being opened" (B-117).
- H-76 measurements (browser, 4x slower, test household with a year of spending). Home's +, tapped about 5 s after the app opens: form visible after about 1.5 s, with the hidden Transactions tab's DayBatch drawing at the same time. Tapped after the app settled: 0.43 s, the same as the second time (0.39 s). To-Pay's + (New bill): about 0.8 s busy, no single cause found in the app's own code (mostly the browser's styling work).
- H-84 (open, idea): the bill, debt and loan forms live inside their list screens, so opening one redraws that screen. Not measured on a phone. Next step if she still feels it there: a timing readout in test builds.
- H-78 limits told to Cath: deleting the LOAN or DEBT keeps the money-in transaction (the money did arrive); editing the loan's amount does not change the transaction. A loan or debt that already has payments is kept when its transaction is deleted (the pop-up says so).
- H-77 limits: asked for plain transactions and Borrowed. Salary (paydays) is not asked. Editing a transaction to a date before the update does not ask (only new ones).
- 2026-11-14: H-79 built (B-118), all three parts of design/3.0-mockups/accounts-foreign.html. The form keeps the Accounts page's own look (label above each box), not the row look drawn in the mockup. Told Cath.

## Bug hunt 2026-11-14, before the 3.9.0 Beta build (Cath: "do another bug hunt and smoothness hunt, then build")
Area: everything new since 3.8.0 (fx.ts, borrowed.ts, backDated.ts, accountTrail.ts, formDrafts.ts, useFormDraft, TransferScreen, the transaction form, Accounts, the account's page).
- Fixed: B-120 (kept forms after sign-out), B-121 (removed account accepted for money in), B-122 (second wallet in one currency).
- H-85 (possible, annoying): a kept form is read from the phone a moment after the form opens; typing in that moment could be overwritten by what was kept. Not seen in the browser.
- H-86 (certain, cosmetic): Settings › Accounts shows amounts with Home's eye closed (the account's page now hides them). Ask Cath.
- H-87 (possible): editing a Borrowed transaction and switching it to Money out leaves its loan or debt in To-Pay.
- H-88 (certain, by design, told to Cath): a change-back gain is money in on no account, a loss is a Fees transaction on no account.
- Safety: encryption, sync, merging, parts, Firestore rules and DataContext unchanged since 3.8.0. Kept forms live only on the phone (AsyncStorage, not encrypted: what was typed in one unfinished form), never in the household's data, and are removed on sign-out and account deletion. The rate service is sent only currency codes.
- Not run: tools/flicker-check.py (no Python here). Cath has NOT phone-tested this batch (TEST-3 s35); she asked for the build first.

## 2026-11-24: older open items closed (Cath: "close those previous open items")
- H-69 fixed (B-124), H-71 fixed (B-125), H-73 fixed (B-126), H-70 changed (B-127, needs her phone), H-86 fixed (eye on Accounts), H-87 fixed (B-123).
- H-67, H-68, H-84 (forms and pages slow to open on the slowed test browser): closed into H-76, the one lag item. The form-opening fixes (B-117, 3.9.0) were aimed at exactly these; the next step is her phone's answer on whether forms still lag, then a timing readout in a test build if they do.
- Bug hunt of this batch (minimum payment, check-in, calendar widgets, fade, lending): no new bugs found by reading. Known limits told to Cath: a partner's entry only quiets your check-in once it reaches your phone (the app syncs when open); the widgets need the installed build.
- Smoothness: the direction switch uses the shared fade; the check-in rows open with the shared row motion; nothing else new moves. npm run test:motion passes.

## 2026-11-28: Claude connector batch sweep
- H-95 (screen checks, certain, annoying for us not Cath): on a clean v3 (3.10.0) the screen
  checks already fail 2 to 5 of 398 tests, a different few each run: AccountFirst (always:
  `txn-kind-salary` not found), MoneyBatch, UndoWording, RefundDirection, OldDataScreens
  (`Animated.timing` undefined after a check has ended). Same on v3 without this batch's
  changes, so not caused by it. Likely today's date (end of November) and timers left running
  between checks. Not fixed yet; the next batch should fix them so `check:all` gates again.
- Sweep of this batch: data (the summary uses the same functions as Home, Accounts and
  Budgeting, checked in claudeLink.test.mjs), rules (Settings row asks before sharing and before
  turning off), smoothness (one Settings row built from the existing row and switch, no new
  motion), security (summary has totals only, a leak check; every Firestore call has
  withTimeout; Firestore rules: only the account itself reads its summary, no app can add to
  the queue; rules checks 25 of 25).

## 2026-12-03: linked household sync (Cath: "my version of the app does not seem to have the most updated data")
- H-96 (likely, breaks syncing, App.tsx 343-417 + DataContext.tsx 580-593, 1262, 1505): a remembered
  account in a linked household opens from the phone's own copy (offlineStart). The live link to the
  household (listener, refresh, sending waiting changes) only starts in goOnline(), after a quiet
  Firebase sign-in in reconcileOfflineUnlockWithServer. If that sign-in (or the revoked-device check)
  fails once while the phone counts as online, nothing tries again until the connection goes off and
  on: the whole session shows the old copy, never sees the partner's changes, and this phone's own
  changes stay on the phone (no offline banner, since the phone is online). Check on a phone: Log out
  (then Cancel) says "Some of your changes haven't reached the household yet". Fix needs Cath's yes
  (syncing): try the sign-in again on coming back to the app and every so often until it works.
- H-97 (certain in code, only matters above 100% "Space used", DataContext.tsx 1270-1276,
  householdPartsSync.ts saveWhenTooBig, pushHouseholdOnce line 815): once the household is too big
  for one copy (layout 2, parts), a save writes this phone's whole household into the parts with no
  merge with the other phone's newer changes. A phone that is behind overwrites the partner's latest
  entries in the parts it touches. Fix needs Cath's yes (syncing).

## 2026-12-03: H-95 fixed (screen checks failing on their own)
- H-95 cause: 3.10 made Money out / Money in / Borrowed fade the transaction form
  (FormSwapFade 'direction'). The switch takes effect at the bottom of the fade, 160 ms later,
  but MoneyBatch, AccountFirst and RefundDirection tapped it and then saved or looked at once,
  so they failed whenever the fade hadn't finished; the fade's leftover timer then broke other
  checks running alongside (UndoWording, OldDataScreens: "Animated.timing" undefined). Fix: those
  three run as a phone with Remove animations on (the switch happens at once), as CountingText
  and SmoothSwaps already do; the fade itself stays checked by SmoothSwaps. No check removed or
  loosened. Proof: MoneyBatch failed 3 of 3 runs before, passes 4 of 4 after; the whole screen
  suite passed 5 runs in a row (401 of 401) and npm run check:all passes again.
- H-98 (possible, cosmetic-to-annoying, TransactionsScreen + FormSwapFade.tsx): on a phone, tapping
  Money out / Money in / Borrowed and then Save within 160 ms saves the side it was on before.
  Very hard to do by hand; not changed.

## 2026-12-03: linked household sync (Cath: her phone missed her partner's entries)
- H-96 fixed (B-128, Cath's yes 2026-12-03): the quiet sign-in after opening is tried again until it works; coming back to the front reads the household again.
- H-97 (certain in code, open, ask Cath): once the household is over 100% Space used (layout 2, parts), a save writes this phone's whole household into the parts with no merge (householdPartsSync.ts saveWhenTooBig; pushHouseholdOnce skips the merge at layout 2; the live listener's parts branch replaces the screen without merging waiting changes). A phone that is behind can overwrite the partner's newer entries. Only matters above 100%.
- H-99 (possible, could lose the link, DataContext.tsx setupHouseholdListener error handler): any "permission denied" from the live listener unlinks this phone from the household (performDissolve 'revoked'), even a passing one (e.g. the listener starting before sign-in is ready). Any other listener error stops live updates silently for the session (now covered by the read on coming back to the front). Ask Cath before changing.
- The flaky MoneyBatch / RefundDirection / EditPayment screen checks seen while checking this are H-95 (fixed in pull request #2, checks run with animations off).

## 2026-12-08: households split apart (Cath: "I am no longer in Casimir's household")
- H-99 fixed (B-129, Cath's yes 2026-12-08): cache-only snapshots never unlink; a "permission denied" is checked with the server (fresh token) first; leaving now says so in a pop-up. Opening the app on a refused/unconfirmed read opens the phone's copy, still linked (H-03), instead of a personal profile for that session.
- Still possible by design: the owner removing someone, or the last other member leaving, unlinks (now with a pop-up).

## 2026-12-23: the app reports its own lag and bugs (Cath: "install something inside the app that could give you this report")
- H-76 (lag on her phone, cause not found): stops waiting for Cath to describe it. The app now notes slow taps (0.3 s and up), freezes (0.4 s and up), errors and closing by itself, with the screen and the button (`src/health/`). Shared inside the Claude summary while Connect to Claude is on; read with get_finance_summary (appHealth), or get_app_issues once the connector is deployed again. Next: read the reports after a few days of use, fix the worst first.
- Not seen by it: stutter in a slide or fade while the app's own code is free (that runs on the phone's drawing thread), and the reason behind a crash on phones older than Android 11.
- Click-through tests repaired: they needed a browser version that isn't here, counted a blocked web-only scanner script as an error, and one looked for "November". No check loosened.
- Sweep: data, sync, encryption and Firestore rules untouched (the report sits inside the summary the rules already allow); no new motion; privacy checks in tests/healthLog.test.mjs, __tests__/AppHealth.test.tsx and the browser test "Lag is noted by the app itself".
- H-76, 2026-12-23: Cath says To-Pay is what they use most and what lags. B-130 fixes two causes. Correction: the long freezes measured before on opening a page and going Back (0.5 to 1.6 s) came mostly from the test browser itself (it gives a covered page a size of 0, so every row redraws; a phone does not). `npm run speed` now copies the phone's way. The app's own reports will say what is still slow on her phone.

- H-100, 2026-12-23: done (look A, picked on Claude's recommendation at Cath's ask). "Looks right" on a row with no account opens the account list; "Approve all" leaves those rows. `__tests__/ReviewAccount.test.tsx` (6).
- H-76, 2026-12-23: the phones' reports show Home freezing on every opening (B-132). The Calendar lag is B-134. Compare `appHealth` before and after 3.13. Still seen on the phone: To-Pay sub-tab taps about 0.5 s and one 0.74 s freeze (unclear if before or after the B-130 update).

- H-101, 2026-12-24 (found in the subscriptions check, not changed): "monthly expenses" suggested in Savings, and the mood's fallback, leave out bills and debts on a custom schedule (weekly, every 2 weeks), so they can be too low. Likely, annoying. balanceProjection.ts computeMonthlyObligationsBaseline.
- H-102, 2026-12-24 (FIXED as B-152; found while building B-149): a weekly or every-2-weeks bill or debt with a saved round shows only that round in its month on the Calendar and in Left to Spend; the later ones that month are missing. Likely, annoying. balanceProjection.ts dueDaysInMonth
