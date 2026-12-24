import { drew } from '../health/steps';
import { firstTimeOpen } from '../handledOpen';
import { transfersForList, investmentMovesForList, TransferRow } from '../transfersList';
import { animateNextLayout } from '../animateLayout';
import FormSwapFade, { dipFormFields } from '../components/FormSwapFade';
import { redUnlessZero, isZeroAmount, toneUnlessZero } from '../moneyColor';
import { friendlyError } from '../friendlyError';
import ErrorNote from '../components/ErrorNote';
import { notSaved, alertNotDeleted } from '../messages';
import { useArrival } from '../useArrival';
import ArrivalGlow from '../components/ArrivalGlow';
import React, { startTransition, useCallback, useMemo, useState, useEffect, useRef } from 'react';
import { showLeafTick } from '../components/LeafTick';
import { daySignature } from '../dayRows';
import { afterSlide } from '../afterSlide';
import AppSwitch from '../components/AppSwitch';
import { View, StyleSheet, SafeAreaView, ActivityIndicator, Image, Alert } from 'react-native';
import { TouchableOpacity } from '../components/Tap';
import { Text, TextInput } from '../components/AppText';
import * as ImagePicker from 'expo-image-picker';
import { makeReceiptDataUri } from '../avatars';
import ReceiptField from '../components/ReceiptField';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { setAutoLockSuppressed } from '../autoLockSuppress';
import { useTheme } from '../ThemeContext';
import { useData } from '../DataContext';
import { PullToRefreshScrollView } from '../PullToRefreshScrollView';
import { usePullDownToOpen } from '../pullDownToOpen';
import { INCOME_KINDS, IncomeKind, incomeKindLabel } from '../incomeKinds';
import AccountPicker, { accountProblem } from '../components/AccountPicker';
import { addBorrowed, borrowedDeleteNote, lendingLocked, syncBorrowed } from '../borrowed';
import { isBackDated, reapplyForEdit, takeOffForTxn } from '../backDated';
import { dateText } from '../dateUtils';
import { usePageActive } from '../pageActive';
import { currencySymbol, isForeign, pesoFor } from '../fx';
import { drafts } from '../drafts';
import { trace } from '../trace';
import { requestOpenBill } from '../openBillRequest';
import { accountLabel, deleteManualTxn } from '../transactionActions';
import { requestOpenDebt } from '../openDebtRequest';
import { requestOpenLoan } from '../openLoanRequest';
import { formatPeso } from '../balanceProjection';
import {
  buildTransactionsList,
  sortTransactions,
  transactionTotals,
  TransactionEntry,
} from '../transactions';
import { guessCategory, categoryOptions } from '../categoryGuess';
import { PickerRow, Choices, OwnChoiceField } from '../components/SimpleForm';
import type { ManualTransaction, HouseholdModel, Person, PaymentMethod } from '../types';
import CsvImportModal from './CsvImportModal';
import BottomSheet, { finishSheetHandoff } from '../components/BottomSheet';
import { MarkedLabel } from '../components/MarkedLabel';
import { makeId } from '../utils';
import SwipeableRow from '../components/SwipeableRow';
import DateField from '../components/DateField';
import { hapticSelection } from '../haptics';
import AmountInput from '../components/AmountInput';
import { reviewCount } from './ReviewScreen';
import { idsForAccount } from './CardDetailScreen';
import SegmentedControl from '../components/SegmentedControl';
import GradientFill from '../components/GradientFill';
import Guided, { useFieldErrors } from '../components/Guided';
import { startSalaryHandoff } from '../salaryHandoff';
import { startAccountHandoff } from '../accountHandoff';

function personName(people: Person[], id: string): string {
  const p = people.find((x) => x.id === id);
  return p ? p.name : '';
}
// Finds an existing person by name (case-insensitive), or creates a new one.
// Mirrors IncomeScreen's behavior: typing a name that doesn't exist yet quietly
// adds that person, rather than requiring a separate "add a person" step.
function findOrCreatePerson(
  people: Person[],
  typedName: string
): { people: Person[]; personId: string } {
  const trimmed = typedName.trim();
  if (!trimmed) return { people, personId: '' };
  const existing = people.find((p) => p.name.trim().toLowerCase() === trimmed.toLowerCase());
  if (existing) return { people, personId: existing.id };
  const newPerson: Person = {
    id: makeId('person'),
    name: trimmed,
    role: people.length === 0 ? 'primary' : 'partner',
  };
  return { people: [...people, newPerson], personId: newPerson.id };
}


const TX_MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function formatTxMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const name = TX_MONTH_NAMES[parseInt(m, 10) - 1];
  return name ? name + ' ' + y : ym;
}

function todayISO(): string {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

const SOURCE_LABELS: Record<string, string> = { bill: 'Bill', debt: 'Debt', loan: 'Loan', manual: 'Manual' };

function amountColor(direction: string, colors: { positive: string; saving: string; negative: string }): string {
  if (direction === 'in') return colors.positive;
  if (direction === 'saving') return colors.saving;
  return colors.negative;
}

// Redesign: icon tile for each row, tinted by direction.
const DIRECTION_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  in: 'arrow-down',
  out: 'arrow-up',
  saving: 'leaf-outline',
};
function tileBg(direction: string, colors: { okBg: string; errorBg: string; warnBg: string }): string {
  if (direction === 'in') return colors.okBg;
  if (direction === 'saving') return colors.warnBg;
  return colors.errorBg;
}

// Redesign: transactions are shown under date headings (Today, Yesterday, Mon, Oct 12).
// The list is already sorted, so this keeps that order and just starts a new group
// whenever the date changes.
function groupByDate(list: TransactionEntry[]): { date: string; items: TransactionEntry[] }[] {
  const groups: { date: string; items: TransactionEntry[] }[] = [];
  list.forEach((t) => {
    const last = groups[groups.length - 1];
    if (last && last.date === t.date) last.items.push(t);
    else groups.push({ date: t.date, items: [t] });
  });
  return groups;
}
// Speed (2026-11-06): each day's heading is worked out once a day.
const headings = new Map<string, string>();
let headingsDay = '';
function dayHeading(dateStr: string): string {
  const stamp = new Date().toDateString();
  if (stamp !== headingsDay) {
    headingsDay = stamp;
    headings.clear();
  }
  let text = headings.get(dateStr);
  if (text === undefined) {
    text = dayHeadingNow(dateStr);
    headings.set(dateStr, text);
  }
  return text;
}
function dayHeadingNow(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff === -1) return 'Tomorrow';
  const sameYear = d.getFullYear() === today.getFullYear();
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

// Each list row that came from a bill, debt, loan, income or savings entry can jump to
// that item. The row ids are 'bill-'/'debt-' + cycle id, 'loan-' + payment id,
// 'income-' + payday id and 'saving-' + contribution id (see transactions.ts).
// Speed sweep: instead of searching every bill (and every cycle) for each row, one index
// from row id to item id is made once per version of your data and reused.
const parentIndexCache = new WeakMap<object, Map<string, string>>();
function parentIndex(model: HouseholdModel): Map<string, string> {
  let idx = parentIndexCache.get(model);
  if (idx) return idx;
  idx = new Map();
  (model.bills || []).forEach((b) => (b.cycles || []).forEach((c) => idx!.set(`bill-${c.id}`, b.id)));
  (model.debts || []).forEach((d) => (d.cycles || []).forEach((c) => idx!.set(`debt-${c.id}`, d.id)));
  (model.loans || []).forEach((l) => (l.actualPayments || []).forEach((p) => idx!.set(`loan-${p.id}`, l.id)));
  (model.income || []).forEach((src) => (src.paymentLog || []).forEach((e) => idx!.set(`income-${e.id}`, src.id)));
  (model.savingsGoals || []).forEach((g) => (g.contributions || []).forEach((c) => idx!.set(`saving-${c.id}`, g.id)));
  parentIndexCache.set(model, idx);
  return idx;
}
const findBillIdForTransaction = (model: HouseholdModel, txnId: string) => parentIndex(model).get(txnId) ?? null;
const findDebtIdForTransaction = findBillIdForTransaction;
const findLoanIdForTransaction = findBillIdForTransaction;
const findIncomeSourceIdForTransaction = findBillIdForTransaction;
const findSavingsGoalIdForTransaction = findBillIdForTransaction;

// Version 2.2 (Cath: Edit should open where you are): formOnly draws just the form (for
// the Transaction page's Edit), opened on editTxnId; onFormClosed says when it closed.
// How many rows the list draws at first (fewer while another tab is showing: about a screenful
// and a half), and how many more at a time after that. B-136 (both phones' reports, 2026-12-24: Home freezes just after the app
// opens): this tab is built behind Home in one go, and it used to draw 60 whole days in it.
const FIRST_ROWS = 60;
const FIRST_ROWS_HIDDEN = 20;
const ROWS_PER_BATCH = 25; // B-151: 50 held a phone up for 0.4 s
const BATCH_GAP_MS = 120;

