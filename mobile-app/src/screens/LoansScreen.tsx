import { drew } from '../health/steps';
import { firstTimeOpen } from '../handledOpen';
import { dateText, todayISO } from '../dateUtils';
import { redUnlessZero, toneUnlessZero } from '../moneyColor';
import { useToday } from '../useToday';
import ErrorNote from '../components/ErrorNote';
import { notSaved, alertDidntWork } from '../messages';
import { useArrivalWatch } from '../useArrival';
import { useSingleForm } from '../singleForm';
import { loanPaymentToPlace, placeLoanPayment } from '../loanSchedule';
import PlacePaymentSheet, { type PlacePaymentAsk } from '../components/PlacePaymentSheet';
import React, { useState, useRef, useEffect } from 'react';
import { showLeafTick } from '../components/LeafTick';
import { afterSlide } from '../afterSlide';
import { View, StyleSheet, SafeAreaView, ActivityIndicator } from 'react-native';
import { TouchableOpacity } from '../components/Tap';
import { Text } from '../components/AppText';
import { Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { useToPayAddRequest, takePendingAdd, switchToPayAdd } from '../fabActions';
import KindSwitch, { SwitchLine } from '../components/KindSwitch';
import FormSwapFade, { dipFormFields } from '../components/FormSwapFade';
import { MarkedLabel } from '../components/MarkedLabel';
import PayRow from '../components/PayRow';
import { payNow } from '../payNow';
import PriorityPick from '../components/PriorityPick';
import { Priority, priorityRank } from '../priority';
import { getOverdueItems } from '../overdue';
import { useNavigation } from '@react-navigation/native';
import { useData } from '../DataContext';
import { useFormDraft, DraftBanner } from '../useFormDraft';
import CountingText from '../components/CountingText';
import { PullToRefreshScrollView } from '../PullToRefreshScrollView';
import { formatPeso } from '../balanceProjection';
import { getNextDueDate, RecurringType } from '../recurrence';
import { loanNextDueDate, loanFirstDate } from '../loanSchedule';
import type { Loan, HouseholdModel, LoanPayment, PaymentMethod } from '../types';
import LoanPayoffSimulatorModal, { SimLoanInput } from './LoanPayoffSimulatorModal';
import AccountPicker, { accountProblem } from '../components/AccountPicker';
import BottomSheet, { startSheetHandoff } from '../components/BottomSheet';
import SwipeableRow from '../components/SwipeableRow';
import { makeId } from '../utils';
import DateField from '../components/DateField';
import Button from '../components/Button';
import AmountInput from '../components/AmountInput';
import GradientFill from '../components/GradientFill';
import Guided, { useFieldErrors } from '../components/Guided';
import SegmentedControl from '../components/SegmentedControl';
import { SheetBar, BigAmount, FormGroup, InputRow, AmountRow, PickerRow, Footnote, Choices, useOpenRow, repeatLabel, REPEAT_CHOICES, scheduleLabel, nextDateFor, nextDateText, ScheduleChoices, InlineField, OwnChoiceField } from '../components/SimpleForm';
import { askToRemove } from '../askToRemove';
import { undoLeftMs, withLoanPayment, withoutLoanPayment, editLoanPayment } from '../paymentEdit';
import PayFromSheet from '../components/PayFromSheet';
import { loanCoverage } from '../loanSchedule';
const LOAN_TYPES = ['Car', 'Motorcycle', 'Home', 'Personal', 'Business', 'Other'];

function loanPaidTotal(loan: Loan): number {
  return loan.actualPayments.reduce((sum, p) => {
    return sum + (typeof p.actual === 'number' ? p.actual : 0);
  }, 0);
}

function loanTotal(loan: Loan): number {
  return typeof loan.totalAmount === 'number' ? loan.totalAmount : 0;
}


function paymentMethodLabel(pm: PaymentMethod | undefined, model: HouseholdModel): string {
  if (!pm) return 'Not set';
  if (pm.type === 'cash') return 'Cash';
  const list = pm.type === 'debit' ? model.balanceAccounts.debit : model.balanceAccounts.credit;
  const acct = list.find((a) => a.id === pm.accountId);
  const label = pm.type === 'debit' ? 'Debit' : 'Credit';
  return acct ? `${label} — ${acct.name || 'Unnamed'}` : label;
}


const RECUR_TYPES: RecurringType[] = ['onetime', 'monthly', 'annual', 'custom'];

// Sorts loans by next due date (soonest first); loans with no computable due date yet
// (e.g. saved before Checkpoint 5.4c, or never given a date) sort to the bottom.
function sortByNextDue(loans: Loan[]): Loan[] {
  return [...loans].sort((a, b) => {
    // Cath 2026-10-27: the next payment is the oldest one not paid yet (loanNextDueDate).
    const da = loanNextDueDate(a);
    const db = loanNextDueDate(b);
    if (!da && !db) return 0;
    if (!da) return 1;
    if (!db) return -1;
    return da.getTime() - db.getTime();
  });
}

type LoansScreenProps = {
  // Version 2.2 (Cath: switching Bill / Debt / Loan shouldn't jump to the other list
  // first): the other kind's New form opens right where you are, with what you typed;
  // only once it's added does To-Pay show that list (see ToPayScreen).
  addCarry?: { amount: number | ''; name: string; date?: string; nonce: number };
  onAdded?: () => void;
  // Version 2.2 fix (Cath's video: Edit on a loan's page flashed and closed): the page
  // itself shows this loan's form, with no jump back to the list. formOnly draws just the
  // form (and its pop-ups); onFormClosed says when it has closed.
  formOnly?: boolean;
  onFormClosed?: () => void;
  // Version 2.2: called once the requested item's form has opened, so the request is
  // cleared and the form never pops up again when this list is shown again.
  onOpenHandled?: () => void;
  openLoanId?: string;
  openLoanNonce?: number;
};

function LoansScreen({ openLoanId, openLoanNonce, onOpenHandled, formOnly, onFormClosed, addCarry, onAdded }: LoansScreenProps = {}) {
  drew('Loans');
  // H-09 (2026-10-22): redraw when the date changes, so Overdue and due dates are
  // right the morning after the app was left open.
  useToday();
  // Redesign: the floating + adds a loan while this list is showing.
  useToPayAddRequest('loans', (date) => {
    if (formOnly) return;
    openAddModal();
    // Version 2.2 (calendar +): starts on the day picked in the calendar.
    if (date) setOnetimeDateInput(date);
  });
  // Version 2.2 (canvas K1): opened from another kind's form; carry what was typed.
  React.useEffect(() => {
    const carry = takePendingAdd('loans');
    if (!carry || formOnly) return;
    openAddModal(true);
    setTotalAmountInput(carry.amount);
    setNameInput(carry.name);
    // Only when this list first shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  React.useEffect(() => {
    if (!formOnly || !addCarry) return;
    openAddModal(addCarry.amount !== '' || !!addCarry.name);
    setTotalAmountInput(addCarry.amount);
    setNameInput(addCarry.name);
    // The day picked in the calendar (or carried over from the other form).
    if (addCarry.date) setOnetimeDateInput(addCarry.date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addCarry?.nonce]);
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const { model, saveModel, getModel } = useData();
  // Version 2.2 (approved P4): a just-added loan slides in and glows.
  const { arrived, watch } = useArrivalWatch(React.useMemo(() => (model?.loans || []).map((l) => l.id), [model?.loans]), formOnly ? undefined : 'loans');
  const styles = React.useMemo(() => makeStyles(colors), [colors]);

  const [modalOpen, setModalOpen] = useState(false);
  const singleForm = useSingleForm('loan');
  const [editingId, setEditingId] = useState<string | null>(null);

  const openedLoanRef = useRef<{ id: string; nonce?: number } | undefined>(undefined);
  useEffect(() => {
    if (!model || !openLoanId) return;
    const prev = openedLoanRef.current;
    if (prev && prev.id === openLoanId && prev.nonce === openLoanNonce) return;
    const target = (model.loans || []).find((l) => l.id === openLoanId);
    if (target) {
      openedLoanRef.current = { id: openLoanId, nonce: openLoanNonce };
      if (formOnly) {
        openEditModal(target);
        return;
      }
      if (!firstTimeOpen('loan', openLoanId, openLoanNonce)) return;
      afterSlide(() => openEditModal(target));
      onOpenHandled?.();
    }
  }, [model, openLoanId, openLoanNonce]);
  const [nameInput, setNameInput] = useState('');
  const [loanTypeInput, setLoanTypeInput] = useState('');
  const [directionInput, setDirectionInput] = useState<'borrowed' | 'lent'>('borrowed');
  // The I borrowed / I lent pick while its fields fade (the highlight moves at once).
  const [directionPick, setDirectionPick] = useState<'borrowed' | 'lent' | null>(null);
  const [totalAmountInput, setTotalAmountInput] = useState<number | ''>('');
  const [expectedPaymentInput, setExpectedPaymentInput] = useState<number | ''>('');
  const [interestRateInput, setInterestRateInput] = useState('');
  const [priorityInput, setPriorityInput] = useState<Priority>('');
  const [recurTypeInput, setRecurTypeInput] = useState<RecurringType>('onetime');
  const [onetimeDateInput, setOnetimeDateInput] = useState('');
  const [dayInput, setDayInput] = useState('');
  const [monthInput, setMonthInput] = useState('');
  const [customFreqInput, setCustomFreqInput] = useState('monthly');
  const [customStartDateInput, setCustomStartDateInput] = useState('');
  // Version 2.1 (Cath, round 8): the first payment of a repeating loan (any month or year).
  const [firstDateInput, setFirstDateInput] = useState('');
  const [customOccurrenceInput, setCustomOccurrenceInput] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [paymentsInput, setPaymentsInput] = useState<LoanPayment[]>([]);
  // H-50 (Cath, 2026-10-29, canvas D2): inside Edit loan, "Log a payment" opens the usual pay
  // sheet and tapping a payment opens Edit payment. Both save straight away (like on the
  // loan's page), and the list here follows.
  const [logPayOpen, setLogPayOpen] = useState(false);
  const [editPayId, setEditPayId] = useState<string | null>(null);
  const [newPaymentDate, setNewPaymentDate] = useState('');
  const [newPaymentAmount, setNewPaymentAmount] = useState<number | ''>('');
  const [newPaymentMethod, setNewPaymentMethod] = useState<PaymentMethod | undefined>(undefined);
  const [paymentError, setPaymentError] = useState('');
  const [saving, setSaving] = useState(false);
  const [openRow, toggleRow] = useOpenRow(modalOpen);
  // Version 2.1: tapping Save/Add with something missing takes the person straight to it.
  const fieldErrors = useFieldErrors<'amount' | 'name' | 'due' | 'interest'>();
  const amountRef = useRef<{ focus: () => void }>(null);
  const clearFieldError = fieldErrors.clear;
  const nameRef = useRef<any>(null);
  const interestRef = useRef<any>(null);
  // Simple form footnote: the next payment, and for monthly loans a payoff estimate.
  const loanFootnote = (() => {
    if (recurTypeInput === 'custom') return editingId ? '' : 'After you add it, log each payment from the loan.';
    const next = nextDateFor(recurTypeInput, onetimeDateInput, dayInput, monthInput, firstDateInput);
    const parts = [nextDateText(recurTypeInput === 'onetime' ? 'Due' : 'Next payment', next)];
    const P = typeof totalAmountInput === 'number' ? totalAmountInput : 0;
    const A = typeof expectedPaymentInput === 'number' ? expectedPaymentInput : 0;
    if (recurTypeInput === 'monthly' && P > 0 && A > 0 && next) {
      const r = (parseFloat(interestRateInput) || 0) / 1200;
      let n = r > 0 ? (1 - (r * P) / A > 0 ? Math.ceil(-Math.log(1 - (r * P) / A) / Math.log(1 + r)) : Infinity) : Math.ceil(P / A);
      if (!isFinite(n)) parts.push("This payment doesn't cover the interest, so the loan would never be paid off.");
      else {
        const end = new Date(next.getFullYear(), next.getMonth() + n - 1, 1);
        const interest = Math.max(0, n * A - P);
        parts.push(`${n} payments, paid off around ${end.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}.${interest >= 1 ? ` About ${formatPeso(Math.round(interest))} of that is interest.` : ''}`);
      }
    }
    return parts.filter(Boolean).join(' ');
  })();

  // The red message goes away as soon as the person changes something.
  useEffect(() => {
    clearFieldError();
  }, [totalAmountInput, nameInput, interestRateInput, onetimeDateInput, dayInput, monthInput, recurTypeInput, customStartDateInput, customOccurrenceInput, modalOpen, clearFieldError]);

  // Version 3 (M4c): "Which payment was this?" when the first payment date moves.
  const [placeAsk, setPlaceAsk] = useState<PlacePaymentAsk>(null);

  // Cath, 2026-11-13: a form closed by a tap outside keeps what was typed (useFormDraft.tsx).
  const draft = useFormDraft('loan', { name: [nameInput, setNameInput], loanType: [loanTypeInput, setLoanTypeInput], direction: [directionInput, setDirectionInput], totalAmount: [totalAmountInput, setTotalAmountInput], expectedPayment: [expectedPaymentInput, setExpectedPaymentInput], interestRate: [interestRateInput, setInterestRateInput], recurType: [recurTypeInput, setRecurTypeInput], onetimeDate: [onetimeDateInput, setOnetimeDateInput], day: [dayInput, setDayInput], month: [monthInput, setMonthInput], firstDate: [firstDateInput, setFirstDateInput] }, { editing: !!editingId, typed: nameInput.trim() !== '' || totalAmountInput !== '' });
  const draftStartOver = () => { setNameInput(''); setLoanTypeInput(''); setDirectionInput('borrowed'); setTotalAmountInput(''); setExpectedPaymentInput(''); setInterestRateInput(''); setRecurTypeInput('onetime'); setDayInput(''); setMonthInput(''); setFirstDateInput(''); };

  if (!model) {
    return (
      <SafeAreaView style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator color={colors.accent} />
      </SafeAreaView>
    );
  }

  function openAddModal(noDraft?: unknown) {
    if (!singleForm.claim()) return;
    setEditingId(null);
    setNameInput('');
    setLoanTypeInput('');
    setPriorityInput('');
    setDirectionInput('borrowed');
    setTotalAmountInput('');
    setExpectedPaymentInput('');
    setInterestRateInput('');
    setRecurTypeInput('onetime');
    setOnetimeDateInput('');
    setDayInput('');
    setFirstDateInput('');
    setMonthInput('');
    setCustomFreqInput('monthly');
    setCustomStartDateInput('');
    setCustomOccurrenceInput('');
    setErrorMsg('');
    setPaymentsInput([]);
    setNewPaymentDate('');
    setNewPaymentAmount('');
    setNewPaymentMethod(undefined);
    setPaymentError('');
    setModalOpen(true);
    if (noDraft !== true) draft.restore(formOnly ? ['onetimeDate'] : []);
  }

  function openEditModal(loan: Loan) {
    if (!singleForm.claim()) return;
    setEditingId(loan.id);
    setNameInput(loan.name);
    setPriorityInput(loan.priority || '');
    setLoanTypeInput(loan.loanType || '');
    setDirectionInput(loan.direction === 'lent' ? 'lent' : 'borrowed');
    setTotalAmountInput(loanTotal(loan) === 0 ? '' : loanTotal(loan));
    setExpectedPaymentInput(
      typeof loan.expectedPayment === 'number' ? loan.expectedPayment : ''
    );
    setInterestRateInput(typeof loan.interestRate === 'number' ? String(loan.interestRate) : '');
    const rt = (loan.recurringType as RecurringType) || 'onetime';
    setRecurTypeInput(RECUR_TYPES.includes(rt) ? rt : 'onetime');
    const d = loan.dueDate || {};
    setOnetimeDateInput(d.date || '');
    setDayInput(d.day ? String(d.day) : '');
    setMonthInput(d.month ? String(d.month) : '');
    {
      // The first payment if one was picked; for a loan with payments but none picked, the
      // one its payments started from (Cath 2026-10-27: saving the form used to set it to
      // the NEXT date, after all the payments); else the next one on the schedule.
      const next = rt === 'monthly' || rt === 'annual' ? getNextDueDate(rt, d) : null;
      const nextIso = next ? `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}` : '';
      setFirstDateInput(loanFirstDate(loan) || (typeof d.firstDate === 'string' && d.firstDate ? d.firstDate : nextIso));
    }
    setCustomFreqInput(loan.customFreq || 'monthly');
    setCustomStartDateInput(loan.customStartDate || '');
    setCustomOccurrenceInput(
      typeof loan.customOccurrenceCount === 'number' ? String(loan.customOccurrenceCount) : ''
    );
    setErrorMsg('');
    setPaymentsInput(loan.actualPayments || []);
    setNewPaymentDate('');
    setNewPaymentAmount('');
    setNewPaymentMethod(undefined);
    setPaymentError('');
    setModalOpen(true);
  }

  function closeModal() {
    singleForm.release();
    setModalOpen(false);
    setEditingId(null);
    setErrorMsg('');
    onFormClosed?.();
  }



  function handleRemovePayment(paymentId: string) {
    askToRemove('Remove this payment?', 'It comes off this loan now, with its fee, and the account it was paid from is worked out again without it.', () => {
      const latest = getModel() ?? model;
      const saved = editingId && latest?.loans.find((l) => l.id === editingId)?.actualPayments?.some((x) => x.id === paymentId);
      if (latest && saved && editingId) saveModel(withoutLoanPayment(latest, editingId, paymentId)).catch(() => Alert.alert(...alertDidntWork('remove this payment')));
      setPaymentsInput((list) => list.filter((p) => p.id !== paymentId));
    });
  }

  // H-50 D2: log or edit a payment from inside Edit loan; saved now, the list here follows.
  async function logFromForm(p: { pm?: PaymentMethod; amount: number; date: string; takeOff?: boolean; fee?: number; receipt?: string; recordedOnly?: boolean }) {
    setLogPayOpen(false);
    const latest = getModel() ?? model;
    if (!latest || !editingId) return;
    const r = withLoanPayment(latest, editingId, p);
    if (!r.payment) return;
    try {
      await saveModel(r.model);
      setPaymentsInput((list) => [...list, r.payment as LoanPayment]);
      showLeafTick(p.recordedOnly ? 'Recorded' : 'Paid');
    } catch {
      Alert.alert(...alertDidntWork('log this payment'));
    }
  }
  async function editFromForm(paymentId: string, ch: { amount: number; date: string; pm?: PaymentMethod; receipt: string | null }) {
    setEditPayId(null);
    const latest = getModel() ?? model;
    if (!latest || !editingId) return;
    const next = editLoanPayment(latest, editingId, paymentId, ch);
    const edited = next.loans.find((l) => l.id === editingId)?.actualPayments.find((x) => x.id === paymentId);
    try {
      await saveModel(next);
      if (edited) setPaymentsInput((list) => list.map((x) => (x.id === paymentId ? edited : x)));
      showLeafTick('Saved');
    } catch {
      Alert.alert(...alertDidntWork('save this payment'));
    }
  }

  async function handleSave() {
    if (!model) return;
    setErrorMsg('');
    // The amount comes first, like on the form. Editing can keep ₱0 (e.g. paid off).
    if (totalAmountInput === '' || (!editingId && totalAmountInput <= 0)) {
      fieldErrors.show('amount', 'How much is the loan?');
      return;
    }
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      fieldErrors.show('name', 'Give this loan a name.');
      return;
    }
    const parsedTotal: number | '' = totalAmountInput;
    const parsedExpected: number | '' = expectedPaymentInput === '' ? '' : expectedPaymentInput;
    let parsedRate: number | '' = '';
    if (interestRateInput.trim() !== '') {
      const n = parseFloat(interestRateInput);
      if (isNaN(n)) {
        fieldErrors.show('interest', 'Type the interest as a number, e.g. 12.');
        return;
      }
      parsedRate = n;
    }

    let dueDate: Record<string, any> = {};
    if (recurTypeInput === 'onetime') {
      const trimmedDate = onetimeDateInput.trim();
      if (trimmedDate && !/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
        fieldErrors.show('due', 'Pick the date it\'s due.');
        return;
      }
      dueDate = { date: trimmedDate };
    } else if (recurTypeInput === 'monthly') {
      const dayNum = parseInt(dayInput, 10);
      if (dayInput.trim() && (isNaN(dayNum) || dayNum < 1 || dayNum > 31)) {
        fieldErrors.show('due', 'Pick a day between 1 and 31.');
        return;
      }
      dueDate = { day: dayInput.trim(), ...(firstDateInput ? { firstDate: firstDateInput } : {}) };
    } else if (recurTypeInput === 'annual') {
      const dayNum = parseInt(dayInput, 10);
      const monthNum = parseInt(monthInput, 10);
      if (dayInput.trim() && (isNaN(dayNum) || dayNum < 1 || dayNum > 31)) {
        fieldErrors.show('due', 'Pick a day between 1 and 31.');
        return;
      }
      if (monthInput.trim() && (isNaN(monthNum) || monthNum < 1 || monthNum > 12)) {
        fieldErrors.show('due', 'Pick the month it\'s due.');
        return;
      }
      dueDate = { day: dayInput.trim(), month: monthInput.trim() ? monthNum : '', ...(firstDateInput ? { firstDate: firstDateInput } : {}) };
    }

    let parsedOccurrenceCount: number | '' = '';
    if (recurTypeInput === 'custom') {
      const trimmedStart = customStartDateInput.trim();
      if (!trimmedStart || !/^\d{4}-\d{2}-\d{2}$/.test(trimmedStart)) {
        fieldErrors.show('due', 'Pick the date payments start.');
        return;
      }
      if (customOccurrenceInput.trim()) {
        const n = parseInt(customOccurrenceInput, 10);
        if (isNaN(n) || n <= 0) {
          fieldErrors.show('due', 'How many payments? Type a number above 0.');
          return;
        }
        parsedOccurrenceCount = n;
      }
    }

    const updated: HouseholdModel = { ...model, loans: [...model.loans] };

    if (editingId) {
      updated.loans = updated.loans.map((l) => {
        if (l.id !== editingId) return l;
        return {
          ...l,
          name: trimmedName,
          loanType: loanTypeInput.trim(),
          direction: directionInput,
          totalAmount: parsedTotal,
          expectedPayment: parsedExpected,
          interestRate: parsedRate,
          priority: priorityInput,
          recurringType: recurTypeInput,
          dueDate,
          customFreq: recurTypeInput === 'custom' ? customFreqInput : undefined,
          customStartDate: recurTypeInput === 'custom' ? customStartDateInput.trim() : undefined,
          customOccurrenceCount: recurTypeInput === 'custom' ? parsedOccurrenceCount : undefined,
          actualPayments: paymentsInput,
        };
      });
    } else {
      const newLoan: Loan = {
        id: makeId('loan'),
        name: trimmedName,
        loanType: loanTypeInput.trim(),
        totalAmount: parsedTotal,
        expectedPayment: parsedExpected,
        interestRate: parsedRate,
        priority: priorityInput,
        actualPayments: [],
        owner: 'shared',
        direction: directionInput,
        recurringType: recurTypeInput,
        dueDate,
        customFreq: recurTypeInput === 'custom' ? customFreqInput : undefined,
        customStartDate: recurTypeInput === 'custom' ? customStartDateInput.trim() : undefined,
        customOccurrenceCount: recurTypeInput === 'custom' ? parsedOccurrenceCount : undefined,
        createdAt: Date.now(),
      };
      updated.loans = [...updated.loans, newLoan];
    }

    let toSave = updated;
    if (editingId) {
      // Version 3 (canvas M4c): the first payment moved to before a logged payment: which
      // scheduled payment was it?
      const before = model.loans.find((x) => x.id === editingId);
      const edited = updated.loans.find((x) => x.id === editingId);
      const newFirst = edited?.dueDate?.firstDate;
      // Review 10-27: a loan with no First payment date gets the one its payments started
      // from filled in; saving that unchanged isn't a move, so no "Which payment was this?".
      const sameAsWorkedOut = !!before && newFirst === loanFirstDate(before) && before.recurringType === edited?.recurringType;
      const moved = !!before && !!edited && !sameAsWorkedOut && (before.dueDate?.firstDate !== newFirst || before.recurringType !== edited.recurringType);
      const place = moved && edited && typeof newFirst === 'string' ? loanPaymentToPlace(edited, newFirst) : null;
      if (place && edited) {
        setPlaceAsk({
          loan: edited,
          placement: place,
          onPick: (forISO) => {
            setPlaceAsk(null);
            commitSave({ ...updated, loans: updated.loans.map((x) => (x.id === editingId ? placeLoanPayment(edited, place, forISO) : x)) });
          },
        });
        return;
      }
    }
    await commitSave(toSave);
  }

  async function commitSave(toSave: HouseholdModel) {
    setSaving(true);
    try {
      const wasNew = !editingId;
      await saveModel(toSave);
      if (!editingId) draft.used();
      showLeafTick(editingId ? 'Saved' : 'Added');
      closeModal();
      if (wasNew) onAdded?.();
    } catch (e) {
      setErrorMsg(notSaved('this loan'));
    } finally {
      setSaving(false);
    }
  }

  async function performDelete() {
    // H-21 (2026-10-22): the newest data, not the data from when the pop-up opened.
    const current = getModel() ?? model;
    if (!editingId || !current) return;
    const updated: HouseholdModel = {
      ...current,
      loans: current.loans.filter((l) => l.id !== editingId),
    };
    setSaving(true);
    try {
      await saveModel(updated);
      closeModal();
    } catch (e) {
      setErrorMsg(notSaved('this loan'));
    } finally {
      setSaving(false);
    }
  }

  function handleDelete() {
    Alert.alert(
      'Delete this loan?',
      'Deletes the loan and all payment history. Cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: performDelete },
      ]
    );
  }

  async function performDeleteLoanById(id: string) {
    // H-21 (2026-10-22): the newest data, not the data from when the pop-up opened.
    const current = getModel() ?? model;
    if (!current) return;
    const updated: HouseholdModel = {
      ...current,
      loans: current.loans.filter((l) => l.id !== id),
    };
    setSaving(true);
    try {
      await saveModel(updated);
    } catch (e) {
      setErrorMsg(notSaved('this loan'));
    } finally {
      setSaving(false);
    }
  }

  function handleSwipeDelete(loan: Loan) {
    Alert.alert(
      'Delete this loan?',
      'Deletes the loan and all payment history. Cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => performDeleteLoanById(loan.id) },
      ]
    );
  }

  // Version 2.2: overdue loans first (with the Overdue tag, like bills and debts); on the
  // same day High priority comes first.
  const overdueLoanIds = new Set(getOverdueItems(model).filter((o) => o.kind === 'loan').map((o) => o.id));
  const loans = sortByNextDue(model.loans)
    .map((l, i) => ({ l, i }))
    .sort((a, b) => {
      const oa = overdueLoanIds.has(a.l.id) ? 0 : 1;
      const ob = overdueLoanIds.has(b.l.id) ? 0 : 1;
      if (oa !== ob) return oa - ob;
      const na = loanNextDueDate(a.l)?.getTime() ?? Infinity;
      const nb = loanNextDueDate(b.l)?.getTime() ?? Infinity;
      if (na === nb) return priorityRank(a.l.priority) - priorityRank(b.l.priority) || a.i - b.i;
      return a.i - b.i;
    })
    .map((x) => x.l);
  const totalBorrowed = loans
    .filter((l) => l.direction !== 'lent')
    .reduce((sum, l) => sum + (loanTotal(l) - loanPaidTotal(l)), 0);
  const totalLent = Math.max(0, loans.filter((l) => l.direction === 'lent').reduce((sum, l) => sum + (loanTotal(l) - loanPaidTotal(l)), 0));

  // Only borrowed loans with a real remaining balance are worth simulating — a "lent" loan
  // (money owed to you) or a fully-paid loan wouldn't make sense in a payoff projection.
  const simLoans: SimLoanInput[] = loans
    .filter((l) => l.direction !== 'lent')
    .map((l) => {
      const balance = Math.max(0, loanTotal(l) - loanPaidTotal(l));
      return {
        id: l.id,
        name: l.name || 'Untitled loan',
        balance,
        rate: typeof l.interestRate === 'number' ? l.interestRate : 0,
        hasRate: typeof l.interestRate === 'number',
        minPayment: typeof l.expectedPayment === 'number' ? l.expectedPayment : 0,
        hasMinPayment: typeof l.expectedPayment === 'number' && l.expectedPayment > 0,
      };
    })
    .filter((l) => l.balance > 0.01);

  return (
    <SafeAreaView style={styles.container}>
      {!formOnly && (
      <PullToRefreshScrollView contentContainerStyle={styles.scrollContent}>
        {watch}
        <View style={[styles.group, styles.summaryRow]}>
          <GradientFill match={[styles.group, styles.summaryRow]} />
          <View style={styles.summaryCell}>
            <Text style={styles.balanceBannerLabel}>You owe (borrowed)</Text>
            <CountingText style={[styles.balanceBannerAmount, { color: redUnlessZero(Math.max(0, totalBorrowed), colors) }]} value={Math.max(0, totalBorrowed)} format={formatPeso} />
          </View>
          <View style={[styles.summaryCell, styles.summaryDivider]}>
            <Text style={styles.balanceBannerLabel}>Owed to you (lent)</Text>
            <CountingText
              style={[styles.balanceBannerAmount, { color: toneUnlessZero(totalLent, colors.positive, colors) }]}
              value={totalLent}
              format={formatPeso}
            />
          </View>
        </View>

        {simLoans.length > 0 && (
          <TouchableOpacity style={styles.simulatorButton} onPress={() => setSimulatorOpen(true)}>
            <GradientFill match={styles.simulatorButton} />
            <Ionicons name="stats-chart-outline" size={16} color={colors.gold} style={{ marginRight: 6 }} />
            <Text style={styles.simulatorButtonText}>View Payoff Simulator</Text>
          </TouchableOpacity>
        )}

        {loans.length === 0 ? (
          <Text style={styles.emptyText}>No loans yet.</Text>
        ) : (
          <View style={[styles.group, styles.section]}>
            <GradientFill match={[styles.group, styles.section]} />
          {loans.map((loan, rowIndex) => {
            const remaining = Math.max(0, loanTotal(loan) - loanPaidTotal(loan));
            const loanRecurType = (loan.recurringType as RecurringType) || 'onetime';
            const loanNextDue = loanNextDueDate(loan);
            return (
              <SwipeableRow
                key={loan.id}
                enabled={Boolean(model.settings.swipeToDeleteEnabled)}
                onDelete={() => handleSwipeDelete(loan)}
                testID={`loan-swipe-${loan.id}`}
                flat
              >
              <PayRow
                testID={`loan-row-${loan.id}`}
                glow={arrived === loan.id}
                addedBy={loan.addedBy}
                // Money lent is logged on its page; a paid-off loan has nothing to pay.
                onPay={loan.direction !== 'lent' && remaining > 0 ? () => payNow('loan', loan.id) : undefined}
                payTestID={`pay-now-${loan.id}`}
                title={loan.name || 'Untitled loan'}
                sub={`${loan.direction === 'lent' ? 'You lent' : 'You borrowed'}${loanNextDue ? ` · next ${dateText(loanNextDue)}` : ''}`}
                amount={formatPeso(remaining)}
                amountColor={loan.direction === 'lent' ? colors.positive : overdueLoanIds.has(loan.id) ? colors.negative : colors.ink}
                divider={rowIndex > 0}
                badge={overdueLoanIds.has(loan.id) ? { text: 'Past due', tone: 'overdue' } : undefined}
                priority={loan.priority}
                onPress={() => navigation.navigate('PayDetail', { kind: 'loan', id: loan.id })}
              />
              </SwipeableRow>
            );
          })}
          </View>
        )}

      </PullToRefreshScrollView>
      )}

      {/* Approved "Option 2: simple" form (Forms Redesign canvas). */}
      <BottomSheet
        visible={modalOpen}
        onClose={() => { draft.keep(); closeModal(); }}
        // One sheet for New bill / debt / loan, so switching only changes the form.
        shared="pay-form"
        grouped
        header={<SheetBar title={editingId ? 'Edit loan' : 'New loan'} onCancel={() => { draft.discard(); closeModal(); }} onDone={handleSave} doneLabel={editingId ? 'Save' : 'Add'} busy={saving} />}
      >
        <DraftBanner draft={draft} onStartOver={draftStartOver} />
        {!editingId && (
          <KindSwitch
            key="pay-form-kind"
            current="loans"
            onSwitch={(to) => {
              const carry = { amount: totalAmountInput, name: nameInput, date: onetimeDateInput || undefined };
              // The other form takes this sheet's place (no close and reopen).
              startSheetHandoff(() => closeModal());
              switchToPayAdd(to, carry);
            }}
          />
        )}
        <FormSwapFade key="pay-form-loan-row" channels={['kind']} swapKey="loans" style={{ marginBottom: 12 }}>
          <SegmentedControl<'borrowed' | 'lent'>
            accessibilityLabel="Borrowed or lent"
            options={[{ id: 'borrowed', label: 'I borrowed' }, { id: 'lent', label: 'I lent' }]}
            value={directionPick ?? directionInput}
            onChange={(d) => {
              // Smoothness 2026-10-23 (Cath: copy Bill / Debt / Loan): the highlight glides
              // at once; the fields below fade out, change, and fade back in.
              if (directionPick) return;
              setDirectionPick(d);
              dipFormFields('detail', () => {
                setDirectionInput(d);
                setDirectionPick(null);
              });
            }}
          />
          <SwitchLine
            testID="loan-direction-line"
            text={directionInput === 'lent' ? 'Money you lent, paid back to you in set payments' : 'Money you borrowed and pay back in set payments'}
          />
        </FormSwapFade>
        {/* Same key in the bill, debt and loan forms: switching keeps the very same amount
            box (and the keyboard stays up), even though the loan form has an extra row above. */}
        {/* Smoothness 2026-10-23 (Cath): the fields fade when Bill / Debt / Loan changes. */}
        <FormSwapFade key="pay-form-body" channels={['kind', 'detail']} swapKey={`loans-${directionInput}`}>
          <Guided key="pay-form-amount" {...fieldErrors.props('amount')} focusRef={amountRef} inset={false} radius={22}>
            <BigAmount mark="required" label="Loan amount" value={totalAmountInput} onChange={setTotalAmountInput} color={directionInput === 'lent' ? colors.positive : colors.negative} autoFocus={!editingId} focusRef={amountRef} invalid={fieldErrors.field === 'amount'} />
          </Guided>
          {/* Voice entry (mockup V, Cath 2026-10-30). */}

          <FormGroup>
            <Guided {...fieldErrors.props('name')} focusRef={nameRef}>
              <InputRow mark="required" label="Name" value={nameInput} onChangeText={setNameInput} placeholder="e.g. Car loan" testID="loan-name-input" inputRef={nameRef} invalid={fieldErrors.field === 'name'} />
            </Guided>
            <PickerRow mark="optional" label="Type" value={loanTypeInput || 'Choose'} open={openRow === 'type'} onToggle={() => toggleRow('type')}>
              <Choices options={LOAN_TYPES.map((c) => ({ id: c, label: c }))} value={loanTypeInput as any} onChange={(c) => setLoanTypeInput(c)} />
              <View style={{ height: 10 }} />
              <OwnChoiceField options={LOAN_TYPES} value={loanTypeInput} onChange={setLoanTypeInput} />
            </PickerRow>
            <AmountRow mark="optional" label={directionInput === 'lent' ? 'They pay' : 'You pay'} value={expectedPaymentInput} onChange={setExpectedPaymentInput} />
            <PickerRow mark="required" label="Repeats" value={repeatLabel(recurTypeInput)} open={openRow === 'repeat'} onToggle={() => toggleRow('repeat')}>
              <Choices options={[...REPEAT_CHOICES, { id: 'custom' as RecurringType, label: 'Custom' }]} value={recurTypeInput} onChange={(v) => setRecurTypeInput(v as RecurringType)} />
            </PickerRow>
            {recurTypeInput === 'custom' ? (
              <Guided {...fieldErrors.props('due')} onShow={() => { if (openRow !== 'due') toggleRow('due'); }}>
              <PickerRow mark="required" label="Schedule" value={`${customFreqInput.charAt(0).toUpperCase() + customFreqInput.slice(1)}${customStartDateInput ? ` from ${customStartDateInput}` : ''}`} open={openRow === 'due'} invalid={fieldErrors.field === 'due'} onToggle={() => toggleRow('due')}>
                <Choices
                  options={['daily', 'weekly', 'biweekly', 'monthly', 'yearly'].map((f) => ({ id: f, label: f.charAt(0).toUpperCase() + f.slice(1) }))}
                  value={customFreqInput}
                  onChange={setCustomFreqInput}
                />
                <View style={{ height: 10 }} />
                <DateField mark="required" label="Starts on" value={customStartDateInput} onChange={setCustomStartDateInput} placeholder="Pick a date" testID="loan-start-date-field" />
                <InlineField mark="optional" label="How many payments" value={customOccurrenceInput} onChangeText={setCustomOccurrenceInput} placeholder="e.g. 12" keyboardType="number-pad" />
              </PickerRow>
              </Guided>
            ) : (
              <Guided {...fieldErrors.props('due')} onShow={() => { if (openRow !== 'due') toggleRow('due'); }}>
              <PickerRow mark="required" label={recurTypeInput === 'monthly' || recurTypeInput === 'annual' ? 'First payment' : 'Due on'} value={scheduleLabel(recurTypeInput, onetimeDateInput, dayInput, monthInput, firstDateInput)} open={openRow === 'due'} invalid={fieldErrors.field === 'due'} onToggle={() => toggleRow('due')}>
                <ScheduleChoices rt={recurTypeInput} date={onetimeDateInput} onDate={setOnetimeDateInput} day={dayInput} onDay={setDayInput} month={monthInput} onMonth={setMonthInput} firstDue={firstDateInput} onFirstDue={setFirstDateInput} testID="loan-due-date-field" />
              </PickerRow>
              </Guided>
            )}
            <Guided {...fieldErrors.props('interest')} focusRef={interestRef}>
              <InputRow mark="optional" label="Interest (% a year)" value={interestRateInput} onChangeText={setInterestRateInput} placeholder="0" keyboardType="decimal-pad" inputRef={interestRef} invalid={fieldErrors.field === 'interest'} />
            </Guided>
          </FormGroup>

          {/* Version 2.2 (canvas K2): Priority, same as bills and debts. */}
          <FormGroup>
            <PickerRow mark="optional" label="Priority" value={priorityInput ? priorityInput.charAt(0).toUpperCase() + priorityInput.slice(1) : 'None'} open={openRow === 'priority'} onToggle={() => toggleRow('priority')}>
              <PriorityPick value={priorityInput} onChange={setPriorityInput} />
            </PickerRow>
          </FormGroup>

          {editingId && (
            <FormGroup>
              <PickerRow mark="optional" label="Payments" value={`${paymentsInput.length} logged`} open={openRow === 'payments'} onToggle={() => toggleRow('payments')}>
                <View style={styles.paymentLogSection}>
                      <Text style={styles.inputLabel}>Payment log</Text>

                      {paymentsInput.length === 0 && (
                        <Text style={styles.emptyText}>No payments logged yet.</Text>
                      )}

                      {/* H-50 (Cath, 2026-10-29, canvas D1): payments look like they do on the loan's
                          page (month, "Paid Aug 16 · Cash", amount), newest first. H-48: the x is
                          only there for a payment added in this form or logged in the last 15
                          minutes; older ones are fixed by tapping them on the loan's page. */}
                      {[...paymentsInput].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).map((p, i) => {
                        const d = new Date(p.date + 'T00:00:00');
                        const saved = (model?.loans || []).find((l) => l.id === editingId)?.actualPayments?.some((x) => x.id === p.id);
                        const removable = !saved || undoLeftMs(p.createdAt) > 0;
                        return (
                          <TouchableOpacity key={p.id} style={[styles.paymentRow, i > 0 && styles.paymentRowLine]} testID={`loan-form-payment-${p.id}`} onPress={() => saved && setEditPayId(p.id)} disabled={!saved} accessibilityRole="button" accessibilityHint="Opens this payment to add a receipt or fix it">
                            <View style={styles.paymentRowMain}>
                              <Text style={styles.paymentRowDate}>{isNaN(d.getTime()) ? p.date : d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</Text>
                              <Text style={styles.paymentRowMethod}>
                                {isNaN(d.getTime()) ? '' : `Paid ${dateText(d)}`}
                                {p.recordedOnly ? ' · recorded only' : p.paymentMethod ? ` · ${paymentMethodLabel(p.paymentMethod, model)}` : ''}
                              </Text>
                            </View>
                            <Text style={[styles.paymentRowAmount, { color: directionInput === 'lent' ? colors.positive : colors.negative }]}>
                              {formatPeso(typeof p.actual === 'number' ? p.actual : 0)}
                            </Text>
                            {removable && (
                              <TouchableOpacity onPress={() => handleRemovePayment(p.id)} style={styles.paymentRemoveBtn} accessibilityRole="button" accessibilityLabel="Remove this payment" testID={`loan-payment-remove-${p.id}`} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                                <Ionicons name="close-circle" size={20} color={colors.inkFaint} />
                              </TouchableOpacity>
                            )}
                          </TouchableOpacity>
                        );
                      })}
                      {paymentsInput.length > 0 && (
                        <Text style={styles.paymentEditHint}>Tap a payment to add a receipt or fix it.</Text>
                      )}
                      <TouchableOpacity style={styles.logPayRow} onPress={() => setLogPayOpen(true)} accessibilityRole="button" testID="loan-form-log-payment">
                        <Ionicons name="add" size={20} color={colors.gold} />
                        <Text style={[styles.logPayText, { color: colors.gold }]}>Log a payment</Text>
                      </TouchableOpacity>
                    </View>
              </PickerRow>
            </FormGroup>
          )}

          {!!loanFootnote && <Footnote>{loanFootnote}</Footnote>}
          <ErrorNote text={errorMsg} />
          {editingId && <Button label="Delete loan" variant="destructive" onPress={handleDelete} />}
          {(() => {
            const loanNow = editingId ? (model?.loans || []).find((l) => l.id === editingId) : undefined;
            if (!loanNow || !model) return null;
            const lent = loanNow.direction === 'lent';
            const cov = loanCoverage(loanNow, todayISO());
            const each = typeof loanNow.expectedPayment === 'number' ? loanNow.expectedPayment : 0;
            const ep = editPayId ? loanNow.actualPayments.find((x) => x.id === editPayId) : undefined;
            return (
              <>
                <PayFromSheet
                  visible={logPayOpen}
                  onClose={() => setLogPayOpen(false)}
                  title={lent ? 'Money received' : `Pay ${loanNow.name || 'loan'}`}
                  amount={cov.leftForNext > 0 ? cov.leftForNext : each}
                  dueText={cov.nextOpen ? `${lent ? 'For' : 'Paying'} the ${dateText(new Date(cov.nextOpen + 'T00:00:00'))} payment` : undefined}
                  direction={lent ? 'in' : 'out'}
                  model={model}
                  initial={loanNow.actualPayments[loanNow.actualPayments.length - 1]?.paymentMethod}
                  confirmLabel={lent ? 'Received' : 'Pay'}
                  withReceipt
                  onConfirm={(pm, amount, _late, date, takeOff, fee, receipt) => logFromForm({ pm, amount, date, takeOff, fee, receipt })}
                  onRecord={(amount, fee, date, receipt) => logFromForm({ amount, date, fee, receipt, recordedOnly: true })}
                />
                <PayFromSheet
                  visible={!!ep}
                  onClose={() => setEditPayId(null)}
                  title="Edit payment"
                  amount={typeof ep?.actual === 'number' ? ep.actual : 0}
                  direction={lent ? 'in' : 'out'}
                  model={model}
                  initial={ep?.paymentMethod}
                  confirmLabel="Save"
                  withReceipt
                  onConfirm={() => {}}
                  edit={ep ? { date: ep.date, pm: ep.paymentMethod, receipt: ep.receiptPhoto, recordedOnly: !!ep.recordedOnly, minAmount: typeof ep.actual === 'number' ? ep.actual : 0, onSave: (ch) => editFromForm(ep.id, ch) } : undefined}
                />
              </>
            );
          })()}
        </FormSwapFade>
      </BottomSheet>
      <PlacePaymentSheet value={placeAsk} onClose={() => setPlaceAsk(null)} />

      <LoanPayoffSimulatorModal
        visible={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        loans={simLoans}
        colors={colors}
      />
    </SafeAreaView>
  );
}

