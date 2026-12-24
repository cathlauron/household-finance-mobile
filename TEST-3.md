# Version 3 test list

Test on the `v3` branch (PowerShell):

    cd C:\Projects\household-finance-mobile
    git checkout v3
    git pull
    cd mobile-app
    npx expo start -c

Everything in TEST-2.1.md is in version 3 too. These are the version 3 extras.

## 0. The new start (no account until the first money entry)
1. Sign-in screen › "Create a new account": three Welcome screens (swipe or Next), Skip top-right.
2. Four questions: name, what you want help with, the look (Light / Dark / Like my phone, falling leaves, mood colours), whether others use your phone. "See my Home".
3. Home opens with no account. Settings or Profile shows "Save Finance Flow first".
4. Add a ₱50 transaction: "Keep your first entry safe" sheet. Continue with email › finish sign-up (use a username starting with "test"): the ₱50 entry is in the new account.
5. "Not now" instead keeps it on screen only.

## 1. Hide amounts (H1b, H2b)
1. Home: an eye sits next to "Left to spend". Tap it: the amount shows ₱ *****, and so do "of ₱…", the other two card pages, the slim bar when you scroll, and every card in the Accounts stack.
2. Close the app fully and reopen: amounts are still hidden. Tap the eye again: they come back.

## 2. Welcome back (H3b)
The card shows after 3 or more days away. To test now: on a test account, Settings › About & Help › "Test: pretend I was away 6 days", then close the app fully and open it again.
1. It sits between Left to Spend and Accounts: "Welcome back", good news first (a payday, a bill paid, money saved while you were away), then "N days to catch up. No rush, nothing is lost."
2. Quick catch-up: lists paydays that were due while away (Came in logs it into the payday's usual account) and bills that came due (tap one to pay it).
3. Everything: opens Transactions.
4. I'll estimate the rest: enter a rough amount and the account, Add: one "Spending while away (dates)" line appears in Transactions, category Other.
5. ✕ closes it for this visit.

## 3. Running low (H4b)
1. When Left to Spend is Running low (orange) or Overspent (red), a card under it says "Running low until payday (date)" and "N ways to free up ₱X".
2. Ways come from savings pots (emergency pot last), money you lent, and refunds you're waiting for. Use opens the pot's Move out sheet; the others open the loan or the transaction. Nothing moves by itself.
3. ✕ hides it until tomorrow.
4. Settings › Budgeting › "Heads-up when money gets tight": off hides the card; on brings it back.

## 4. Credit cards (K1c, K4, K5)
1. Open a credit card's page (from Home or Accounts; from Accounts the back button says Accounts). The card says "Available to use".
2. The first time, "One quick question about (card)": pick "What I can still use" or "What I owe", type the limit, Save.
   - What I can still use: the number stays the same.
   - What I owe: the card now shows the limit minus that number as "Available to use".
   - Ask me later hides it until you open the page again.
3. After that, "Credit card" shows Limit, You owe, Next statement and Pay. Details sets the limit, the statement due day and the minimum; the due date and minimum then show under Next statement.
4. Pay opens Pay card with the card under To. Paying more than you owe isn't allowed.
5. New transaction, money out, Paid with a credit card: "Split into payments" with No / 3 / 6 / 12 appears (not for cash or debit). Pick 6 on ₱7,500: "₱1,250.00 a month for 6 months on (card). Your spending counts the whole amount today." Add it: the card page shows "Installments: (name) · 6 of 6 left · ₱1,250.00 a month".

## 5. From the 2.2 build notes (2026-10-27). NOT YET TESTED.
1. Calendar, Oct 30 (or any day): every bill and debt due that day shows, the same ones the
   Bills and Debts pages say are due then (also the one that was missing). Home's Due soon
   shows it too. Left to Spend may go down by that debt's amount: it was missing there too.
2. A bill or debt due on the 31st shows on Nov 30 / Feb 28 in the calendar.
3. Loans: the loan you pay every 16th says "next Oct 16" (with Overdue, as Oct 16 hasn't
   been logged yet). Log the Oct 16 payment: it then says "next Nov 16" and the Overdue
   tag goes. The loan's own page says the same.
4. Any form: hold the big amount at the top (₱0.00): Paste appears; paste "₱1,500.50": it
   shows ₱1,500.50. Also works in the smaller amount boxes.
5. A bill and a debt with a Note: their page shows a Note section with it. A payment made
   with a note shows it in that payment's History line.

## 6. Trip page, form rows, Plan swipe (2026-10-27). NOT YET TESTED.
1. Open BKK (empty checklist): under the Savings switch you see CHECKLIST, "What will it
   cost?" and the "Add an item" row. Add an item there: it appears; the page grows.
2. Edit trip: "Dates (optional)" sits on one line on the left; a long date range is cut
   with "…" on the right if it doesn't fit. Check a few other forms with long values.
3. Savings, Yearly Goals, Shared Expenses, Groceries, Travel, Events: swiping sideways never
   takes you back to Plan. The back arrow (and your phone's back) still do.

## 7. Regular payments, transfers, support (2026-10-27). NOT YET TESTED.
1. To-Pay > + > New bill: under Bill / Debt / Loan there's "Bill | Regular payment". Pick
   Regular payment: the title says "New regular payment". Add "For Mama", ₱5,000, every
   1st. Bills now has a "Regular payments" section with it; the card on top says
   "Bills ₱… · regular payments ₱…". Left to Spend counts it; the calendar shows it as
   "Regular payment".
2. Open it: the button says Send. Send it: it shows under "Paid and sent this month" as Sent.
3. Move money between two accounts with a note: Transactions shows "Moved: Cash → BDO"
   in grey with the note; In / Out at the top don't change. Tap it: its page shows from,
   to, date, fee and note.
4. Settings > About & Help > Contact support: your email app opens to
   support.financeflow00@gmail.com with "Finance Flow (version) (Android)" as the subject.
   Copy email address: "Copied".

## 8. One payment sheet (canvas R4, 2026-10-27). NOT YET TESTED.
1. A loan > Pay: change the amount (e.g. ₱4,800) and add a ₱25 fee > Pay: History shows
   ₱4,800 "· fee ₱25.00"; Transactions shows the payment and "Fee: (loan)" under Fees;
   the account went down by ₱4,825.
2. Same on a bill and a debt (debts still have "Late fee added by your lender", which is
   added to what you owe next, as before).
3. Just record it: on a loan (or bill / debt), switch to "Just record it", pick a past date,
   Save: no account asked for; History shows "· recorded only"; no account balance changes;
   nothing new in Transactions; the next payment moves on.
4. A trip item: tick it: the same sheet (amount can be changed: the item's cost becomes what
   you paid). "Just record it" keeps it as Paid in the trip's budget, no spending.
5. Make a new money move, open it in Transactions: "Undo this move" puts both balances back
   (and removes its fee entry). Type in a new balance for one of its accounts, then open
   another new move between them: it explains it can't be undone. Older moves say the same.

## 9. Receipts (canvas R1-R3, 2026-10-27). NOT YET TESTED.
1. Plan > Shared expenses > Add: under the form, "Receipt photo (optional)" with "Add photo".
   Pick a photo: a small picture with "Change photo" and "Remove". Tap the picture: it opens
   full size; tap to close. Add: the expense shows a small paperclip in the list. Open it
   again: the photo is still there. Remove + Save: the paperclip is gone.
2. A bill > Pay: "Receipt photo (optional)" at the bottom of the sheet. Add one, Pay:
   History shows a paperclip and "· tap to see the receipt"; tapping the row opens it.
   Undo the payment: the receipt goes with it; the next bill starts with no receipt.
3. Same on a debt and a loan (loan: in "Payments"), and with "Just record it".
4. A trip item with a cost: tick it, add a receipt, Mark paid: a small picture shows next
   to the amount; tap it to see it full size. Untick the item: the picture is gone.
5. If your partner's phone is on the new build too: their phone shows the same receipts
   after a pull-down refresh.

## 10. Loans, Undo wording, alignment, investments (2026-10-27, evening). NOT YET TESTED.
1. Miduri: shows "Overdue ₱7,000.00 was due Oct 16", "next Oct 16" and Log payment ₱7,000.
2. Miduri > Log payment: type ₱3,500: an orange note says it's less than the ₱7,000 due for
   Oct 16 and Oct 16 stays open. Pay it: Oct 16 still shows overdue ₱3,500, the button says
   ₱3,500, the card says "₱3,500.00 toward Oct 16". Pay the ₱3,500: Oct 16 is done.
3. Olive (or any loan): log a payment with a past date: the button says "Undo the Sep 16
   payment" (not "today's"). If an older one is still past due, Log payment stays too.
   A bill paid today for an earlier date says "Paid Oct 1 ..." and "Undo the Oct 1 payment".
4. Look at the pay sheet (bill, debt, loan): one white group (Fees, Paid on, Paid from), the
   receipt row below with "Add photo" on the same line as its label; same width as the
   other sheets. Edit bill / debt / loan and the other forms: every value and arrow ends on
   the same right edge; "Interest (% a year)" on one line; ₱ right next to the amount
   (type ₱24,550 in Edit loan > You pay: all digits show).
5. Shared expense with a receipt: the paperclip is right after its name. Trip page: type an
   item: the Add pill sits on the same line, inside the card.
6. Plan > Investments > Add: Pag-IBIG MP2, put in so far ₱60,000, worth now ₱64,180: the
   page shows Worth ₱64,180, put in ₱60,000, up ₱4,180. Tap it > Add money ₱1,000 From
   Maribank > Save: Maribank goes down ₱1,000; Transactions shows "Invested: Maribank →
   Pag-IBIG MP2" in grey (not in spending). Take out ₱2,000 Into Maribank: Maribank goes
   up ₱2,000. Update value: no account changes. Home's balance never includes the worth.

## 11. Version 3.1 (2026-10-27, night). NOT YET TESTED.
Before testing: publish the new Firebase rules (steps in Claude's message, SEC-1).
1. Settings > About & Help says Version 3.1.0.
2. Invites still work (SEC-1): Household > invite > on the other phone (or "Finance Flow 2")
   join with the code: it joins as before. Then open an invite link on a phone that isn't in
   a household: it first asks "Join Cath's household?" with Not now / Join (SEC-7).
3. Sign out (or switch account): no bill or payday reminders arrive for that account
   afterwards (SEC-2). Signing back in sets them up again.
4. Lock screen PIN (SEC-5): 5 wrong PINs = wait 5 minutes; the next 5 wrong = 15 minutes;
   then 60; after that only the password opens it. The password (or the right PIN) starts
   the waits over.
5. Investments > an investment > Add money ₱1,000 from Maribank, turn "Every month" on > Save:
   To-Pay > Bills > Regular payments shows it for next month (and the calendar). Open it >
   Send: Maribank goes down ₱1,000 once; the investment shows ₱1,000 more; Transactions
   shows "Invested: ..." in grey, not as spending. Undo takes it back out. Add money again
   without the switch: the monthly amount stays as it was. "Stop putting money in every
   month" removes it from To-Pay.
6. A form with typing (e.g. New bill > Name): when the keyboard opens, the sheet glides up
   instead of jumping (and glides back down when it closes). Tell me if it now feels slow
   to make room (it starts once the keyboard is fully up).

## 12. Loans: Custom repeats and past due (H-47 / B-052, 2026-10-29). NOT YET TESTED.

1. To-Pay > Loans: Olive's row says "next Oct 16" (not Nov 16) and its amount is red (past due).
2. Open Olive: "14 of 49 payments made · next Oct 16". Home's bell / past-due list shows
   Olive, Oct 16, ₱24,550.
3. Log Olive's October payment (or just look, if you haven't paid yet): after it, Olive says
   "next Nov 16" and is no longer red.
4. Look around: your other loans still show the next date you expect.

## 13. Batch 2026-10-29 (afternoon). NOT YET TESTED.

1. Transactions, sorted Newest: add a transaction now. It's at the very top. Add a second
   one a few seconds later: that one is now on top. (Sorted Oldest: the exact reverse.)
2. Idle lock: leave the app (home button) for 5 to 6 minutes, come back: "Are you still
   there?" shows with only the seconds that are LEFT (not a fresh minute). Leave it for 7
   minutes or more: the amounts are already hidden when you come back.
3. With your partner's phone (shared household): your partner adds a grocery item, an event,
   a trip to-do, a shared expense and moves money between accounts. On your phone each shows
   "by [name]" (grocery, event, to-do, shared expense) and the transfer's own page says
   "Added by [name]". New goals and new accounts say it too.
4. Plan > Travel > a trip > tap an item > in the form, tap the item's name or cost and change
   it (e.g. add a cost to an item that had none) > Save. The trip shows the new name and cost.
   A paid item's cost change also changes its spending entry.
5. Every Remove asks first now: Edit loan > the x beside a payment; a trip's item x and to-do
   x (on the trip page and in the form); Income > a payday's x; a savings entry's x; Groceries >
   Calculator > a line's x and Clear; a meal's ingredient x; an event item's x; a receipt
   photo's Remove. Each one: Cancel keeps it, Remove removes it.
6. Look around: nothing else looks or moves differently.

## 14. Batch 2026-10-29 (night). NOT YET TESTED.

1. To-Pay > Debts (A2): one card with "Still to pay this month", "No due date" total and
   "Paid this month: X of Y debts". Sections Overdue / This week / Later this month / Coming
   up / No due date. Pay a debt: it shows under "Paid this month" with a Paid tag.
2. Home > Left to Spend > swipe to "Where it comes from": "In your accounts now", then one
   line each (Past due, Bills, Debts, Loans, Groceries list, Trips, Events, ...), and they add
   up to Left to Spend. No "Other changes". Olive's Oct 16 is in Past due until you pay it.
3. Log a loan or bill payment: "Undo ..." shows with "Undo is there for 15 more minutes".
   After 15 minutes it's gone. Tap the payment in Payments / History: "Edit payment" opens
   with the note. Try a lower amount (refused), then a higher one, a different date or
   account, add a receipt > Save. The account's balance follows.
4. Shared > tap a settle-up older than 15 minutes: no Undo, it says to record a payment back.
   Move money older than 15 minutes: no Undo, it says to make a move back.
5. Edit loan > Payments: rows look like the loan page (month, "Paid Aug 16 · Cash", amount),
   newest first; the x only on payments added in the last 15 minutes or not saved yet.
6. Tap Add (or Save) twice very quickly on a new transaction, a move, or any big button:
   it's saved once.
7. Look around: Bills' "Paid this month" rows say "Paid Oct 20" (not 2026-10-20).

## 15. Batch 2026-10-29 (late). NOT YET TESTED.

1. To-Pay > Bills and Debts > "Paid this month": each paid row keeps its layout, with one line
   from the start of the name to the end of the amount, and the row faded (B14). Same on a
   trip's ticked items and on bought groceries.
2. Home > tap the Left to Spend amount (or swipe to "Where it comes from" > See every item):
   the Left to spend page (L4). The card, a "why" line, small bars (You have, Past due, Bills,
   Debts, Loans, Plans), every account, then every item still to go out (past due first).
   Tap an item: its own page opens.
3. Guest mode only: Home's "You picked" hides a step once you've added it (a bill, a debt...).

## 16. Batch 2026-10-29 (evening): E2, D2, F2 + F3. AS DESCRIBED (Cath, 2026-10-29 17:15).

1. Dropdowns (E2): in any form (new bill, debt, loan, income, pot, shared expense, investment,
   event, the pay sheet), tap a row with choices (Category, Repeats, Paid from, Type...): a
   list rises from the bottom, the chosen one ticked; tap one and it closes. Date rows still
   open the calendar.
2. New transaction: type "Jollibee" (or a name you've used before): Category is picked for you
   with a "Suggested" tag; change it if it's wrong.
3. Edit loan (D2): "Log a payment" opens the usual pay sheet and saves right away; tap a
   payment: Edit payment opens (receipt, higher amount, date, account). The x shows only in
   the first 15 minutes.
4. Household changes (F2 + F3), needs your partner's phone: your partner adds a transaction,
   pays a bill and edits a trip item. Close Finance Flow on your phone and open it again (or
   come back to it): a banner drops in, "[Name] changed 3 things". Tap it: the list. Tap a
   change: its page opens. Open the app again: the banner doesn't come back for the same
   changes.

## 17. Batch 2026-10-29 (Batch 1+): store basics, Help & FAQ (H1), peel-off switches (K2e). NOT YET TESTED.

1. Settings › About & Help: no "Coming soon". Rows: Contact support, Copy email address,
   Help & FAQ, then "Your data": Privacy policy and Delete account. ("More languages are coming
   later" under Language is gone too.)
2. Help & FAQ: tap a question: the answer opens under it and the rows below glide down; tap
   again: it closes. Type "undo" in Search help: only the undo question is left. Type
   nonsense: "No answers match that". Contact support opens your email app.
3. Privacy policy and Delete account open your browser. They only work after the web pages
   are published (step 6 in the report); before that the browser shows "Page not found".
4. Settings › your profile › Appearance (peel-off switches, K2e). Theme now has two stickers:
   Match my phone (Off) and Dark mode (☀ Light).
   a. Put your finger on the top-right corner of Dark mode and drag slowly down-left: the
      sticker peels, and the whole screen peels from its top-right corner, the dark page
      showing underneath. Let go before halfway: everything settles back, still light.
   b. Drag past halfway and let go (or just tap it once: one steady peel): the app turns
      dark with no flash. The sticker now says ☾ Dark in green.
   c. Peel the green Dark sticker the same way: the light page peels into view; it turns
      light again.
   d. Peel Match my phone on: Dark mode greys out and follows your phone's own setting.
      Peel it off again.
   e. Time-of-day glow, Live weather, Rain animation, Mood colours and Falling leaves peel the
      same way (no screen peel for these). Live weather with location off: it goes back to
      Off and explains why.
   f. While you hold a sticker, the page doesn't scroll.
   g. Phone set to Remove animations / Reduce motion: tapping a sticker turns it on/off at
      once; dragging still follows your finger.
5. Look around: the rest of Settings, Home and the + form are as before.

Needs your phone: the feel of the peel (speed, the curl, the shadow), dragging diagonally
(the hidden browser cancels diagonal touch drags; a phone shouldn't), TalkBack/VoiceOver
reading "Dark mode, switch, off" and a double tap turning it on.

## 18. Release 3.2.0 (2026-10-30). NOT YET TESTED.

First in Expo Go (git pull, npx expo start -c):
1. Settings › your profile › Appearance: Dark mode shows a clean "☀ Light" sticker (no
   "Lark", no pink showing on the right). Peel or tap it: the screen turns dark and the
   sticker shows a clean "☾ Dark". Peel it back: a clean "☀ Light" again. (B-068)
2. Settings › About & Help looks like mockup H1: Help & FAQ with a green "?" tile and a "New"
   tag, Contact support with a blue mail tile, Copy email address; "Your data": Privacy
   policy (grey lock) and Delete account (red, red tile). Version 3.2.0.
3. Delete account opens the web page; it now says what you added to a shared household stays.
Only if 1-3 are as described, make the build (3.2.0) and on the INSTALLED app:
4. Settings › About & Help › Check sign-in speed: send Claude the three times it shows.
5. Repeat 1 on the installed app (the peel on a real build), and check that sign-in,
   fingerprint/PIN and the household still work as before.
6. Quick Unlock, short check (old PROGRESS5 Step 6 list, Cath 2026-10-30), on the installed app:
   a. Close the app fully and open it again: PIN / fingerprint unlock appears and works.
   b. Log out and log back in: your data is all there.
   c. From the other phone (Settings › Account & Security › Active devices), sign this
      phone out: this phone goes to the sign-in screen next time it opens.
   d. Type a wrong PIN 5 times: it stops offering the PIN and asks for your password.
   e. Airplane mode on, open the app: it opens from the phone's copy; airplane mode off:
      your changes sync.
7. Updates: after the build is installed, open the app, close it, open it again: nothing
   changes yet (there is no update yet). This just confirms it opens normally.

## 19. Batch 2 (sent later as an EAS Update to 3.2.0, on v3). NOT YET TESTED.
Test in Expo Go first (from v3), then again once the update reaches the installed 3.2.0 app.
1. Sign in: "Forgot password?" under Sign in opens the warning sheet; Send → "Check your email"; the email arrives and the reset works.
2. Settings top: the "confirm your email" note shows if your email isn't confirmed; "Send link" works; ✕ hides it.
3. Settings › About & Help › Delete account: the page explains what happens (use a TEST account, never your real one).
4. Saving on both phones (yours + partner's, both on 3.2): a change on one shows on the other, both ways. (After both phones report 3.2 the household is saved in the new tamper-checked kind.)
5. Slow connection: "Still saving..." instead of "Sync Failed"; guest: the first item shows before the sheet rises.
6. Appearance › Dark mode: tap it, then peel it with your finger, both ways (dark to light and back). The screen peels from the top-right corner from the very start (no pause with the sticker half off), the page doesn't jump when it settles, and the sticker shows only "☾ Dark" or "☀ Light" (no mixed letters, no pink corner).
7. The email note: ✕ hides it for this account only. Settings › Account & Security › Email shows Confirmed / Not confirmed; tapping "Not confirmed" sends the link.
K3 (new key after someone leaves) is checked on your computer with the rules test (rules-test folder, needs Java), not on the phone.

## 20. Fixes from TEST-3 s19 (2026-10-30 evening). NOT YET TESTED.
1. Forgot password: after sending, "Send again in 1:00" counts down; at 0 it says "Didn't get it? Send again" and works.
2. Ask a household member: tapping "Request Member Approval" shows a turning spinner and "Making your code…".
3. On the approving phone: type the code in small letters: no extra letters, it's accepted.
4. Tap the bell's "sign-in help request": it opens the Household page (with Review & Approve).
5. Appearance › Dark mode: tap it twice, three times, quickly and slowly: the app stays open; the 2nd tap works once the first has finished.

## 21. 2026-10-30 night. NOT YET TESTED.
1. Appearance › Dark mode: peel/tap it 3+ times in a row (both ways). The app stays open; no flash of the other look before the peel.
2. (Installed app only, after the 3.2.0 build) Settings › Account & Security › Secret Recovery Key › make a new key: "Save to password manager" → your phone asks "Save password?" → Save → "Saved in your password manager ✓". Then check Google Password Manager has "Finance Flow Recovery Key – (your username)". Same button when making a new account. Not shown in Expo Go.

## 22. Voice entry (mockup V), 2026-10-30. NOT YET TESTED.
In Expo Go "Say it" opens a box to type in (tap your keyboard's mic to speak into it); real listening comes with the next build.
1. + (new transaction): Say it → "Spent 250 on groceries yesterday" → Money out, ₱250, Groceries, yesterday filled; nothing saved until Add.
2. "Got my salary 18,000 today" → Money in, ₱18,000.
3. Bills: "Electric bill 2,400 due on the 15th every month" → name, amount, every month, first due the next 15th.
4. Debts: "Credit card 15,000, minimum 1,500 on the 20th". Loans: "I lent Ana 1,000 today".
5. Groceries: + item → Say it → "milk, eggs and bread" → "Adds 3 items" → Add puts all 3 on the list. Meal → "Say the ingredients".
6. Travel trip: mic in the Budget "Add an item" row ("Hotel 4,500") and the To-do row ("book the hotel, buy sunscreen and pack chargers" → Add adds all 3).
7. Income, Savings (new pot), Goals, Events, Shared expenses, Budgets (Envelopes): Say it fills the form.

## 23. Release 3.2.0 build (from v3, 2026-10-30 night). Installed app only.
1. The app opens and works as in Expo Go (peel, voice typing box, everything from s19-22).
2. Voice: + → Say it → the phone asks for the microphone → Allow → speak "Spent 250 on groceries yesterday" → the form fills; Save.
3. Save to password manager (s21 item 2).
4. Widgets: long-press your home screen → Widgets → Finance Flow: six widgets (Left to spend, Say it, Spend & say, Due soon, Month at a glance, Trip). Add a few.
   - Numbers match Home (Left to spend, Due soon with anything overdue first).
   - 🎙 Say it on a widget opens the app on the listening sheet (after unlocking if locked); + Add opens a new transaction.
   - Add something in the app: the widgets update within a few seconds.
   - Tap the eye (hide amounts): the widgets show ₱ ••••. Sign out: they say "Open the app once".
5. Time "Check sign-in speed" (Settings › About & Help) 3 times and send me the numbers.

## 24. Voice in the installed app (B-087), 2026-10-31. AS DESCRIBED (Cath, 2026-11-03, build 3.3.0).
1. Install the new build over the old one.
2. + → Say it → the phone asks to use the microphone → Allow.
3. Say "Spent 250 on groceries yesterday" → Money out, ₱250, Groceries, yesterday; nothing saved until Add.
4. Home-screen Say it widget → opens on the listening sheet and hears you.

## 25. Batch 2026-10-31 night: welcome, set-up, Day & night, green widgets, voice everywhere. AS DESCRIBED (Cath, 2026-10-31).
In Expo Go (cd C:\Projects\household-finance-mobile, git pull, cd mobile-app, npx expo start -c):
1. Welcome (log out, or a new guest): the logo draws itself; the day plays by itself (morning
   green widgets, lunch Say it, 5 PM bill, evening household, night). The sun moves along the arc
   and changes look; the sky changes; at night the screen softly turns dark. Tap a time: it stays
   there, then carries on. Phone's "Remove animations" on: nothing plays by itself.
2. Get started: set-up has the logo, the sun moving up the arc with each step, "1 of 4 · Morning".
   S1 your name appears in "Good morning, …". S2 picks show "Home will show first" chips.
   S3 Light / Dark / Day & night / Device (the highlight glides). S4 the lock closes (Yes) or
   opens (No). See my Home: "You're all set, [name]!" then Home.
3. Home's moon button: a small menu (Light, Dark, Day & night with tonight's times, Match my phone).
   Picking one changes the look at once. With Day & night the button is a half-filled circle.
4. Settings › Appearance: a Day & night sticker. On: Match my phone turns off, Dark mode greys out
   and says "Set by Day & night: on until …".
5. Day & night at sunset (leave the app open around 6 PM, or your sunset with Live weather on):
   it softly fades to dark with a note "Sunset: dark until sunrise". Sunrise: back to light.
6. Say it on: New trip ("Baguio weekend, November 14 to 16"), Log payday ("18,000 today"), a pot's
   Add money, new account ("BPI savings 24,300"), Transfer ("Move 2,000 from BPI savings to
   GCash"), new investment, Home's "Estimate the rest", and an event's items ("Cake 1,500, gift
   2,000 and balloons 500"). (Expo Go: the typing box; real listening in the build.)
Needs the NEW build: widgets green (orange when running low, red when over); real listening (s24).

## 26. Fixes from Cath's video and list, 2026-11-03. AS DESCRIBED (Cath, 2026-11-03).
In Expo Go (git pull, then npx expo start -c in mobile-app):
1. A trip › To-do › tap "Add to the list": the box stays above the keyboard and its toolbar /
   suggestions (no scrolling needed). Same for adding grocery items, budget items, event items
   and any form near the bottom.
2. Tap a to-do's words on the trip page: the trip form opens on To-do. Change the words, tap the
   calendar next to it and pick a date, Save: the trip page shows the new words and date.
3. To-do Say it (type it in Expo Go): "pack and baggage by Friday" → the box shows "Pack,
   Baggage", the date row opens on this coming Friday; Add → two to-dos, both dated Friday.
4. Groceries + item › Say it: "chicken and egg" → "Adds 2 items to the list" → two items.
   Also "chicken & egg".
5. Settings: "Check sign-in speed" is gone.
Mockups to pick (canvas P): trip due dates + To-Pay (P2 or P3), adding widgets from the app
(W1 and/or W2), password strength (PW1 or PW2).

## 27. P1 + P2 + W1, 2026-11-03. AS DESCRIBED (Cath, 2026-11-03).
In Expo Go:
1. A trip › Budget: the add row has a calendar. Add "Hotel balance", ₱12,000, a due date this
   month → the row says "Due … · on To-Pay". In Edit trip, each item has a calendar to change it.
2. To-Pay › Bills: "From your plans" lists it (blue; red if past due), and Still to pay this
   month says "From your plans ₱12,000" in its line. Tap it: the trip opens on Budget.
3. Home's Due soon lists it when it's within 14 days (with a plane icon); tap opens the trip.
4. Left to Spend's "where it comes from": it's under Trips if due before payday, even if the
   trip starts after payday. Tick it paid: it leaves To-Pay and Due soon.
Needs the installed app (build or update): Settings › Widgets: tap Add on one → your phone asks
"Add to home screen?" → Add. Back in the app it says "On your home screen".

## 28. PW1 + H-63 + H-64, 2026-11-03. AS DESCRIBED (Cath, 2026-11-03).
In Expo Go:
1. Create account (or save a guest), and Settings › Account & Security › Change password: type a
   new password. A 4-part bar and a word appear: "abc" Too short, "mangos" Weak, "mangotree"
   Okay, "MangoTree26" Good, "Mango-Tree-2026" Strong. 6 characters is still enough to save.
2. A trip item with a due date: it's on the Calendar on that day (blue, "BKK trip · due"; tap opens
   the trip), and in the bell under "Due in the next 14 days" when it's within 14 days.
Needs the installed app (new build): the Due soon and Month widgets list it; in your phone's
widget list (hold the home screen › Widgets › Finance Flow) the previews are green.

## 29. Voice entry removed, release 3.5.0 (2026-11-04). Installed app. Voice items not rechecked in Expo Go.
1. Install 3.5.0 over 3.4.0. No form has a Say it button (+ transaction, Bills, Debts, Loans,
   Income, Savings, Goals, Events, Travel, Groceries, Budgets, Shared, Transfer, Accounts, ...).
2. The app never asks for the microphone. (Android Settings › Apps › Finance Flow › Permissions:
   no Microphone.)
3. Widgets: the phone's widget list has 5 (no Say it); "Spend & add" and Month show only + Add,
   which opens a new transaction. An old Say it widget still on your home screen: remove it.
4. Welcome (log out or a new guest): midday shows "Log it in seconds" (a typed add), no Say it.
5. Settings › Widgets lists 5.

## 30. Finance Flow Beta, release 3.6.0 (2026-11-06). AS DESCRIBED (Cath, 2026-11-06, Expo Go).
1. Settings says "Version 3.6.0 Beta"; the welcome has a small BETA tag under the logo.
2. Travel › Add: only Trip name, Dates and the Savings switch. Add opens the new trip on Budget.
3. Inside a trip there is no Edit. Tap the name (with the small pencil): a Trip name sheet opens.
   Save changes the title. The calendar icon still changes the dates.
4. Budget: tap an item; it opens in the list with Item, Cost, Note, Due date. Change the cost and
   Save: Budget and Left update. Cancel changes nothing. Tapping another item closes the first.
5. + Add an item opens the same boxes, ready to type, and the keyboard never covers them.
6. A paid item opens too. It says changing the cost updates its payment. The circle still ticks.
7. To-do: the same, with Remove inside (it asks first). A to-do's cost is not in the Budget.
8. Calendar: November's last row shows December 1 to 5 greyed. Tapping one moves to December with
   that day picked; a greyed November day moves back. Try Compact, Details, List, Scroll, Swipe.
9. Calendar shows everything with a date: an event with no amount, a birthday every year, a trip's
   start and end, a to-do's date, an item with a date and no cost, a savings or yearly goal's date,
   a subscription's cancel-by, moves, shared expenses, investments, repeats, money lent. Tapping
   one opens its page. Your projected balance does not change.

## 31. Staying on the Calendar (2026-11-06). AS DESCRIBED (Cath, 2026-11-06, Expo Go).
1. Calendar in Compact: + › Transaction › fill it in › Add. The form slides down, you stay on the
   month, "Added" shows, and the day's dots give a small pop.
2. Details: the same, and the new name is in the day.
3. List: the same, and the new row glows in the list. Tapping a day first does this in Compact too.
4. Bill, debt and loan from the Calendar's + behave the same way.
5. Home's + still ends on Transactions.
6. Saving from the Calendar feels quicker than in 3.6.0 Beta.
7. Home's +, signed in and as a new guest: after Add the form closes straight away.
8. Transactions: edit an amount, rename an account, delete an entry. Each shows straight away.
9. Calendar: tap a day, then tap each kind of row: transaction, bill, debt, loan, income, saving, event, trip, goal. Each opens its page, and Back returns to the Calendar.
10. Open a trip from the Calendar, To-Pay and Home's Due soon: one Back returns to where you were, and the top bar names it.

## 32. Add anything from the Calendar, and ribbons (2026-11-06). AS DESCRIBED (Cath, 2026-11-06, Expo Go).
1. Calendar › + : Transaction, Bill, Debt, Loan, then From your Plan. It swaps in place with no close and reopen. Back returns.
2. Add an Event, a Trip, a Savings pot, a Yearly goal and a Grocery item. Each form has the picked day filled in. After Add you stay on the Calendar, and it shows on that day.
3. Shared expense: with two people set up it opens on the day. Without, it says to add people first.
4. Investment: choose one and Add money on today or an earlier day. A future day says it can't be dated in the future. New investment also works.
5. A trip across several days is one ribbon with its name, in Compact and Details, and carries on to the next row. In List it is a thin line.
6. An event has a small ribbon. Long names get cut short. Tap a day: "Trip · day 2 of 6". The row opens the trip, and one Back returns.
7. A trip running into next month shows in both months. Greyed days stay empty.
8. A trip during other things: dots or names still show under the ribbon. Your projected balance does not change.
9. Groceries: Buy by is optional on the form, and shows on the item's row and the Calendar.
10. Dark mode: the same.

## 33. Live weather (2026-11-06). AS DESCRIBED (Cath, 2026-11-07, Expo Go).
1. Phone Settings › Apps › Finance Flow › Permissions › Location: set Don't allow. Open the app: Live weather is Off and there is no rain.
2. Turn Live weather on: the phone asks. Say no: it goes back to Off and explains why.
3. Turn it on and allow: the sky stays clear until a real reading arrives, and it matches the weather outside.
4. On a dry day, no rain falls on Home, even if the air feels damp. In real rain, it falls. Open-Meteo is an estimate for your area, so a short shower can be missed.

## 34. Calendar date page (2026-11-07). AS DESCRIBED (Cath, 2026-11-07, Expo Go).
1. Compact: short rows, thin trip lines with no names. Tap a date: a page slides in with that date and the dates after it. No view button there.
2. Scroll down: the dates carry on into the next months. A date with nothing says "Nothing on this day." and the next dates follow.
3. Tap a row: its page opens, and one Back returns to the date page. "‹ November" returns to the month. The phone's Back does too.
4. On the date page, + adds on that date. After Add you stay, and the new row glows.
5. Details: looks the same as before. A date opens the same page.
6. List: taller rows with names on the ribbons, and the day's details right under the month. Tapping another date only changes the details. Swipe to a month with 4, 5 or 6 rows: the details move smoothly and there is no gap.
7. Projected balance on: it shows on each date heading. Dark mode: the same.
8. Plain rows with a thin line between items of the same date, on List and the date page, no white card. List's heading reads like "THURSDAY — NOV 5".

## 35. Borrowed, kept forms, Move money, cash in another currency (2026-11-14).
1. New transaction › Borrowed: amount, From whom, account, Add. It says "Added to Loans". To-Pay › Loans has it. Transactions shows it as money in, and the account went up.
2. The same with Debt picked, with and without Pay back by: it is in To-Pay › Debts.
3. New transaction: type an amount and a name, tap outside the form. Open it again: "Picked up where you left off" with what you typed. Start over empties it.
4. Type again, tap Cancel, open it again: empty. Add something: the next form is empty.
5. Close the app fully with a half-typed form (tap outside first). Open the app and the form: still there.
6. Home › Wallet › a card › Move money: each account says what is available now. Type an amount: "after" shows for both accounts.
7. Move more than the account has: red note, then "Move anyway?" still lets you.
8. Move money › Withdraw cash: pick Thai baht. A rate is filled in (today's). Type the baht you got. Change the pesos your bank took: the rate follows. Change the rate: the pesos follow. Save.
9. Home › Wallet has Cash (THB) in baht. Your total did not change, apart from the fee.
10. New transaction, account Cash (THB): the amount is typed in ฿, with "About ₱…" under it. After Add, the wallet went down in baht.
11. Withdraw baht again at another rate: still one Cash (THB) wallet.
12. No internet: Withdraw cash suggests the rate you used last.
13. Kept forms on the other add forms: New bill, New debt, New loan, New event, New goal, New pot, New trip, New shared expense, New investment, New grocery item. In each: type something, tap outside, open it again: "Picked up where you left off". Cancel empties it. Adding empties it.
14. Open a form from the Calendar's + on a date, with something kept: the kept words come back but the date is the one you tapped.
15. Change back: Home › Wallet › Cash (THB) › Move money. It says "Change back". Type the baht you changed and the pesos you got. Save: the baht wallet went down, the peso account went up.
16. Change back at a worse rate than the cash cost you: a small "Fees" transaction appears for the difference. At a better rate: a small money-in one.
17. Undo that change back within 15 minutes: both accounts are as before and the small transaction is gone.
18. New transaction › Borrowed: Debt is on the left and already picked; Loan is on the right.
19. Home › Wallet › tap an account: each row has a small line like "₱12,340.00 → ₱11,890.00" (before → after). The newest row ends at the balance at the top. Money moves, paydays and savings are rows too.
20. Add a transaction from that account and come back: a new row on top, and its "after" is the new balance.
21. Cash (THB): the small lines are in baht. Borrow some money: Home's "In" for the month does not go up, but the account does.
22. Close Home's eye, then open an account from the Wallet: every amount is ₱ *****. Open the eye: they are back.
23. A bank or cash account's page says "spent from this account" and "Edit account"; a credit card still says card.
24. New transaction, pick an account, set the date to before you last typed your balances (Accounts shows that day): a note appears with a tick box "It isn't included, take it off my balance". Not ticked: the account does not change. Ticked: it goes down by that amount, and its row on the account's page has a before → after.
25. Delete that ticked transaction: the account goes back up.
26. Borrowed › Debt, Add. Then delete that transaction: the pop-up says it also removes the debt, and To-Pay › Debts no longer has it. Do it again, pay part of the debt, then delete the transaction: the pop-up says the debt stays.
27. Lag: close the app fully, open it, and tap + straight away; then tap + again a few seconds later. Then + on To-Pay for a bill, a debt and a loan. Tell me which of these still lag.
28. Settings › Accounts: Cash (THB) shows baht, with "about ₱… · ฿1 = ₱…" under it. The totals are still pesos.
29. Press and hold Cash (THB) (or its page › Edit account): Balance is in ฿, Currency says Thai baht, the Exchange rate is there. Change the baht and Save: the peso value follows, and the wallet's Balance updates say ฿old → ฿new.
30. Change only the rate and Save: the baht stays, the peso value under it changes.
31. Accounts › Add › Cash › Currency: pick another currency. A rate is filled in (today's). Type a balance, Add: a new wallet in that currency. Then Withdraw cash in that currency: it goes into the same wallet.
32. Spend something from an account, open that account's page › Edit account: the Balance box shows what the account has now. Change only the name and Save: the balance did not move.
33. Type half a transaction, tap outside. Sign out and sign in again: the form opens empty.
34. Accounts › Add › Cash › Currency: pick a currency you already have a wallet in: it says you already have one.

## 36. Minimum payment, daily check-in, calendar widgets (2026-11-24)
Minimum payment (Expo Go is fine):
1. A debt with "Pay at least" ₱1,000 and ₱5,000 to pay, due this month. To-Pay › Debts: its row says ₱1,000.00 with "of ₱5,000.00" under it, and "Due … · pay at least". The card on top: Still to pay this month counts ₱1,000, with "minimums · ₱5,000.00 in all" under it.
2. The Calendar on its due date: "Debt · minimum", ₱1,000.00, with "of ₱5,000.00" under it. Home's Due soon shows ₱1,000.
3. Left to Spend (tap it): that debt takes off ₱1,000, not ₱5,000.
4. Open the debt and pay: the Minimum and Full buttons are as before.
5. A debt with no "Pay at least": everything shows the full amount, as before.
Daily check-in (Expo Go is fine; Notify me on this phone must be on):
6. Settings › Notifications: "Daily check-in" is on, "Remind me at" says 8:00 PM. Pick another time a few minutes from now to try it.
7. Log nothing today: at that time "Quiet day?" arrives with Add a transaction and Nothing today.
8. Add a transaction: it opens New transaction. Nothing today: it goes away.
9. Log something, then set the time a few minutes ahead again: nothing comes today.
10. Set the time back to 8:00 PM.
Calendar widgets (needs the installed build, not Expo Go):
11. Settings › Widgets: Calendar: today, Calendar: month and Calendar are listed. Add each.
12. Today: the day name in the app's colour, the big date, the next two things with a coloured line. Month: today circled in the app's colour, a small dot under days with something.
13. The medium one shows both side by side, like the picture.
14. Tap a day in the month: the Calendar opens on that day's page. Tap elsewhere: the Calendar opens.
15. Close Home's eye: the widgets show ₱ •••• instead of amounts.
16. The next morning, without opening the app: the widgets show the new date.
Lending, eye, fade and the older items:
17. Add Borrowed › Loan from someone. Open it and switch it to Money out, Save: the account goes down instead of up, and To-Pay › Loans › Lent has it as owed to you. Switch it back to Money in: it is borrowed again.
18. Do the same with Borrowed › Debt: switched to Money out, the debt leaves Debts and shows in Loans › Lent.
19. Pay part of a Borrowed loan, then open its transaction: only one side shows, with "already paid on".
20. Lending money is not counted in Home's month Out total.
21. Close Home's eye and open Settings › Accounts: every amount is ₱ *****.
22. New transaction: tap Money out / Money in / Borrowed: the highlight moves at once and the boxes below fade, like Bill / Debt / Loan.
23. A trip: turn Save for this trip in Savings on and off: nothing you added to the trip just before is lost.
24. Calendar › + on a day › change the date in the form › Add: the Calendar goes to the new date and its row glows.
25. Live weather on, then switch the phone's location off and come back to the app: Live weather is Off. Turning it on says to turn the location on.

## 37. Connect to Claude, crash reports (2026-11-28). Needs your phone after setup.
Setup first: `claude-connector/README.md` (Firebase rules, Cloudflare, Claude connector).
1. Settings › Backup & Data › Connect to Claude. It asks "Share totals with Claude?". Cancel:
   it stays off. Turn it on again and tap Share.
2. Wait 10 seconds. In Claude, ask "What's my Left to Spend?" It matches Home.
3. Ask Claude to "add ₱150 jeep from Wallet". Close the app and open it again: the jeep is in
   Transactions with "To review", and Wallet is ₱150 lower.
4. Turn Connect to Claude off: it asks first. Ask Claude again: it says there's no summary.

## 38. Shared household stays up to date (2026-12-03). Needs both phones.
1. On your phone, turn on airplane mode, open the app (it opens from the phone's copy), then turn airplane mode off. Within about a minute (or straight away when you leave the app and come back), your partner's newest entries appear.
2. Your partner adds a transaction while your app is in the background. Bring your app back to the front: it shows up within a few seconds, without closing the app.
3. Add something on your phone after step 1: it appears on your partner's phone.
4. Log out while the app is still offline, then turn the connection back on: nothing happens (no sign-in in the background).

## 39. Phones stay in the same household (2026-12-08). Needs both phones.
1. Both phones: Profile › Household shows Cath and Casimir.
2. On one phone, turn on airplane mode, close the app fully, open it, wait a minute, then turn airplane mode off. It still shows the household (no switch to a personal profile) and catches up with the other phone's entries.
3. Leave the app in the background overnight, then open it: still in the household.
4. (Only if you want to try it) the owner removes the other member from Profile › Household: the removed phone shows a pop-up "You left the shared household". Rejoin with an invite afterwards.

## 40. Screenshots to Claude, for Cath and Bebi (2026-12-09). Needs your phones.

The connector part works with the 3.11 app already; the "maybe already logged" note and the
category names come with the next build.

1. In a Claude chat with the Finance Flow connector on, send a screenshot of a few GCash or bank
   rows and say "add these to Finance Flow".
2. Claude lists the rows (date, name, amount, account) and asks once. Say yes.
3. Open the app: the rows are under To review, each tagged "Added by Claude".
4. Bebi does the same from Bebi's own Claude, with Bebi's own link: they land on Bebi's phone.
5. (Next build) Send a row that's already in the app: it says "maybe already logged".

## 41. The app reports its own lag and bugs (2026-12-23). Needs the next build.
1. Settings › Backup & Data › Connect to Claude is on (on each phone that should report).
2. Use the app as usual for a few days. Nothing looks different and nothing should feel slower.
3. Ask Claude "what problems did the app report?": it lists the screen, the button, how long and
   how often, with no amounts or names.

## 42. To-Pay is quicker (2026-12-23). Needs your phone, on 3.12 with the update.
1. To-Pay: tap Bills, Debts, Loans back and forth, then swipe between them. It follows your finger with no wait.
2. Go Home, To-Pay, Home, To-Pay with the bottom buttons. It opens without a pause.
3. Add a bill: it still slides in and lights up for a moment. Pay one: the list and total change right away.
4. Look around: open Savings, Groceries and Events. Each opens straight to its page.

## 43. Quicker opening, Calendar, To review (2026-12-23). Needs 3.13 on both phones.
1. Install over the old app (do not uninstall). Same lock and password; everything is still there.
2. Close the app fully and open it five times. Home shows without freezing.
3. Add a small transaction on one phone: it shows on the other. Then the other way round.
4. Calendar: tap the year. Today's number lines up with its row. Open a month, swipe months, tap days.
5. To review, on a row Claude added with no account: "Looks right" asks which account; pick one and it is accepted. "Approve all" leaves rows with no account.

## 44. Quicker opening, part 2 (2026-12-24). Needs the update after 3.13.
1. Close the app fully and open it five times. Home moves freely right away.
2. Swipe from Home to Transactions: rows are there at once. Scroll down fast: older days keep coming.
3. Calendar, List view: tap dates. The circle moves at once.

## 45. Quicker opening, part 3 (2026-12-24). Needs the next update.
1. Close the app fully and open it five times on Cath's phone, then put it away and come back five times.
2. Add a bill on one phone: it shows on the other after opening it.
3. Ask Claude "what problems did the app report?": each freeze says when it was and what was running.

## 46. Paid off debts, and missed months (2026-12-24). Needs the next update.
1. To-Pay, Debts, BillEase: tap "Mark as fully paid off", then "Yes, fully paid". It moves to "Paid off" and nothing is due on Home or the Calendar. Its History is all there.
2. Pay a debt with only its monthly amount: it stays due for the next month.
3. Pay a debt's full amount: with "Pay at least" filled in it moves to "Paid off" by itself; without it, the app asks "Is this debt fully paid now?".
4. Open an item with a missed month (Bahay Bebi): the page says the older date, and Pay clears that month first.
5. Look around: Undo a payment, and "I still owe on this" on a paid off debt.

## 47. Subscriptions (2026-12-24). Needs the next update.
1. To-Pay, Subscriptions: the amount "a month" is the same on the To-Pay row and on the page. A yearly one says Yearly.
2. Long-press a subscription you really cancelled, "Mark as cancelled": it leaves To-Pay, Home and the Calendar, and moves to Cancelled. Its History is still there.
3. Open it: it says Cancelled and asks for no payment. Tap Renew: its date is the next one coming, not an old one.
4. Long-press an active one: "Remind me to cancel by" shows a day that hasn't passed. On that day at 9:00 AM the reminder comes.
5. Look around: Left to Spend and Still to pay, for a bill with two unpaid months.
6. A subscription not paid on its due date is under Cancelled the next day ("Not paid on ..."). On its page, "I already paid it" logs the payment and makes it active again.

## 48. To-Pay as one list (2026-12-24). Needs the next update.
1. Open To-Pay: it opens on All. Past due is first and red, then This week, then what comes after. The total is Bills, Debts and Loans together.
2. Tap Pay on a row: the pay sheet opens right there. Pay it: the total and the green bar move, and the row goes to "Paid this month".
3. Tap a row anywhere else: its page opens, as before. Undo a payment there within 15 minutes.
4. Tap Bills, Debts and Loans, and swipe between them: the green button follows your finger.
5. Tap + on All: New bill opens, with Bill, Debt and Loan at the top. After Add you are back on All and the new one lights up.
6. Look around: a trip item with a due date opens its trip; money you lent is only under Loans.

## 49. Missed months (2026-12-24). Needs the next update.
1. To-Pay: something missed for more than one month says how many, like "3 unpaid, ₱6,900". Still to pay this month counts all of them.
2. Open it: "Unpaid months" lists each one, and Pay takes the oldest first. Pay one: one fewer is left.
3. Tap Not owed beside a missed month, then "Not owed": it leaves the list and the total, and shows in History.
4. In History tap Put back: the month is owed again.
5. Look around: Left to Spend, the bell and the Calendar agree with To-Pay. A subscription that is past due still says Cancelled.

## 50. Only the latest one is owed, and less freezing (2026-12-24). Needs the next update.
1. To-Pay, Bahay Bebi, Edit: switch "Missed ones add up" off and Save. It asks for one payment, on its latest date, and Still to pay goes down with it.
2. Calendar: Bahay Bebi is on its latest date and every 2 weeks after it. The older missed dates are gone.
3. Pay it: the next one is two weeks later. Undo: the same one is owed again, only once.
4. Something weekly or every 2 weeks shows on each of its dates in a month.
5. Open Transactions, then go to To-Pay straight away, a few times: it opens without waiting.

## 51. Debts that go down, and coming back to the app (2026-12-24). Needs the next update.
1. Open a debt that repeats and has "Pay at least". Pay the minimum: the next month's full amount is lower by what you paid. Undo: it is back as it was.
2. Pay all that is left: it moves to "Paid off" by itself.
3. The Calendar shows its minimum each month, and stops once it would be paid off.
4. Leave the app for a few minutes and come back, five times: Home moves right away.
5. Change something on Home, then go to To-Pay and Transactions: both show the change.