export default function TransactionsScreen({
  formOnly,
  editTxnId,
  onFormClosed,
  addNonceProp,
  addDateProp,
  onFormOpened,
  onAdded,
}: {
  formOnly?: boolean;
  editTxnId?: string;
  onFormClosed?: () => void;
  // Version 2.2 (Cath: + on Home lagged): the quick "New transaction" form over Home
  // opens on each new number here (see QuickAdd in navigation/MainTabs.tsx).
  addNonceProp?: number;
  // The day picked in the calendar (the form over the calendar).
  addDateProp?: string;
  onFormOpened?: () => void;
  // Something new was added (the quick form over Home then goes to Transactions).
  onAdded?: () => void;
} = {}) {
  drew(formOnly ? 'the + form' : 'Transactions');
  const { colors } = useTheme();
  const { model, saveModel, isLinked, username, getModel } = useData();
  const navigation = useNavigation();
  // Pull the list down from the top to open Search (like the iPhone).
  const pullToSearch = usePullDownToOpen(() => (navigation as any).navigate('Search'));
  const route = useRoute<any>();
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [monthSheetOpen, setMonthSheetOpen] = useState(false);
  const filterNonce = route.params?.filterNonce;
  // Redesign: "See all" on a Card page filters to that card ({ accountFilter }).
  const [accountFilter, setAccountFilter] = useState<{ key: string; name: string } | null>(null);
  useEffect(() => {
    const p = route.params;
    if (p?.categoryFilter && p?.monthFilter) {
      setCategoryFilter(p.categoryFilter);
      setMonthFilter(p.monthFilter);
    }
    if (p?.accountFilter) {
      setAccountFilter({ key: p.accountFilter, name: p.accountFilterName ?? 'This card' });
      setMonthFilter('all');
    }
  }, [filterNonce]);
  // Redesign: the floating + button opens this tab with { addNonce } to show the
  // "New transaction" sheet straight away.
  const addNonce = route.params?.addNonce;
  // Version 2.2 (calendar +): the new transaction starts on the day picked in the calendar.
  const addDate: string | undefined = route.params?.addDate;
  useEffect(() => {
    if (!formOnly || !addNonceProp) return;
    openNewTransaction(addDateProp);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addNonceProp]);
  useEffect(() => {
    if (formOnly || !addNonce) return;
    openNewTransaction(addDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addNonce]);
  // Redesign: search button in the title bar (opens Search).
  React.useLayoutEffect(() => {
    if (formOnly) return;
    // Version 2.1 (S9): the two icons sit on the "Transactions" title line, not the empty row above.
    navigation.setOptions({
      headerTitleRight: () => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          {/* Redesign: repeating transactions (Recurring page). */}
          <TouchableOpacity
            testID="transactions-recurring"
            onPress={() => (navigation as any).navigate('Recurring')}
            accessibilityRole="button"
            accessibilityLabel="Recurring transactions"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="repeat" size={24} color={colors.gold} />
          </TouchableOpacity>
          <TouchableOpacity
            testID="transactions-search"
            onPress={() => (navigation as any).navigate('Search')}
            accessibilityRole="button"
            accessibilityLabel="Search"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="search" size={22} color={colors.gold} />
          </TouchableOpacity>
        </View>
      ),
    } as any);
  }, [navigation, colors.gold]);
  // Redesign: the Transaction page's "Edit" comes back here with { editId } to open the form.
  const editNonce = route.params?.editNonce;
  const formOnlyOpened = React.useRef(false);
  useEffect(() => {
    if (!formOnly || !editTxnId || !model || formOnlyOpened.current) return;
    const t = buildTransactionsList(model).find((x) => x.rawId === editTxnId && x.source === 'manual');
    if (t) {
      formOnlyOpened.current = true;
      openEditModal(t);
    }
  }, [formOnly, editTxnId, model]);
  useEffect(() => {
    if (formOnly) return;
    const editId = route.params?.editId;
    if (!editNonce || !editId || !model) return;
    const t = buildTransactionsList(model).find((x) => x.rawId === editId && x.source === 'manual');
    if (t && firstTimeOpen('txn', editId, editNonce)) afterSlide(() => openEditModal(t));
  }, [editNonce]);
  useEffect(() => {
    const unsubscribe = navigation.addListener('blur', () => {
      setCategoryFilter(null);
      setAccountFilter(null);
    });
    return unsubscribe;
  }, [navigation]);
  const styles = React.useMemo(() => makeStyles(colors), [colors]);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [labelInput, setLabelInput] = useState('');
  const [categoryInput, setCategoryInput] = useState('');
  const [amountInput, setAmountInput] = useState<number | ''>('');
  const [dateInput, setDateInput] = useState('');
  // Cath, 2026-11-14 (H-77): "It isn't included, take it off my balance" for a back-dated one.
  const [takeOffInput, setTakeOffInput] = useState(false);
  const [directionInput, setDirectionInput] = useState<'out' | 'in' | 'saving'>('out');
  // Money in: "What is it?" (Salary logs a payday on an Income source).
  const [incomeKindInput, setIncomeKindInput] = useState<IncomeKind | null>(null);
  const [incomeSourceIdInput, setIncomeSourceIdInput] = useState<string | null>(null);
  // Cath, 2026-11-13 (mockup money-batch-5, option B): Borrowed is a third switch. The money goes
  // in, and a loan or a debt is added to To-Pay (borrowed.ts).
  const [borrowedOn, setBorrowedOn] = useState(false);
  const [borrowedKind, setBorrowedKind] = useState<'loan' | 'debt'>('debt'); // Cath, 2026-11-14: Debt first, like To-Pay
  // Cath, 2026-11-24: Money out / Money in / Borrowed works like the app's other form switches:
  // the highlight glides at once, the fields below fade out, change, and fade back in.
  const [dirPick, setDirPick] = useState<'out' | 'in' | 'saving' | 'borrowed' | null>(null);
  const [payBackInput, setPayBackInput] = useState('');
  // Cath, 2026-11-13: the form opened with what was typed last time (formDrafts.ts).
  const [resumed, setResumed] = useState(false);
  const salaryEntry = !editingId && !borrowedOn && directionInput === 'in' && incomeKindInput === 'salary';
  // Version 2.1: tapping Add with something missing takes the person straight to it.
  const fieldErrors = useFieldErrors<'salary' | 'amount' | 'label' | 'date' | 'account' | 'refund'>();
  const draftValues = useRef<Record<string, unknown>>({});
  const clearFieldError = fieldErrors.clear;
  const amountRef = useRef<{ focus: () => void }>(null);
  const labelRef = useRef<any>(null);
  const [refundTrackingEnabled, setRefundTrackingEnabled] = useState(false);
  const [refundAmountInput, setRefundAmountInput] = useState<number | ''>('');
  const [receiptPhoto, setReceiptPhoto] = useState<string | null>(null);
  const [personInput, setPersonInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [paymentMethodInput, setPaymentMethodInput] = useState<PaymentMethod | undefined>(undefined);
  // Version 3 (approved K5): split a credit card purchase into 3, 6 or 12 payments (0 = no).
  const [installmentsInput, setInstallmentsInput] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // H-10 (2026-10-22): after a successful save the form is closing; a quick second tap on
  // Save would add the same entry again. Blocked until the form is opened again.
  const savedOnceRef = useRef(false);
  // B-058 (2026-10-29): set the moment a save starts (state updates too late), so a second tap
  // landing while the first save runs can't save it again.
  const savingNowRef = useRef(false);
  // Redesign: quick-add sheet extras.
  const [moreOpen, setMoreOpen] = useState(false);
  const [ruleFilled, setRuleFilled] = useState(false);
  // H-46 (Cath, 2026-10-29): the category guessed from your past entries with the same name
  // (rules: ruleFilled). Either one shows "Suggested"; picking a category yourself clears it.
  const [pastGuessed, setPastGuessed] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  // Version 2.2 (smoothness sweep): the full list is built once per change (it was built
  // twice), and each row finds its own record in a ready-made index instead of searching
  // every transaction again for every row.
  const allEntries = useMemo(() => (model ? buildTransactionsList(model) : []), [model]);
  const manualById = useMemo(() => new Map((model?.manualTransactions || []).map((m) => [m.id, m])), [model?.manualTransactions]);
  const transactions = useMemo(() => {
    if (!model) return [];
    let list = allEntries;
    if (monthFilter !== 'all') {
      list = list.filter((t) => t.date.startsWith(monthFilter));
    }
    if (categoryFilter) {
      list = list.filter((t) => t.direction === 'out' && t.category === categoryFilter);
    }
    if (accountFilter) {
      const [g, id] = accountFilter.key.split(':');
      const ids = idsForAccount(model, g as any, id);
      list = list.filter((t) => ids.has(t.rawId ?? t.id) || ids.has(t.id));
    }
    return sortTransactions(list, sortOrder);
  }, [model, allEntries, sortOrder, categoryFilter, monthFilter, accountFilter]);
  // Cath, 2026-10-27 (canvas T1): money moved between your own accounts shows in the list,
  // in grey with its note. Only in what the list shows: never in the totals above.
  const transferRows = useMemo(
    () => {
      if (!model) return [];
      const f = { month: monthFilter, category: categoryFilter, accountKey: accountFilter?.key };
      return [...transfersForList(model, f), ...investmentMovesForList(model, f)];
    },
    [model, monthFilter, categoryFilter, accountFilter]
  );
  const listed = useMemo(() => {
    if (transferRows.length === 0) return transactions;
    const asEntries = transferRows.map((r) => ({ id: r.id, date: r.date, label: r.title, category: '', source: 'manual' as const, amount: r.amount, direction: 'out' as const, owner: 'shared', at: r.at, transfer: r }));
    return sortTransactions([...transactions, ...asEntries], sortOrder);
  }, [transactions, transferRows, sortOrder]);
  // H-76 (2026-11-14): the form on its own never shows the list, so it does not group the
  // days or draw them in batches (each batch used to redraw the open form).
  const days = useMemo(() => (formOnly ? [] : groupByDate(listed)), [listed, formOnly]);
  // Version 2.2 (approved P4): a just-added transaction slides in and glows for a moment.
  // Speed sweep: the list of ids is only rebuilt when the transactions change (not on
  // every key typed in the form).
  const txnIds = useMemo(() => transactions.map((t) => t.id), [transactions]);
  const reviewN = useMemo(() => (model ? reviewCount(model) : 0), [model]);
  const arrivedTxn = useArrival(txnIds, formOnly ? undefined : 'txn');

  const monthOptions = useMemo(() => {
    const months = new Set<string>();
    for (const t of allEntries) {
      if (t.date && t.date.length >= 7) months.add(t.date.slice(0, 7));
    }
    if (monthFilter !== 'all') months.add(monthFilter);
    return Array.from(months).sort().reverse();
  }, [allEntries, monthFilter]);

  const totals = useMemo(() => transactionTotals(transactions), [transactions]);
  const editingRawTxn = editingId ? (model?.manualTransactions || []).find((m) => m.id === editingId) : undefined;
  const alreadyRefunded = !!editingRawTxn?.refundTransactionId;
  // Cath, 2026-11-24 (H-87): a Borrowed or Lent one already paid on keeps its side.
  const sideLocked = !!editingId && !!model && !!editingRawTxn?.borrowed && lendingLocked(model, editingId);
  const walletNow = foreignWallet(paymentMethodInput);
  // Salary goes through paydays (its own flow), so it is not asked here.
  const backDatedNow = !!model && !editingId && !!paymentMethodInput && isBackDated(model, dateInput) && !(directionInput === 'in' && incomeKindInput === 'salary' && !borrowedOn);
  draftValues.current = { label: labelInput, category: categoryInput, amount: amountInput, date: dateInput, direction: directionInput, incomeKind: incomeKindInput ?? '', notes: notesInput, tags: tagsInput, person: personInput, account: paymentMethodInput, borrowedOn: borrowedOn ? 'yes' : '', borrowedKind: borrowedOn ? borrowedKind : '', payBack: payBackInput };

  // The red message goes away as soon as the person changes something.
  useEffect(() => {
    clearFieldError();
  }, [amountInput, labelInput, dateInput, paymentMethodInput, incomeSourceIdInput, directionInput, incomeKindInput, modalOpen, clearFieldError]);

  // 2.2 speed fix (Cath: typing an amount lagged): the list behind the form is only redrawn
  // when what it shows changes, not on every key typed in the form. Swipe-to-delete goes
  // through a ref so it always uses the newest data.
  const swipeDeleteRef = useRef<(rawId: string) => void>(() => {});
  // Smoothness sweep 2026-10-26 (jank reviewer): the list used to build every day of the
  // whole history in one go (a stall when the tab opened or after + Add). Now the newest
  // days draw at once and older days follow in small batches a moment later; days
  // already drawn are never rebuilt when more arrive.
  const tabShowing = usePageActive();
  const [rowsShown, setRowsShown] = useState(tabShowing ? FIRST_ROWS : FIRST_ROWS_HIDDEN);
  // Whole days only, up to that many rows (the day that reaches it is still drawn).
  const daysShown = useMemo(() => {
    let rows = 0;
    let n = 0;
    while (n < days.length && rows < rowsShown) rows += days[n++].items.length;
    return n;
  }, [days, rowsShown]);
  // A new sort order or filter: draw from the top again in batches (code reviewer 10-27).
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    setRowsShown(FIRST_ROWS);
  }, [sortOrder, categoryFilter, monthFilter, accountFilter]);
  // H-76 (2026-11-14): only while this tab is the one showing. Behind Home it used to keep
  // drawing a year of days in the first seconds after the app opened, and a form opened then lagged.
  useEffect(() => {
    if (!tabShowing || rowsShown === Infinity) return;
    // Everything is drawn: from now on new rows simply join, none waits for a next batch.
    const all = daysShown >= days.length;
    // B-151: as background work, so a tap or a move to another tab never waits for it.
    const t = setTimeout(() => startTransition(() => setRowsShown((n) => (all ? Infinity : n + ROWS_PER_BATCH))), BATCH_GAP_MS);
    return () => clearTimeout(t);
  }, [rowsShown, daysShown, days.length, tabShowing]);
  const drawDay = useCallback((day: (typeof days)[number]) => {
    if (!model) return null;
    return (
        <View key={day.date} style={styles.daySection}>
        <Text style={styles.dayHeader}>{dayHeading(day.date)}</Text>
        <View style={styles.group}>
          <GradientFill match={styles.group} />
        {day.items.map((t: TransactionEntry, rowIndex: number) => {
          const tr = (t as TransactionEntry & { transfer?: TransferRow }).transfer;
          if (tr) {
            return (
              <TouchableOpacity
                key={t.id}
                testID={`transfer-row-${t.id}`}
                style={[styles.txnRow, rowIndex > 0 && styles.txnRowDivider]}
                activeOpacity={0.6}
                onPress={() => (tr.investmentId ? (navigation as any).navigate('Investments', { openId: tr.investmentId }) : (navigation as any).navigate('TransferDetail', { id: t.id }))}
                accessibilityRole="button"
                accessibilityLabel={`${tr.title}, ${formatPeso(tr.amount)}, not spending`}
              >
                <GradientFill match={[styles.txnRow, rowIndex > 0 && styles.txnRowDivider]} />
                <View style={[styles.tile, { backgroundColor: colors.navy2 }]}>
                  <Ionicons name={tr.investmentId ? 'trending-up-outline' : 'swap-horizontal'} size={17} color={colors.inkDim} />
                </View>
                <View style={styles.txnMain}>
                  <Text style={styles.txnLabel} numberOfLines={1}>{tr.title}</Text>
                  <Text style={styles.txnSub} numberOfLines={1}>{tr.sub}</Text>
                </View>
                <Text style={[styles.txnAmount, { color: colors.inkDim }]}>{formatPeso(tr.amount)}</Text>
              </TouchableOpacity>
            );
          }
          const isManual = t.source === 'manual';
          const rawManual = isManual && t.rawId ? manualById.get(t.rawId) : undefined;
          const refundExpected = rawManual?.refundExpectedAmount;
          // H-16: only money out waits for a refund (older entries switched to money in may still carry one).
          const isRefundPending = typeof refundExpected === 'number' && !rawManual?.refundTransactionId && t.direction === 'out';
          const isRefundReceived = typeof refundExpected === 'number' && !!rawManual?.refundTransactionId;
          const billId = t.source === 'bill' ? findBillIdForTransaction(model, t.id) : null;
          const debtId = t.source === 'debt' ? findDebtIdForTransaction(model, t.id) : null;
          const loanId = t.source === 'loan' ? findLoanIdForTransaction(model, t.id) : null;
          const incomeSourceId = t.source === 'income' ? findIncomeSourceIdForTransaction(model, t.id) : null;
          const savingsGoalId = t.source === 'saving' ? findSavingsGoalIdForTransaction(model, t.id) : null;
          const viewAction = billId
            ? {
                label: 'View Bill',
                icon: 'receipt-outline' as const,
                onPress: () => {
                  requestOpenBill(billId);
                  navigation.navigate('To-Pay' as never);
                },
              }
            : debtId
            ? {
                label: 'View Debt',
                icon: 'card-outline' as const,
                onPress: () => {
                  requestOpenDebt(debtId);
                  navigation.navigate('To-Pay' as never);
                },
              }
            : loanId
            ? {
                label: 'View Loan',
                icon: 'business-outline' as const,
                onPress: () => {
                  requestOpenLoan(loanId);
                  navigation.navigate('To-Pay' as never);
                },
              }
            : incomeSourceId
            ? {
                label: 'View Income',
                icon: 'cash-outline' as const,
                onPress: () => {
                  (navigation as any).navigate('Income', {
                    openIncomeId: incomeSourceId,
                    openIncomeNonce: Date.now(),
                  });
                },
              }
            : savingsGoalId
            ? {
                label: 'View Goal',
                icon: 'trending-up-outline' as const,
                onPress: () => {
                  (navigation as any).navigate('Savings', {
                    openSavingsId: savingsGoalId,
                    openSavingsNonce: Date.now(),
                  });
                },
              }
            : undefined;
          return (
            <SwipeableRow
              key={t.id}
              enabled={(isManual && Boolean(model.settings.swipeToDeleteEnabled)) || Boolean(viewAction)}
              onDelete={() => swipeDeleteRef.current(t.rawId as string)}
              viewAction={viewAction}
              testID={`txn-swipe-${t.id}`}
              flat
            >
            <TouchableOpacity
              testID={`txn-row-${t.id}`}
              style={[styles.txnRow, rowIndex > 0 && styles.txnRowDivider]}
              activeOpacity={0.6}
              onPress={() => (navigation as any).navigate('TransactionDetail', { id: t.id })}
              accessibilityRole="button"
              accessibilityLabel={`${t.label}, ${t.direction === 'in' ? 'plus' : 'minus'} ${formatPeso(t.amount)}, ${t.category}`}
            >
              <GradientFill match={[styles.txnRow, rowIndex > 0 && styles.txnRowDivider]} />
              {arrivedTxn === t.id && <ArrivalGlow />}
              <View style={[styles.tile, { backgroundColor: tileBg(t.direction, colors) }]}>
                <Ionicons name={DIRECTION_ICON[t.direction] ?? 'swap-vertical'} size={17} color={amountColor(t.direction, colors)} />
                {/* Version 2.2 (canvas W1 B): a small letter when someone else in the household logged it. */}
                {isLinked && !!rawManual?.addedBy && rawManual.addedBy !== username && (
                  <View style={[styles.whoBadge, { backgroundColor: colors.navy3 }]} accessibilityLabel={`Logged by ${rawManual.addedBy}`}>
                    <Text style={[styles.whoText, { color: colors.indigo ?? colors.inkDim }]}>{rawManual.addedBy.charAt(0).toUpperCase()}</Text>
                  </View>
                )}
              </View>
              <View style={styles.txnMain}>
                <Text style={styles.txnLabel} numberOfLines={1}>{t.label}</Text>
                <Text style={styles.txnSub} numberOfLines={1}>
                  {[t.category, rawManual ? accountLabel(model, rawManual.paymentMethod) : SOURCE_LABELS[t.source]].filter(Boolean).join(' · ')}
                  {isRefundPending ? ' · Refund pending' : ''}
                  {isRefundReceived ? ' · Refunded' : ''}
                </Text>
              </View>
              <Text style={[styles.txnAmount, { color: amountColor(t.direction, colors) }]}>
                {t.direction === 'in' ? '+' : t.direction === 'saving' ? '' : '−'}{formatPeso(t.amount)}
              </Text>
            </TouchableOpacity>
            </SwipeableRow>
          );
        })}
        </View>
        </View>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, colors, arrivedTxn, isLinked, username, manualById]);
  // Speed (Cath, 2026-11-06): a day's rows are kept until something they show changes, so saving
  // one transaction doesn't redraw the whole list. A new look or setting draws them all again.
  const swipeOn = Boolean(model?.settings.swipeToDeleteEnabled);
  const drawnDays = useMemo(() => new Map<string, { sig: string; rows: React.ReactNode }>(), [colors, isLinked, username, swipeOn]);
  const renderDay = useCallback((day: (typeof days)[number]) => {
    if (!model) return null;
    const sig = daySignature(day as any, {
      manual: (rawId) => manualById.get(rawId),
      account: (pm) => accountLabel(model, pm as any) ?? '',
      arrived: arrivedTxn,
      heading: dayHeading(day.date),
    });
    const kept = drawnDays.get(day.date);
    if (kept && kept.sig === sig) return kept.rows;
    const rows = drawDay(day);
    drawnDays.set(day.date, { sig, rows });
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawDay, drawnDays]);
  // The days already drawn are handed over as they are when the next batch joins them.
  const drawnNow = useMemo(() => new Map<(typeof days)[number], React.ReactNode>(), [renderDay, days]);
  const listBlock = useMemo(() => {
    // The form on its own (Edit on a transaction's page, + on Home) never shows the list.
    if (!model || formOnly) return null;
    return (
      <>
        {days.slice(0, daysShown).map((day) => {
          let rows = drawnNow.get(day);
          if (rows === undefined) drawnNow.set(day, (rows = renderDay(day)));
          return rows;
        })}
      </>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, daysShown, renderDay, drawnNow, formOnly]);

  if (!model) {
    return (
      <SafeAreaView style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  function resetForm() {
    setLabelInput('');
    setCategoryInput('');
    setAmountInput('');
    setDateInput(todayISO());
    setTakeOffInput(false);
    setDirectionInput('out');
    setIncomeKindInput(null);
    setIncomeSourceIdInput(null);
    setRefundTrackingEnabled(false);
    setRefundAmountInput('');
    setReceiptPhoto(null);
    setPersonInput('');
    setNotesInput('');
    setTagsInput('');
    setPaymentMethodInput(undefined);
    setInstallmentsInput(0);
    setErrorMsg('');
    setBorrowedOn(false);
    setBorrowedKind('debt');
    setPayBackInput('');
    setResumed(false);
  }

  // ---- What was typed is kept unless you tap Cancel or Add (Cath, 2026-11-13) ----
  const DRAFT = 'txn';
  function restoreDraft(keepDate: boolean) {
    drafts.load(DRAFT).then((d) => {
      if (!d) return;
      trace('draft', 'restored', { form: DRAFT });
      if (typeof d.label === 'string') setLabelInput(d.label);
      if (typeof d.category === 'string') setCategoryInput(d.category);
      if (typeof d.amount === 'number') setAmountInput(d.amount);
      if (!keepDate && typeof d.date === 'string' && d.date) setDateInput(d.date);
      if (d.direction === 'in' || d.direction === 'out') setDirectionInput(d.direction);
      if (typeof d.incomeKind === 'string' && d.incomeKind !== 'salary') setIncomeKindInput(d.incomeKind as IncomeKind);
      if (typeof d.notes === 'string') setNotesInput(d.notes);
      if (typeof d.tags === 'string') setTagsInput(d.tags);
      if (typeof d.person === 'string') setPersonInput(d.person);
      const pm = d.account as PaymentMethod | undefined;
      const m = getModel() ?? model;
      if (pm && m?.balanceAccounts[pm.type]?.some((a) => a.id === pm.accountId)) setPaymentMethodInput(pm);
      if (d.borrowedOn === 'yes') setBorrowedOn(true);
      if (d.borrowedKind === 'loan' || d.borrowedKind === 'debt') setBorrowedKind(d.borrowedKind);
      if (typeof d.payBack === 'string') setPayBackInput(d.payBack);
      animateNextLayout(); setResumed(true);
    });
  }
  function dismissKeep() {
    // Only something you typed is worth keeping (the date and the switch always have a value).
    const typed = labelInput.trim() !== '' || amountInput !== '' || notesInput.trim() !== '' || tagsInput.trim() !== '' || borrowedOn;
    if (!editingId && !savedOnceRef.current) {
      if (typed) drafts.save(DRAFT, draftValues.current);
      else drafts.clear(DRAFT);
    }
    closeModal();
  }
  function cancelDiscard() {
    if (!editingId) drafts.clear(DRAFT);
    trace('draft', 'cancel', { form: DRAFT });
    closeModal();
  }
  function startOver() {
    drafts.clear(DRAFT);
    const date = dateInput;
    resetForm();
    if (formOnly) setDateInput(date);
    trace('draft', 'start over', { form: DRAFT });
  }

  function openAddModal() {
    savedOnceRef.current = false;
    onFormOpened?.();
    setMoreOpen(false);
    setRuleFilled(false);
    setPastGuessed(false);
    setCatOpen(false);
    setEditingId(null);
    resetForm();
    setModalOpen(true);
  }

  function openEditModal(t: TransactionEntry) {
    savedOnceRef.current = false;
    if (t.source !== 'manual' || !t.rawId) return;
    const raw = (model?.manualTransactions || []).find((m) => m.id === t.rawId);
    if (!raw) return;
    setEditingId(raw.id);
    setRuleFilled(false);
    setPastGuessed(false);
    setCatOpen(false);
    setMoreOpen(!!(raw.tags?.length || raw.receiptPhoto || (raw.owner && raw.owner !== 'shared')));
    setLabelInput(raw.label || '');
    setCategoryInput(raw.category || '');
    setPersonInput(personName(model?.people || [], raw.owner || ''));
    setNotesInput(raw.notes || '');
    setTagsInput((raw.tags || []).join(', '));
    setAmountInput(typeof raw.amount === 'number' ? raw.amount : '');
    setDateInput(raw.date || todayISO());
    setDirectionInput((raw.direction as 'out' | 'in' | 'saving') || 'out');
    setIncomeKindInput(raw.incomeKind ?? null);
    setIncomeSourceIdInput(null);
    // Paid from a wallet in another currency: what was typed then.
    if (typeof raw.foreignAmount === 'number' && foreignWallet(raw.paymentMethod)) setAmountInput(raw.foreignAmount);
    setRefundTrackingEnabled(typeof raw.refundExpectedAmount === 'number' && !raw.refundTransactionId);
    setRefundAmountInput(typeof raw.refundExpectedAmount === 'number' ? raw.refundExpectedAmount : '');
    setReceiptPhoto(raw.receiptPhoto || null);
    setPaymentMethodInput(raw.paymentMethod);
    setInstallmentsInput(raw.installments ?? 0);
    setErrorMsg('');
    setModalOpen(true);
  }

  // Cath, 2026-11-13 (fx.ts): the wallet in another currency this is paid from or into, if it is one.
  function foreignWallet(pm: PaymentMethod | undefined) {
    const m = getModel() ?? model;
    const a = pm && m ? m.balanceAccounts[pm.type]?.find((x) => x.id === pm.accountId) : undefined;
    return a && isForeign(a) ? a : undefined;
  }

  async function saveBorrowed() {
    if (!model) return;
    setErrorMsg('');
    if (amountInput === '' || amountInput <= 0) return fieldErrors.show('amount', 'How much did you borrow?');
    if (!labelInput.trim()) return fieldErrors.show('label', 'Who lent it to you?');
    if (!paymentMethodInput?.accountId) return fieldErrors.show('account', 'Choose which account this goes into.');
    const wallet = foreignWallet(paymentMethodInput);
    const pesos = wallet ? pesoFor(amountInput, wallet.fxRate as number) : amountInput;
    const day = dateInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return fieldErrors.show('date', 'Pick a date.');
    if (savingNowRef.current) return;
    savingNowRef.current = true;
    setSaving(true);
    trace('borrowed', 'saving', { kind: borrowedKind });
    try {
      const out = addBorrowed(getModel() ?? model, { kind: borrowedKind, amount: pesos, from: labelInput, account: paymentMethodInput, date: day, payBackBy: payBackInput || undefined });
      await saveModel(takeOffInput && isBackDated(out.model, day) ? takeOffForTxn(out.model, out.txnId) : out.model);
      savedOnceRef.current = true;
      drafts.clear(DRAFT);
      trace('borrowed', 'saved', { kind: borrowedKind, refId: out.refId });
      showLeafTick(borrowedKind === 'loan' ? 'Added to Loans' : 'Added to Debts');
      closeModal();
      onAdded?.();
    } catch (e) {
      trace('borrowed', 'save failed');
      setErrorMsg(notSaved('this'));
    } finally {
      savingNowRef.current = false;
      setSaving(false);
    }
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setErrorMsg('');
    onFormClosed?.();
  }

  // ---- Categorization Rules auto-fill ----
  // Only fills the category in when it's still empty, so this never overwrites a category
  // the person already typed by hand. Amount-based rules need the amount too, so both the
  // label and amount fields trigger this — each reading whatever's currently in the other.
  // H-46: a category guessed earlier (not picked by you) is guessed again as you type.
  function applyGuess(label: string, amt: number) {
    if (!model) return;
    const mine = categoryInput.trim() && !ruleFilled && !pastGuessed;
    if (mine) return;
    const g = guessCategory(model, label, amt);
    if (g) {
      setCategoryInput(g.category);
      setRuleFilled(g.from === 'rule');
      setPastGuessed(g.from === 'past');
    } else if (ruleFilled || pastGuessed) {
      setCategoryInput('');
      setRuleFilled(false);
      setPastGuessed(false);
    }
  }
  function handleLabelChange(text: string) {
    setLabelInput(text);
    applyGuess(text, typeof amountInput === 'number' ? amountInput : NaN);
  }

  function handleAmountChange(val: number | '') {
    setAmountInput(val);
    applyGuess(labelInput, val === '' ? NaN : val);
  }
  function pickCategory(c: string) {
    setCategoryInput(c);
    setRuleFilled(false);
    setPastGuessed(false);
  }

  async function handlePickReceipt() {
    setAutoLockSuppressed(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Permission needed',
          'Allow photo library access in your phone settings to attach a receipt.'
        );
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        quality: 1,
      });
      if (result.canceled || !result.assets || !result.assets[0]) return;
      const asset = result.assets[0];
      // Shrunk before it's kept: a full-size photo could stop the household from syncing.
      try {
        setReceiptPhoto(await makeReceiptDataUri(asset.uri, asset.width));
      } catch (e: any) {
        Alert.alert("Couldn't add that photo", friendlyError(e, 'Try picking a different one.'));
      }
    } finally {
      setAutoLockSuppressed(false);
    }
  }

  function handleRemoveReceipt() {
    setReceiptPhoto(null);
  }

  // Money in › Salary: logs a payday on the chosen Income source (the same as logging
  // it on the Income page), into the chosen account.
  // No salary set up yet: go and add one, then come back to this form with it picked.
  // Cath, 2026-10-23: + with no account yet goes to adding an account first; once it's
  // added, you're back here with it picked (and the day from the calendar kept).
  function hasAnyAccount(): boolean {
    const m = getModel() ?? model;
    const b = m?.balanceAccounts;
    return !!b && (b.cash.length > 0 || b.debit.length > 0 || b.credit.length > 0);
  }
  function openNewTransaction(day?: string) {
    const date = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
    if (!hasAnyAccount()) {
      startAccountHandoff((account) => {
        openAddModal();
        setPaymentMethodInput(account);
        if (date) setDateInput(date);
      });
      // (From the calendar's "what to add" sheet: it closes now, not over Accounts.)
      finishSheetHandoff();
      (navigation as any).navigate('Accounts', { addNonce: Date.now() });
      return;
    }
    openAddModal();
    if (date) setDateInput(date);
    restoreDraft(!!date);
  }

  function goAddSalary() {
    const keepAmount = amountInput;
    const keepAccount = paymentMethodInput;
    const keepDate = dateInput;
    startSalaryHandoff((sourceId) => {
      openAddModal();
      setDirectionInput('in');
      setIncomeKindInput('salary');
      setIncomeSourceIdInput(sourceId);
      setDateInput(keepDate);
      const src = (getModel()?.income || []).find((x) => x.id === sourceId);
      setAmountInput(keepAmount !== '' ? keepAmount : typeof src?.expectedAmount === 'number' ? src.expectedAmount : '');
      setPaymentMethodInput(keepAccount ?? src?.depositTo);
    });
    closeModal();
    (navigation as any).navigate('Income', { openAddNonce: Date.now() });
  }

  async function saveSalary() {
    if (savedOnceRef.current) return;
    if (!model) return;
    const source = (model.income || []).find((s) => s.id === incomeSourceIdInput);
    setErrorMsg('');
    if (!(model.income || []).length) {
      fieldErrors.show('salary', 'Add your salary first. Tap "Add a salary" above.');
      return;
    }
    if (!source) {
      fieldErrors.show('salary', 'Pick which salary this is.');
      return;
    }
    if (amountInput === '' || amountInput <= 0) {
      fieldErrors.show('amount', 'How much was it?');
      return;
    }
    const trimmedDate = dateInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
      fieldErrors.show('date', 'Pick a date.');
      return;
    }
    const acctProblem = accountProblem(model, 'in', amountInput, paymentMethodInput);
    if (acctProblem) {
      fieldErrors.show('account', acctProblem);
      return;
    }
    const entry = { id: makeId('paylog'), date: trimmedDate, amount: amountInput, paymentMethod: paymentMethodInput, createdAt: Date.now() };
    const updated: HouseholdModel = {
      ...model,
      income: (model.income || []).map((s) => (s.id === source.id ? { ...s, paymentLog: [entry, ...(s.paymentLog || [])] } : s)),
    };
    if (savingNowRef.current) return;
    savingNowRef.current = true;
    setSaving(true);
    try {
      await saveModel(updated);
      savedOnceRef.current = true;
      showLeafTick('Added');
      closeModal();
      onAdded?.();
    } catch (e) {
      setErrorMsg(notSaved('this transaction'));
    } finally {
      savingNowRef.current = false;
      setSaving(false);
    }
  }

  async function handleSave() {
    if (savedOnceRef.current) return;
    if (!model) return;
    if (!editingId && borrowedOn) return saveBorrowed();
    if (!editingId && directionInput === 'in' && incomeKindInput === 'salary') return saveSalary();
    // Extra income with no description gets the kind's name (e.g. "Bonus").
    const extraKind = directionInput === 'in' && incomeKindInput && incomeKindInput !== 'salary' ? incomeKindInput : undefined;
    const trimmedLabel = labelInput.trim() || (extraKind ? incomeKindLabel(extraKind) : '');
    setErrorMsg('');
    // Checked top to bottom, the same order as the form.
    if (amountInput === '' || amountInput <= 0) {
      fieldErrors.show('amount', 'How much was it?');
      return;
    }
    if (!trimmedLabel) {
      fieldErrors.show('label', 'What was it for?');
      return;
    }
    // A wallet in another currency: typed in its currency, saved in pesos at its rate.
    const wallet = foreignWallet(paymentMethodInput);
    const parsedAmount = wallet ? pesoFor(amountInput, wallet.fxRate as number) : amountInput;
    const foreignFields = wallet ? { foreignAmount: amountInput, foreignCurrency: wallet.currency as string } : null;
    const acctProblem = accountProblem(model, directionInput, parsedAmount, paymentMethodInput, editingId);
    if (acctProblem) {
      fieldErrors.show('account', acctProblem);
      return;
    }
    const trimmedDate = dateInput.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
      fieldErrors.show('date', 'Pick a date.');
      return;
    }

    const refundAmountToSave =
      directionInput === 'out' && refundTrackingEnabled && typeof refundAmountInput === 'number' && refundAmountInput > 0
        ? refundAmountInput
        : undefined;
    // Version 2.1 (Cath): a refund is the full amount or part of it, never more.
    if (directionInput === 'out' && refundTrackingEnabled && !alreadyRefunded) {
      if (refundAmountToSave === undefined) {
        fieldErrors.show('refund', 'How much are you getting back?');
        return;
      }
      if (refundAmountToSave > parsedAmount) {
        fieldErrors.show('refund', `A refund can't be more than the ${formatPeso(parsedAmount)} paid.`);
        return;
      }
    }

    // Only a credit card purchase can be split into payments.
    const installmentsToSave = directionInput === 'out' && paymentMethodInput?.type === 'credit' && installmentsInput > 1 ? installmentsInput : undefined;
    const { people: peopleWithPerson, personId } = findOrCreatePerson(model.people, personInput);
    const parsedTags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const updated: HouseholdModel = {
      ...model,
      people: peopleWithPerson,
      manualTransactions: [...(model.manualTransactions || [])],
    };

    if (editingId) {
      updated.manualTransactions = updated.manualTransactions.map((t) => {
        if (t.id !== editingId) return t;
          const next: ManualTransaction = {
            ...t,
            date: trimmedDate,
            label: trimmedLabel,
            amount: parsedAmount,
            direction: directionInput,
            owner: personId || 'shared',
            category: categoryInput.trim() || (extraKind && extraKind !== 'other' ? incomeKindLabel(extraKind) : ''),
            notes: notesInput.trim(),
            tags: parsedTags.length > 0 ? parsedTags : undefined,
            paymentMethod: paymentMethodInput,
          };
        if (extraKind) next.incomeKind = extraKind;
        else delete next.incomeKind;
        if (foreignFields) Object.assign(next, foreignFields);
        else {
          delete next.foreignAmount;
          delete next.foreignCurrency;
        }
        if (installmentsToSave) next.installments = installmentsToSave;
        else delete next.installments;
        // Saving an edit counts as checking it.
        delete next.needsReview;
        delete next.reviewWhy;
        if (receiptPhoto) {
          next.receiptPhoto = receiptPhoto;
        } else {
          delete next.receiptPhoto;
        }
        if (directionInput === 'out' && !t.refundTransactionId) {
          if (refundAmountToSave !== undefined) {
            next.refundExpectedAmount = refundAmountToSave;
          } else {
            delete next.refundExpectedAmount;
          }
        } else if (directionInput !== 'out' && !t.refundTransactionId) {
          // H-16 (2026-10-22): only money out can be waiting for a refund. Switched to Money
          // in (or Saved) before the refund came: it no longer waits for one.
          delete next.refundExpectedAmount;
        }
        return next;
      });
    } else {
        const newTxn: ManualTransaction = {
          id: makeId('txn'),
          date: trimmedDate,
          label: trimmedLabel,
          amount: parsedAmount,
          direction: directionInput,
          owner: personId || 'shared',
          category: categoryInput.trim() || (extraKind && extraKind !== 'other' ? incomeKindLabel(extraKind) : ''),
          notes: notesInput.trim(),
          ...(extraKind ? { incomeKind: extraKind, createdAt: Date.now() } : {}),
          ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
          paymentMethod: paymentMethodInput,
          ...(foreignFields ?? {}),
          ...(receiptPhoto ? { receiptPhoto } : {}),
          ...(refundAmountToSave !== undefined ? { refundExpectedAmount: refundAmountToSave } : {}),
          ...(installmentsToSave ? { installments: installmentsToSave } : {}),
          ...(ruleFilled && categoryInput.trim() ? { needsReview: true, reviewWhy: 'Filled in by your rule' } : {}),
        };
      updated.manualTransactions = [...updated.manualTransactions, newTxn];
      if (takeOffInput && paymentMethodInput && isBackDated(model, trimmedDate)) Object.assign(updated, takeOffForTxn(updated, newTxn.id));
    }
    if (editingId) Object.assign(updated, syncBorrowed(reapplyForEdit(model, updated, editingId), editingId));

    if (savingNowRef.current) return;
    savingNowRef.current = true;
    setSaving(true);
    try {
      const wasNew = !editingId;
      await saveModel(updated);
      savedOnceRef.current = true;
      if (!editingId) drafts.clear(DRAFT);
      showLeafTick(editingId ? 'Saved' : 'Added');
      closeModal();
      if (wasNew) onAdded?.();
    } catch (e) {
      setErrorMsg(notSaved('this transaction'));
    } finally {
      savingNowRef.current = false;
      setSaving(false);
    }
  }

  async function performDelete() {
    // H-21 (2026-10-22): the newest data, not the data from when the pop-up opened.
    const current = getModel() ?? model;
    if (!editingId || !current) return;
    // One shared delete (H-17: also puts an expense back to "refund pending" when its
    // refund entry is the one deleted).
    const updated: HouseholdModel = deleteManualTxn(current, editingId);
    setSaving(true);
    try {
      await saveModel(updated);
      closeModal();
    } catch (e) {
      setErrorMsg(notSaved('this transaction'));
    } finally {
      setSaving(false);
    }
  }

  // H-78: deleting a Borrowed transaction says what happens to its loan or debt.
  const deleteNote = (id: string | null) => [model && id ? borrowedDeleteNote(model, id) : '', 'This cannot be undone.'].filter(Boolean).join(' ');
  function handleDelete() {
    Alert.alert(
      'Delete this transaction?',
      deleteNote(editingId),
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: performDelete },
      ]
    );
  }

  async function performDeleteTxnById(id: string) {
    // H-21 (2026-10-22): the newest data, not the data from when the pop-up opened.
    const current = getModel() ?? model;
    if (!current) return;
    const updated: HouseholdModel = deleteManualTxn(current, id);
    setSaving(true);
    try {
      await saveModel(updated);
    } catch (e) {
      Alert.alert(...alertNotDeleted('this transaction'));
    } finally {
      setSaving(false);
    }
  }

  swipeDeleteRef.current = (rawId: string) => handleSwipeDelete(rawId);
  function handleSwipeDelete(rawId: string) {
    Alert.alert(
      'Delete this transaction?',
      deleteNote(rawId),
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => performDeleteTxnById(rawId) },
      ]
    );
  }

  // Marks a pending refund as received: creates a real, linked "money in" transaction for the
  // amount expected back, and stamps refundTransactionId on the original expense so we know
  // it's been resolved. Mirrors reconcileTravelChecklistTransactions / reconcileEventTransaction.

  // Undoes a "marked received" refund: removes the linked income transaction it created, and
  // clears refundTransactionId so it goes back to showing as Pending.

  return (
    <SafeAreaView style={styles.container}>
      {!formOnly && (
      <PullToRefreshScrollView contentContainerStyle={styles.scrollContent} refreshControl={pullToSearch}>
        {/* Redesign: filter chips (month, newest/oldest, category) */}
        <View style={styles.filterRow}>
          <TouchableOpacity
            testID="transactions-month-filter"
            style={[styles.filterChip, monthFilter !== 'all' && styles.filterChipOn]}
            onPress={() => setMonthSheetOpen(true)}
            accessibilityRole="button"
          >
            <GradientFill match={[styles.filterChip, monthFilter !== 'all' && styles.filterChipOn]} />
            <Text style={[styles.filterChipText, monthFilter !== 'all' && styles.filterChipTextOn]}>
              {monthFilter === 'all' ? 'All time' : formatTxMonthLabel(monthFilter)}
            </Text>
            <Ionicons name="chevron-down" size={14} color={monthFilter !== 'all' ? colors.gold : colors.inkDim} />
          </TouchableOpacity>
          <TouchableOpacity
            testID="transactions-sort"
            style={styles.filterChip}
            onPress={() => setSortOrder(sortOrder === 'newest' ? 'oldest' : 'newest')}
            accessibilityRole="button"
            accessibilityLabel={`Sorted ${sortOrder} first. Tap to switch.`}
          >
            <GradientFill match={styles.filterChip} />
            <Text style={styles.filterChipText}>{sortOrder === 'newest' ? 'Newest' : 'Oldest'}</Text>
            <Ionicons name="swap-vertical" size={14} color={colors.inkDim} />
          </TouchableOpacity>
          {accountFilter && (
            <TouchableOpacity
              style={[styles.filterChip, styles.filterChipOn]}
              onPress={() => setAccountFilter(null)}
              accessibilityRole="button"
              accessibilityLabel={`Showing ${accountFilter.name} only. Tap to clear.`}
            >
              <GradientFill match={[styles.filterChip, styles.filterChipOn]} />
              <Text style={[styles.filterChipText, styles.filterChipTextOn]}>{accountFilter.name}</Text>
              <Ionicons name="close-circle" size={15} color={colors.gold} />
            </TouchableOpacity>
          )}
          {categoryFilter && (
            <TouchableOpacity
              style={[styles.filterChip, styles.filterChipOn]}
              onPress={() => setCategoryFilter(null)}
              accessibilityRole="button"
              accessibilityLabel={`Showing ${categoryFilter} only. Tap to clear.`}
            >
              <GradientFill match={[styles.filterChip, styles.filterChipOn]} />
              <Text style={[styles.filterChipText, styles.filterChipTextOn]}>{categoryFilter}</Text>
              <Ionicons name="close-circle" size={15} color={colors.gold} />
            </TouchableOpacity>
          )}
        </View>

        {/* Redesign: "To review" card (spending whose category wasn't picked by hand). */}
        {reviewN > 0 && (
          <TouchableOpacity
            testID="transactions-review"
            style={[styles.group, styles.reviewCard]}
            onPress={() => (navigation as any).navigate('Review')}
            accessibilityRole="button"
          >
            <GradientFill match={[styles.group, styles.reviewCard]} />
            <View style={[styles.tile, { backgroundColor: colors.accentTint }]}>
              <GradientFill match={[styles.tile, { backgroundColor: colors.accentTint }]} />
              <Ionicons name="checkmark-done-outline" size={17} color={colors.gold} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.txnLabel}>To review</Text>
              <Text style={styles.txnSub}>
                {reviewN} {reviewN === 1 ? 'needs' : 'need'} a quick look
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.inkFaint} />
          </TouchableOpacity>
        )}

        {/* Redesign: In / Out summary (just totals; Income is reached from Accounts). */}
        <View style={[styles.group, styles.summary]}>
          <GradientFill match={[styles.group, styles.summary]} />
          <View style={styles.summaryCell} accessible accessibilityLabel={`Money in, ${formatPeso(totals.totalIn)}`}>
            <Text style={styles.summaryLabel}>In</Text>
            <Text style={[styles.summaryAmount, { color: toneUnlessZero(totals.totalIn, colors.positive, colors) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>+{formatPeso(totals.totalIn)}</Text>
          </View>
          <View style={[styles.summaryCell, styles.summaryDivider]}>
            <Text style={styles.summaryLabel}>Out</Text>
            <Text style={[styles.summaryAmount, { color: redUnlessZero(totals.totalOut, colors) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{isZeroAmount(totals.totalOut) ? '' : '−'}{formatPeso(totals.totalOut)}</Text>
          </View>
        </View>

        <BottomSheet visible={monthSheetOpen} onClose={() => setMonthSheetOpen(false)} title="Filter by month">
          <TouchableOpacity
            onPress={() => {
              hapticSelection();
              setMonthFilter('all');
              setMonthSheetOpen(false);
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: 14,
              borderBottomWidth: 1,
              borderBottomColor: colors.navy4,
            }}
          >
            <Text style={{ fontSize: 15, color: colors.ink }}>All time</Text>
            {monthFilter === 'all' && <Ionicons name="checkmark" size={20} color={colors.gold} />}
          </TouchableOpacity>
          {monthOptions.map((ym) => (
            <TouchableOpacity
              key={ym}
              onPress={() => {
                hapticSelection();
                setMonthFilter(ym);
                setMonthSheetOpen(false);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: colors.navy4,
              }}
            >
              <Text style={{ fontSize: 15, color: colors.ink }}>{formatTxMonthLabel(ym)}</Text>
              {monthFilter === ym && <Ionicons name="checkmark" size={20} color={colors.gold} />}
            </TouchableOpacity>
          ))}
        </BottomSheet>

        {listed.length === 0 && (
          <Text style={styles.emptyText}>Nothing recorded yet.</Text>
        )}

        {listBlock}

        {/* Redesign: adding is done with the floating + button; importing a spreadsheet
            moved to Settings › Backup & Data. */}
      </PullToRefreshScrollView>
      )}

      <CsvImportModal visible={csvModalOpen} onClose={() => setCsvModalOpen(false)} />

      {/* Redesign: the quick "New transaction" sheet from the Finance Flow mockup:
          Cancel / title / Add bar, Money out-in switch, big amount, then Description,
          Category, Note, Account, Date and Expecting a refund. Less-used fields
          (Belongs to, Tags, Receipt) sit under "More details". */}
      <BottomSheet
        visible={modalOpen}
        onClose={dismissKeep}
        header={
          <View style={styles.sheetBar}>
            <TouchableOpacity onPress={cancelDiscard} testID="txn-cancel" accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={styles.sheetBarBtn}>Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.sheetBarTitle}>{editingId ? 'Edit transaction' : 'New transaction'}</Text>
            <TouchableOpacity testID="txn-save" onPress={handleSave} disabled={saving} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              {saving ? <ActivityIndicator color={colors.gold} /> : <Text style={[styles.sheetBarBtn, { fontWeight: '700' }]}>{editingId ? 'Save' : 'Add'}</Text>}
            </TouchableOpacity>
          </View>
        }
      >
        {resumed && !editingId && (
          <View style={[styles.resumed, { backgroundColor: colors.okBg }]} testID="draft-banner">
            <Text style={styles.resumedText}>Picked up where you left off</Text>
            <TouchableOpacity onPress={startOver} accessibilityRole="button" testID="draft-start-over" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Text style={[styles.resumedText, { color: colors.gold, fontWeight: '700' }]}>Start over</Text>
            </TouchableOpacity>
          </View>
        )}
        <SegmentedControl<'out' | 'in' | 'saving' | 'borrowed'>
          accessibilityLabel="Direction"
          options={[
            ...(!sideLocked || directionInput === 'out' ? [{ id: 'out' as const, label: 'Money out', testID: 'txn-dir-out' }] : []),
            ...(!sideLocked || directionInput === 'in' ? [{ id: 'in' as const, label: 'Money in', testID: 'txn-dir-in' }] : []),
            ...(!editingId ? [{ id: 'borrowed' as const, label: 'Borrowed', testID: 'txn-dir-borrowed' }] : []),
            ...(directionInput === 'saving' ? [{ id: 'saving' as const, label: 'Saved' }] : []),
          ]}
          value={dirPick ?? (borrowedOn ? 'borrowed' : directionInput)}
          onChange={(v) => {
            if (dirPick) return;
            setDirPick(v);
            dipFormFields('direction', () => {
              setBorrowedOn(v === 'borrowed');
              setDirectionInput(v === 'borrowed' ? 'in' : v);
              setDirPick(null);
              if (v === 'borrowed') trace('borrowed', 'picked');
            });
          }}
        />
        {sideLocked && (
          <Text style={[styles.formFooter, { textAlign: 'center' }]}>{directionInput === 'out' ? 'Lent' : 'Borrowed'} and already paid on, so it stays {directionInput === 'out' ? 'money you lent' : 'money you borrowed'}.</Text>
        )}

        <Guided {...fieldErrors.props('amount')} focusRef={amountRef} inset={false} radius={22}>
          {/* Cath, 2026-10-23: every field says if it's required (*) or optional. */}
          <MarkedLabel text="Amount" mark="required" style={[styles.amountLabel, fieldErrors.field === 'amount' && { color: colors.error, fontWeight: '700' }]} />
          <AmountInput
            autoFocus={!editingId}
            centered
            focusRef={amountRef}
            style={styles.bigAmountWrap}
            inputStyle={[styles.bigAmountInput, { color: fieldErrors.field === 'amount' ? colors.error : amountColor(directionInput, colors) }]}
            value={amountInput}
            onChangeAmount={handleAmountChange}
            prefix={walletNow ? currencySymbol(walletNow.currency) : undefined}
          />
        </Guided>
        <FormSwapFade channels={['direction']} swapKey={`txn-${borrowedOn ? 'borrowed' : directionInput}`}>
        {walletNow && (
          <Text style={[styles.formFooter, { textAlign: 'center' }]} testID="txn-foreign-note">
            {typeof amountInput === 'number' && amountInput > 0 ? `About ${formatPeso(pesoFor(amountInput, walletNow.fxRate as number))} at your rate. ` : ''}Typed in {walletNow.currency}, because {walletNow.name} is in {walletNow.currency}.
          </Text>
        )}
        {borrowedOn && (
          <>
            <SegmentedControl<'loan' | 'debt'>
              accessibilityLabel="Pay it back as"
              options={[{ id: 'debt', label: 'Debt', testID: 'txn-borrowed-debt' }, { id: 'loan', label: 'Loan', testID: 'txn-borrowed-loan' }]}
              value={borrowedKind}
              onChange={setBorrowedKind}
            />
            <Text style={[styles.formFooter, { textAlign: 'center' }]}>
              {borrowedKind === 'loan' ? 'Added to To-Pay › Loans. Set its payments there when you know them.' : 'Added to To-Pay › Debts, to pay when it is due.'} Borrowed money is not income.
            </Text>
          </>
        )}
        {/* Voice entry (mockup V, Cath 2026-10-30). */}

        {/* Trip items and savings have their own places, so they aren't counted twice. */}
        {directionInput === 'out' && !editingId && !walletNow && (
          <Text style={[styles.formFooter, { textAlign: 'center' }]}>Paid for something on a trip checklist? Tick it on Travel instead. Adding to savings? Do it from the pot's page.</Text>
        )}

        {directionInput === 'in' && !borrowedOn && (
          <>
            <MarkedLabel text="What is it?" mark="optional" style={styles.inputLabel} />
            <View style={styles.chipRow}>
              {INCOME_KINDS.filter((k) => k.id !== 'salary' || !editingId).map((k) => {
                const on = incomeKindInput === k.id;
                return (
                  <TouchableOpacity
                    key={k.id}
                    testID={`txn-kind-${k.id}`}
                    style={[styles.chip, on && { backgroundColor: colors.accentTint }]}
                    onPress={() => {
                      // Cath, 2026-10-23: Salary with none set up goes straight to adding one
                      // (then back here with it picked), instead of showing a note first.
                      if (k.id === 'salary' && !on && !editingId && (model.income || []).length === 0) {
                        goAddSalary();
                        return;
                      }
                      setIncomeKindInput(on ? null : k.id);
                      setErrorMsg('');
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && { color: colors.gold }]}>{k.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {incomeKindInput === 'salary' && !editingId && (
              (model.income || []).length === 0 ? (
                // Version 2.2 (Cath): a red note straight away (and again on Add), with a
                // button that takes you to the next step instead of a list of steps.
                <Guided {...fieldErrors.props('salary')} inset={false} radius={12}>
                  <View style={[styles.salaryNeeded, { backgroundColor: colors.errorBg }]}>
                    <Ionicons name="alert-circle-outline" size={20} color={colors.negative} style={{ marginTop: 1 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.salaryNeededTitle, { color: colors.negative }]}>No salary set up yet</Text>
                      <Text style={[styles.salaryNeededBody, { color: colors.negative }]}>
                        Add it once (how much and when it comes in). You'll come right back here to log this payday.
                      </Text>
                      <TouchableOpacity
                        testID="txn-add-salary-first"
                        onPress={goAddSalary}
                        accessibilityRole="button"
                        style={[styles.salaryNeededBtn, { backgroundColor: colors.buttonFill }]}
                      >
                        <Text style={[styles.salaryNeededBtnText, { color: colors.onButton }]}>Add a salary</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </Guided>
              ) : (
                <Guided {...fieldErrors.props('salary')} inset={false} radius={12}>
                  <MarkedLabel text="Which salary?" mark="required" style={[styles.inputLabel, fieldErrors.field === 'salary' && { color: colors.error, fontWeight: '700' }]} />
                  <View style={styles.chipRow}>
                    {(model.income || []).map((src) => {
                      const on = incomeSourceIdInput === src.id;
                      const who = personName(model.people || [], src.personId);
                      return (
                        <TouchableOpacity
                          key={src.id}
                          style={[styles.chip, on && { backgroundColor: colors.accentTint }]}
                          onPress={() => {
                            setIncomeSourceIdInput(src.id);
                            setErrorMsg('');
                            if (amountInput === '' && typeof src.expectedAmount === 'number') setAmountInput(src.expectedAmount);
                            if (!paymentMethodInput && src.depositTo) setPaymentMethodInput(src.depositTo);
                          }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                        >
                          <Text style={[styles.chipText, on && { color: colors.gold }]}>{src.sourceName || src.category || 'Salary'}{who ? ` · ${who}` : ''}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <Text style={styles.formFooter}>This logs the payday on the Income page, so it replaces the expected one instead of counting twice.</Text>
                </Guided>
              )
            )}
          </>
        )}

        {!salaryEntry && (
        <View style={styles.formGroup}>
          <Guided {...fieldErrors.props('label')} focusRef={labelRef}>
          <View style={styles.formRow}>
            {/* Money in with a kind picked (Bonus...) is named after the kind if left empty. */}
            <MarkedLabel text={borrowedOn ? 'From whom' : 'Description'} mark={!borrowedOn && directionInput === 'in' && incomeKindInput && incomeKindInput !== 'salary' ? 'optional' : 'required'} style={[styles.formLabel, fieldErrors.field === 'label' && { color: colors.error, fontWeight: '700' }]} />
            <TextInput
              ref={labelRef}
              testID="txn-label-input"
              style={styles.formInput}
              placeholder={borrowedOn ? 'e.g. Ate Joy' : 'e.g. SM Hypermarket'}
              placeholderTextColor={colors.inkFaint}
              value={labelInput}
              onChangeText={handleLabelChange}
            />
          </View>
          </Guided>
          {/* H-46 (Cath, 2026-10-29, canvas E2): a real dropdown, guessed for you ("Suggested"). */}
          {!borrowedOn && <View style={styles.formRowLine}>
            <PickerRow
              mark="optional"
              label="Category"
              value={categoryInput || 'Choose'}
              tag={(ruleFilled || pastGuessed) && categoryInput ? 'Suggested' : undefined}
              open={catOpen}
              onToggle={() => setCatOpen((o) => !o)}
              testID="txn-category-row"
            >
              <Choices
                options={(() => {
                  const list = model ? categoryOptions(model) : [];
                  if (categoryInput && !list.includes(categoryInput)) list.unshift(categoryInput);
                  return list.map((c) => ({ id: c, label: c, tag: c === categoryInput && (ruleFilled || pastGuessed) ? 'Suggested' : undefined }));
                })()}
                value={categoryInput}
                onChange={pickCategory}
              />
              <OwnChoiceField options={model ? categoryOptions(model) : []} value={categoryInput} onChange={pickCategory} placeholder="e.g. Groceries" />
            </PickerRow>
          </View>}
          {!borrowedOn && <View style={[styles.formRow, styles.formRowLine]}>
            <MarkedLabel text="Note" mark="optional" style={styles.formLabel} />
            <TextInput
              style={styles.formInput}
              placeholder="e.g. split with Ana"
              placeholderTextColor={colors.inkFaint}
              value={notesInput}
              onChangeText={setNotesInput}
            />
          </View>}
        </View>
        )}
        {(ruleFilled || pastGuessed) && !!categoryInput && (
          <Text style={styles.formFooter}>{ruleFilled ? 'Category was filled in by one of your rules.' : 'Category guessed from your last entry with this name. Change it if it\'s wrong.'}</Text>
        )}

        <View style={{ marginTop: 20 }}>
          {/* Redesign: the account is required. Money out can't overdraw cash or debit. */}
          <Guided {...fieldErrors.props('account')} inset={false} radius={12}>
            <AccountPicker
              mark="required"
              model={model}
              direction={directionInput}
              amount={walletNow && typeof amountInput === 'number' ? pesoFor(amountInput, walletNow.fxRate as number) : amountInput}
              value={paymentMethodInput}
              onChange={setPaymentMethodInput}
              excludeTxnId={editingId}
            />
          </Guided>
          {/* Version 3 (approved K5): only when Paid with is a credit card. */}
          {directionInput === 'out' && paymentMethodInput?.type === 'credit' && (() => {
            const card = model.balanceAccounts.credit.find((a) => a.id === paymentMethodInput.accountId);
            const per = typeof amountInput === 'number' && installmentsInput > 1 ? Math.round((amountInput / installmentsInput) * 100) / 100 : 0;
            return (
              <View style={[styles.formGroup, { marginTop: -4, marginBottom: 14 }]}>
                <View style={[styles.formRow, { justifyContent: 'space-between' }]}>
                  <Text style={styles.formLabel}>Split into payments</Text>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {[0, 3, 6, 12].map((n) => {
                      const on = installmentsInput === n;
                      return (
                        <TouchableOpacity
                          key={n}
                          onPress={() => { hapticSelection(); setInstallmentsInput(n); }}
                          style={{ minWidth: 40, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, alignItems: 'center', backgroundColor: on ? colors.buttonFill : colors.navy4 }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={n === 0 ? 'No split' : `${n} payments`}
                          testID={`txn-installments-${n}`}
                        >
                          <Text style={{ fontSize: 15, fontWeight: '700', color: on ? colors.onButton : colors.ink }}>{n === 0 ? 'No' : n}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
                {installmentsInput > 1 && (
                  <Text style={[styles.formFooter, { marginBottom: 8 }]}>
                    {per > 0 ? `${formatPeso(per)} a month for ${installmentsInput} months on ${card?.name || 'this card'}. ` : ''}Your spending counts the whole amount today.
                  </Text>
                )}
              </View>
            );
          })()}
        </View>

        <Guided {...fieldErrors.props('date')} inset={false} radius={12}>
          <DateField
            label="Date"
            mark="required"
            value={dateInput}
            onChange={(d: string) => {
              // The balance note fades in or out with the shared row motion.
              if (model && isBackDated(model, d) !== isBackDated(model, dateInput)) animateNextLayout();
              setDateInput(d);
            }}
            testID="txn-date-field"
          />
        </Guided>
        {backDatedNow && (
          <View style={[styles.balanceNote, { backgroundColor: colors.indigoBg }]}>
            <Text style={{ fontSize: 14, lineHeight: 20, color: colors.ink }}>
              Your balances were updated on {dateText(new Date((model?.balanceAccounts.asOfDate as string) + 'T00:00:00'))}, so this is already in them. Your balance won't change.
            </Text>
            <TouchableOpacity onPress={() => setTakeOffInput((t) => !t)} accessibilityRole="checkbox" accessibilityState={{ checked: takeOffInput }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }} testID="txn-takeoff">
              <View style={[styles.check, { borderColor: colors.gold, backgroundColor: takeOffInput ? colors.gold : 'transparent' }]}>
                {takeOffInput && <Ionicons name="checkmark" size={13} color={colors.onButton} />}
              </View>
              <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gold, flexShrink: 1 }}>
                {directionInput === 'in' || borrowedOn ? "It isn't included, add it to my balance" : "It isn't included, take it off my balance"}
              </Text>
            </TouchableOpacity>
          </View>
        )}
        {borrowedOn && (
          <DateField label="Pay back by" mark="optional" value={payBackInput} onChange={setPayBackInput} placeholder="Choose" clearable testID="txn-payback-field" />
        )}

        {directionInput === 'out' && !alreadyRefunded && !walletNow && (
          <View style={[styles.formGroup, { marginTop: 4 }]}>
            <View style={styles.formRow}>
              <Text style={[styles.formLabel, { flex: 1 }]}>Expecting a refund</Text>
              <AppSwitch
                value={refundTrackingEnabled}
                onValueChange={(v) => { hapticSelection(); setRefundTrackingEnabled(v); }}
                trackColor={{ true: colors.gold, false: colors.navy4 }}
                accessibilityLabel="Expecting a refund"
              />
            </View>
            {refundTrackingEnabled && (
              <Guided {...fieldErrors.props('refund')}>
                <View style={[styles.formRow, styles.formRowLine]}>
                  <MarkedLabel text="Amount back" mark="required" style={[styles.formLabel, fieldErrors.field === 'refund' && { color: colors.error, fontWeight: '700' }]} />
                  <AmountInput
                    autoFocus={!refundAmountInput}
                    style={styles.inlineAmount}
                    value={refundAmountInput}
                    onChangeAmount={(v) => {
                      setRefundAmountInput(v);
                      if (fieldErrors.field === 'refund') clearFieldError();
                    }}
                  />
                </View>
                {typeof amountInput === 'number' && amountInput > 0 && (() => {
                  // A refund is the full amount or part of it: more than was paid turns this red.
                  const over = typeof refundAmountInput === 'number' && refundAmountInput > amountInput;
                  return (
                    <Text style={[styles.formFooter, { marginTop: 4 }, over && { color: colors.error, fontWeight: '700' }]}>
                      {over ? `Too much: a refund can be up to ${formatPeso(amountInput)}, the full amount.` : `Up to ${formatPeso(amountInput)}, the full amount.`}
                    </Text>
                  );
                })()}
              </Guided>
            )}
          </View>
        )}
        {directionInput === 'out' && alreadyRefunded && (
          <Text style={styles.formFooter}>Already marked as refunded. Undo it on the transaction's page to change the amount.</Text>
        )}

        {!salaryEntry && (
        <TouchableOpacity style={styles.moreToggle} onPress={() => { animateNextLayout(); setMoreOpen((v) => !v); }} accessibilityRole="button">
          <Text style={styles.moreToggleText}>More details</Text>
          <Ionicons name={moreOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.gold} />
        </TouchableOpacity>
        )}
        {moreOpen && !salaryEntry && (
          <>
            <MarkedLabel text="Belongs to" mark="optional" style={styles.inputLabel} />
            <TextInput
              style={styles.input}
              placeholder="e.g. Miguel, Ana"
              placeholderTextColor={colors.inkFaint}
              value={personInput}
              onChangeText={setPersonInput}
            />
            {model.people.length > 0 && (
              <View style={styles.chipRow}>
                {model.people.map((p) => (
                  <TouchableOpacity key={p.id} style={styles.chip} onPress={() => setPersonInput(p.name)}>
                    <Text style={styles.chipText}>{p.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <MarkedLabel text="Tags" mark="optional" style={styles.inputLabel} />
            <TextInput
              style={styles.input}
              placeholder="e.g. vacation, tax-deductible"
              placeholderTextColor={colors.inkFaint}
              value={tagsInput}
              onChangeText={setTagsInput}
            />
            <Text style={[styles.formFooter, { marginHorizontal: 4, marginTop: -8 }]}>Separate tags with commas.</Text>
            {/* Review 10-27: the same receipt row as everywhere else (canvas R1). */}
            <ReceiptField sunk photo={receiptPhoto} onChange={setReceiptPhoto} testID="txn-receipt" style={{ marginTop: 14, marginBottom: 14 }} />
          </>
        )}

        </FormSwapFade>

        <ErrorNote text={errorMsg} />

        {editingId && (
          <TouchableOpacity style={[styles.formGroup, styles.deleteRow]} onPress={handleDelete} accessibilityRole="button">
            <Text style={{ fontSize: 17, color: colors.negative }}>Delete transaction</Text>
          </TouchableOpacity>
        )}
      </BottomSheet>
    </SafeAreaView>
  );
}

function makeStyles(colors: any) {
  return StyleSheet.create({
    salaryNeeded: { flexDirection: 'row', gap: 10, borderRadius: 14, padding: 12, marginBottom: 12 },
    salaryNeededTitle: { fontSize: 15, fontWeight: '600' },
    salaryNeededBody: { fontSize: 14, lineHeight: 20, marginTop: 2 },
    salaryNeededBtn: { alignSelf: 'flex-start', marginTop: 10, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
    salaryNeededBtnText: { fontSize: 15, fontWeight: '600' },
    container: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    loadingContainer: { alignItems: 'center', justifyContent: 'center' },
    scrollContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96 },
    // Redesign styles
    filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
    filterChip: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.navy3 },
    filterChipOn: { backgroundColor: colors.accentTint },
    filterChipText: { fontSize: 15, fontWeight: '500', color: colors.ink },
    filterChipTextOn: { color: colors.gold, fontWeight: '600' },
    group: { backgroundColor: colors.navy3, borderRadius: 12, overflow: 'hidden' },
    summary: { flexDirection: 'row', marginBottom: 20 },
    summaryCell: { flex: 1, paddingVertical: 12, paddingHorizontal: 16 },
    summaryDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.navy4 },
    summaryLabel: { fontSize: 13, color: colors.inkDim },
    summaryAmount: { fontSize: 17, fontWeight: '600', marginTop: 2 },
    daySection: { marginBottom: 20 },
    dayHeader: { fontSize: 13, fontWeight: '600', color: colors.inkDim, textTransform: 'uppercase', letterSpacing: 0.3, marginLeft: 16, marginBottom: 6 },
    tile: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    whoBadge: { position: 'absolute', right: -5, bottom: -5, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.navy3, elevation: 1 },
    whoText: { fontSize: 11, fontWeight: '700', lineHeight: 13 },
    emptyText: { fontSize: 15, color: colors.inkDim, marginTop: 6, marginBottom: 12, textAlign: 'center' },
    txnMain: { flex: 1, marginRight: 10 },
    reviewCard: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: 16, marginBottom: 12 },
    // Quick-add sheet
    resumed: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginHorizontal: 16, marginBottom: 10 },
    resumedText: { fontSize: 14, color: colors.ink },
    sheetBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 2, paddingBottom: 12 },
    sheetBarBtn: { fontSize: 17, color: colors.gold },
    sheetBarTitle: { fontSize: 17, fontWeight: '600', color: colors.ink },
    bigAmountWrap: { backgroundColor: 'transparent', justifyContent: 'center', marginTop: 4, marginBottom: 16, minHeight: 64 },
    // The small "Amount *" above the big number (same as Amount due on New bill).
    amountLabel: { fontSize: 13, color: colors.inkDim, textAlign: 'center', marginTop: 12 },
    bigAmountInput: { fontSize: 40, fontWeight: '700', textAlign: 'center', flex: 0, minWidth: 120 },
    // Grey groups on the white sheet, matching the other fields (date, account).
    formGroup: { backgroundColor: colors.navy2, borderRadius: 12, overflow: 'hidden' },
    formRow: { flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 16 },
    formRowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.navy4 },
    // Review 10-27: "Category (optional)" kept on one line (was a fixed 112 px).
    formLabel: { fontSize: 17, color: colors.ink, flexShrink: 0, maxWidth: '60%', marginRight: 12 },
    formInput: { flex: 1, fontSize: 17, color: colors.ink, textAlign: 'right', paddingVertical: 12 },
    balanceNote: { borderRadius: 14, padding: 12, marginTop: 8, marginHorizontal: 16 },
    check: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    formFooter: { fontSize: 13, color: colors.inkDim, marginTop: 6, marginHorizontal: 16 },
    inlineAmount: { flex: 1, backgroundColor: 'transparent', marginBottom: 0, minHeight: 44, justifyContent: 'flex-end' },
    moreToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 12, marginTop: 8 },
    moreToggleText: { fontSize: 15, fontWeight: '600', color: colors.gold },
    deleteRow: { minHeight: 50, alignItems: 'center', justifyContent: 'center', marginTop: 20 },
    txnRow: { flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.navy3 },
    txnRowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.navy4 },
    txnLabel: { fontSize: 17, fontWeight: '500', color: colors.ink },
    txnSub: { fontSize: 13, color: colors.inkDim, marginTop: 1 },
    txnAmount: { fontSize: 17, fontWeight: '600' },
    inputLabel: {
      // Redesign: sentence-case grey labels, like iPhone forms.
      fontSize: 13,
      fontWeight: '600',
      marginLeft: 4,
      color: colors.inkDim,
      marginBottom: 6,
    },
    input: {
      backgroundColor: colors.navy2,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      minHeight: 48,
      fontSize: 17,
      color: colors.ink,
      marginBottom: 14,
    },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
    chip: {
      backgroundColor: colors.navy2,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 6,
    },
    chipText: { fontSize: 12.5, color: colors.ink, fontWeight: '600' },
    receiptPickButton: {
      backgroundColor: colors.navy2,
      borderRadius: 8,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    receiptPickButtonText: { fontSize: 13.5, fontWeight: '600', color: colors.gold },
    receiptPreviewWrap: { marginBottom: 14 },
    receiptThumb: {
      width: '100%',
      height: 140,
      borderRadius: 8,
      backgroundColor: colors.navy2,
      marginBottom: 8,
    },
    receiptRemoveButton: { alignSelf: 'flex-start' },
    receiptRemoveButtonText: { fontSize: 12, color: colors.error, fontWeight: '600' },
    errorText: { fontSize: 12, color: colors.error, marginBottom: 10 },
  });
}