// 2026-12-23 (Cath: To-Pay lags): redrawn only when something it shows changed. Before, every
// switch between Bills, Debts and Loans, and every move to another tab, redrew all three lists.
export default React.memo(LoansScreen);

function makeStyles(colors: any) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    loadingContainer: { alignItems: 'center', justifyContent: 'center' },
    scrollContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96 },
    // Redesign styles
    group: { backgroundColor: colors.navy3, borderRadius: 12, overflow: 'hidden' },
    section: { marginBottom: 20 },
    summaryRow: { flexDirection: 'row', marginBottom: 12 },
    summaryCell: { flex: 1, paddingVertical: 12, paddingHorizontal: 16 },
    summaryDivider: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.navy4 },
    balanceBannerLabel: { fontSize: 13, color: colors.inkDim, marginBottom: 2 },
    balanceBannerAmount: { fontSize: 20, fontWeight: '700', color: colors.ink },
    simulatorButton: {
      backgroundColor: colors.navy3,
      borderRadius: 10,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 18,
    },
    simulatorButtonText: { fontSize: 13.5, fontWeight: '700', color: colors.gold },
    emptyText: { fontSize: 15, color: colors.inkDim, marginBottom: 12, textAlign: 'center' },
    inputLabel: {
      // Redesign: sentence-case grey labels, like iPhone forms.
      fontSize: 13,
      fontWeight: '600',
      marginLeft: 4,
      color: colors.inkDim,
      marginBottom: 6,
    },
    amountInput: {
      backgroundColor: colors.navy2,
    },
    paymentLogSection: {
      marginTop: 4,
      marginBottom: 14,
      paddingTop: 14,
      borderTopWidth: 1,
      borderTopColor: colors.navy2,
    },
    // H-50 (canvas D1): rows like the loan page's Payments, not grey boxes.
    paymentRow: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: 10 },
    paymentRowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.navy1 },
    paymentRowMain: { flex: 1, marginRight: 8 },
    paymentRowDate: { fontSize: 17, fontWeight: '600', color: colors.ink },
    paymentRowMethod: { fontSize: 15, color: colors.inkDim, marginTop: 1 },
    paymentRowAmount: { fontSize: 17, fontWeight: '600', color: colors.ink, marginRight: 4 },
    paymentRemoveBtn: { paddingLeft: 10, paddingVertical: 4 },
    logPayRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.navy1, marginTop: 4 },
    logPayText: { fontSize: 17, fontWeight: '600' },
    paymentEditHint: { fontSize: 13, lineHeight: 18, color: colors.inkDim, marginTop: 6, marginBottom: 4 },
    paymentAddBox: {
      backgroundColor: colors.navy2,
      borderRadius: 10,
      padding: 12,
      marginTop: 4,
    },
    paymentAddButton: {
      backgroundColor: colors.navy3,
      borderRadius: 999,
      paddingVertical: 10,
      alignItems: 'center',
      marginTop: 2,
    },
    paymentAddButtonText: { fontSize: 12.5, fontWeight: '700', color: colors.gold },
    errorText: { fontSize: 12, color: colors.error, marginBottom: 10 },
  });
}
