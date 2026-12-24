import React, { useEffect, useRef, useLayoutEffect, useState } from 'react';
import ErrorNote from '../components/ErrorNote';
import { notSaved, notDeleted, alertNotDeleted } from '../messages';
import { showLeafTick } from '../components/LeafTick';
import { useNavigation } from '@react-navigation/native';
import Svg, { Circle } from 'react-native-svg';
import { debtShownAmount } from '../billPayments';
import { formatPeso, outstandingBalance, loanOutstandingBalance } from '../balanceProjection';
import { potSaved } from '../savingsPots';
import { todayISO, dateText } from '../dateUtils';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { TouchableOpacity } from '../components/Tap';
import { Text } from '../components/AppText';
import { headerButtonText } from '../navigation/LargeHeader';
import BottomSheet from '../components/BottomSheet';
import SegmentedControl from '../components/SegmentedControl';
import { SheetBar, FormGroup, InputRow, AmountRow, PickerRow, SwitchRow, Footnote, GroupLabel, Choices, useOpenRow } from '../components/SimpleForm';
import { Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../ThemeContext';
import { useData } from '../DataContext';
import { useFormDraft, DraftBanner } from '../useFormDraft';
import { useFormOnly, type PlanFormProps } from '../planForm';
import { PullToRefreshScrollView } from '../PullToRefreshScrollView';
import type { YearlyGoal, HouseholdModel } from '../types';
import SwipeableRow from '../components/SwipeableRow';
import { makeId } from '../utils';
import DateField from '../components/DateField';
import Button from '../components/Button';
import { hapticSelection } from '../haptics';
import GradientFill from '../components/GradientFill';
import Guided, { useFieldErrors } from '../components/Guided';

import { useWho } from '../components/WhoLogged';
function isValidDateOrEmpty(s: string): boolean {
  if (s.trim() === '') return true;
  return /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
}

// Redesign: a linked goal reads its progress from the pot / debt / loan it follows.
type Linked = { current: number; target: number; label: string; left?: number } | null;
function linkedProgress(g: YearlyGoal, model: HouseholdModel): Linked {
  const l = g.linkedTo;
  if (!l) return null;
  const target = typeof g.targetAmount === 'number' ? g.targetAmount : 0;
  if (l.kind === 'pot') {
    const pot = (model.savingsGoals || []).find((p) => p.id === l.id);
    if (!pot) return null;
    const potTarget = typeof pot.targetAmount === 'number' && pot.targetAmount > 0 ? pot.targetAmount : target;
    return { current: potSaved(pot), target: target || potTarget, label: `linked to your ${pot.name} pot` };
  }
  const rec = l.kind === 'debt' ? (model.debts || []).find((d) => d.id === l.id) : (model.loans || []).find((x) => x.id === l.id);
  if (!rec) return null;
  const left = Math.max(0, l.kind === 'debt' ? Math.max(outstandingBalance(rec as any), debtShownAmount(rec as any).full) : // B-149: missed months too
      loanOutstandingBalance(rec as any));
  const total = target > 0 ? target : left;
  return { current: Math.max(0, total - left), target: total, left, label: '' };
}

function goalNumbers(g: YearlyGoal, model: HouseholdModel): { current: number; target: number } {
  const lp = linkedProgress(g, model);
  if (lp) return { current: lp.current, target: lp.target };
  return { current: typeof g.currentAmount === 'number' ? g.currentAmount : 0, target: typeof g.targetAmount === 'number' ? g.targetAmount : 0 };
}

function goalPct(g: YearlyGoal, model?: HouseholdModel): number {
  const { current, target } = model ? goalNumbers(g, model) : { current: typeof g.currentAmount === 'number' ? g.currentAmount : 0, target: typeof g.targetAmount === 'number' ? g.targetAmount : 0 };
  if (target <= 0) return 0;
  return Math.min(100, (current / target) * 100);
}

function monthName(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'long' });
}
function shortDate(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d.getTime()) ? iso : dateText(d);
}

export default function GoalsScreen({ formOnly, addDate, addNonce, onFormClosed, onAdded }: PlanFormProps = {}) {
  const { colors } = useTheme();
  const who = useWho();
  const { model, saveModel, getModel } = useData();
  const styles = makeStyles(colors);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleInput, setTitleInput] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [modeInput, setModeInput] = useState<YearlyGoal['mode']>('progress');
  const [targetAmountInput, setTargetAmountInput] = useState<number | ''>('');
  const [currentAmountInput, setCurrentAmountInput] = useState<number | ''>('');
  const [targetDateInput, setTargetDateInput] = useState('');
  const [completedInput, setCompletedInput] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [linkInput, setLinkInput] = useState<YearlyGoal['linkedTo']>(undefined);
  const [openRow, toggleRow] = useOpenRow(modalOpen);
  // Version 2.1: tapping Save/Add with something missing takes the person straight to it.
  const fieldErrors = useFieldErrors<'title' | 'date'>();
  const clearFieldError = fieldErrors.clear;
  const titleRef = useRef<any>(null);
  const navigation = useNavigation<any>();

  // Redesign: Add in the top bar adds a goal.
  useLayoutEffect(() => {
    if (formOnly) return;
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity onPress={openAddModal} accessibilityRole="button" accessibilityLabel="Add a goal" testID="goals-add" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={[headerButtonText, { color: colors.gold }]}>Add</Text>
        </TouchableOpacity>
      ),
    });
  });

  // The red message goes away as soon as the person changes something.
  useEffect(() => {
    clearFieldError();
  }, [titleInput, targetDateInput, modalOpen, clearFieldError]);

  // Cath, 2026-11-06: from the Calendar, due on the picked day.
  useFormOnly({ formOnly, addNonce, onFormClosed }, modalOpen, () => {
    openAddModal();
    if (addDate) setTargetDateInput(addDate);
  });

  // Cath, 2026-11-13: a form closed by a tap outside keeps what was typed (useFormDraft.tsx).
  const draft = useFormDraft('goal', { title: [titleInput, setTitleInput], description: [descriptionInput, setDescriptionInput], mode: [modeInput, setModeInput], targetAmount: [targetAmountInput, setTargetAmountInput], targetDate: [targetDateInput, setTargetDateInput] }, { editing: !!editingId, typed: titleInput.trim() !== '' || descriptionInput.trim() !== '' || targetAmountInput !== '' });
  const draftStartOver = () => { setTitleInput(''); setDescriptionInput(''); setModeInput('progress'); setTargetAmountInput(''); };

  if (!model) {
    return (
      <View style={[styles.container, styles.loadingContainer]}>
        <ActivityIndicator color={colors.accent ?? colors.gold} />
      </View>
    );
  }

  const goals: YearlyGoal[] = model.yearlyGoals ?? [];

  // For the form: the date in one line, and what the goal can follow (a pot, debt or loan).
  const targetDateLabel = targetDateInput ? new Date(targetDateInput + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Optional';
  const followOptions: { id: string; label: string }[] = [
    { id: 'none', label: 'Nothing' },
    ...(model.savingsGoals || []).map((p) => ({ id: `pot:${p.id}`, label: p.name || 'Pot' })),
    ...(model.debts || []).map((d) => ({ id: `debt:${d.id}`, label: d.creditorOrPerson || 'Debt' })),
    ...(model.loans || []).map((l) => ({ id: `loan:${l.id}`, label: l.name || 'Loan' })),
  ];
  const linkLabel = linkInput ? followOptions.find((o) => o.id === `${linkInput.kind}:${linkInput.id}`)?.label ?? 'Nothing' : 'Nothing';
  function pickFollow(v: string) {
    if (v === 'none') return setLinkInput(undefined);
    const i = v.indexOf(':');
    setLinkInput({ kind: v.slice(0, i) as 'pot' | 'debt' | 'loan', id: v.slice(i + 1) });
  }
  function confirmDeleteGoal() {
    Alert.alert('Delete this goal?', 'Cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => handleDeleteGoal() },
    ]);
  }

  function openAddModal(noDraft?: unknown) {
    setEditingId(null);
    setTitleInput('');
    setDescriptionInput('');
    setModeInput('progress');
    setTargetAmountInput('');
    setCurrentAmountInput('');
    setTargetDateInput('');
    setCompletedInput(false);
    setLinkInput(undefined);
    setErrorMsg('');
    setModalOpen(true);
    if (noDraft !== true) draft.restore(formOnly ? ['targetDate'] : []);
  }

  function openEditModal(g: YearlyGoal) {
    setEditingId(g.id);
    setTitleInput(g.title);
    setDescriptionInput(g.description ?? '');
    setModeInput(g.mode);
    setTargetAmountInput(typeof g.targetAmount === 'number' ? g.targetAmount : '');
    setCurrentAmountInput(typeof g.currentAmount === 'number' ? g.currentAmount : '');
    setTargetDateInput(g.targetDate ?? '');
    setCompletedInput(!!g.completed);
    setLinkInput(g.linkedTo);
    setErrorMsg('');
    setModalOpen(true);
  }

  function closeModal() {
    setModalOpen(false);
    setEditingId(null);
    setErrorMsg('');
  }

  async function handleSaveGoal() {
    if (!model) return;
    const trimmedTitle = titleInput.trim();
    if (!trimmedTitle) {
      setErrorMsg(''); fieldErrors.show('title', 'Give this goal a name.');
      return;
    }
    if (!isValidDateOrEmpty(targetDateInput)) {
      setErrorMsg(''); fieldErrors.show('date', 'Pick a target date.');
      return;
    }

    let targetAmount: number | '' = '';
    let currentAmount: number | '' = '';
    if (modeInput === 'progress') {
      targetAmount = targetAmountInput;
      currentAmount = currentAmountInput;
    }

    const currentList = model.yearlyGoals ?? [];
    let updatedList: YearlyGoal[];
    if (editingId) {
      updatedList = currentList.map((g) =>
        g.id === editingId
          ? {
              ...g,
              title: trimmedTitle,
              description: descriptionInput.trim(),
              mode: modeInput,
              targetAmount,
              currentAmount,
              targetDate: targetDateInput.trim(),
              completed: completedInput,
              completedDate: completedInput ? g.completedDate || todayISO() : undefined,
              linkedTo: modeInput === 'progress' ? linkInput : undefined,
            }
          : g
      );
    } else {
      const newGoal: YearlyGoal = {
        id: makeId('ygoal'),
        title: trimmedTitle,
        description: descriptionInput.trim(),
        mode: modeInput,
        targetAmount,
        currentAmount,
        targetDate: targetDateInput.trim(),
        completed: completedInput,
        completedDate: completedInput ? todayISO() : undefined,
        linkedTo: modeInput === 'progress' ? linkInput : undefined,
        createdAt: Date.now(),
      };
      updatedList = [...currentList, newGoal];
    }

    const updated: HouseholdModel = { ...model, yearlyGoals: updatedList };
    try {
      await saveModel(updated);
      if (!editingId) draft.used();
      showLeafTick(editingId ? 'Saved' : 'Added');
      if (!editingId) onAdded?.();
      closeModal();
    } catch (e) {
      setErrorMsg(notSaved('this goal'));
    }
  }

  async function handleDeleteGoal() {
    // H-21 (2026-10-22): the newest data, not the data from when the pop-up opened.
    const current = getModel() ?? model;
    if (!editingId || !current) return;
    const updated: HouseholdModel = {
      ...current,
      yearlyGoals: (current.yearlyGoals ?? []).filter((g) => g.id !== editingId),
    };
    try {
      await saveModel(updated);
      closeModal();
    } catch (e) {
      setErrorMsg(notDeleted('this goal'));
    }
  }

  async function performDeleteGoalById(id: string) {
    // H-21 (2026-10-22): the newest data, not the data from when the pop-up opened.
    const current = getModel() ?? model;
    if (!current) return;
    const updated: HouseholdModel = {
      ...current,
      yearlyGoals: (current.yearlyGoals ?? []).filter((g) => g.id !== id),
    };
    try {
      await saveModel(updated);
    } catch (e) {
      Alert.alert(...alertNotDeleted('this goal'));
    }
  }

  function handleSwipeDeleteGoal(goal: YearlyGoal) {
    Alert.alert(
      'Delete this goal?',
      'Deletes the goal. Cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => performDeleteGoalById(goal.id) },
      ]
    );
  }

  const isDone = (g: YearlyGoal) => {
    if (g.mode !== 'progress') return g.completed;
    const { current, target } = goalNumbers(g, model);
    return g.completed || (target > 0 && current >= target);
  };
  const doneCount = goals.filter(isDone).length;
  const progressGoals = goals.filter((g) => g.mode === 'progress');
  const checkGoals = goals.filter((g) => g.mode !== 'progress');
  const year = new Date().getFullYear();
  const daysLeft = Math.max(0, Math.round((new Date(year, 11, 31).getTime() - new Date(todayISO() + 'T00:00:00').getTime()) / 86400000));
  const RING = 2 * Math.PI * 27;

  async function toggleDone(g: YearlyGoal) {
    if (!model) return;
    hapticSelection();
    const on = !g.completed;
    await saveModel({ ...model, yearlyGoals: goals.map((x) => (x.id === g.id ? { ...x, completed: on, completedDate: on ? todayISO() : undefined } : x)) });
  }

  return (
    <View style={styles.container}>
      {!formOnly && <PullToRefreshScrollView contentContainerStyle={styles.scrollContent}>
        <View style={[styles.summaryCard, styles.ringCard]}>
          <GradientFill match={styles.summaryCard} />
          <Svg width={64} height={64} viewBox="0 0 64 64" accessibilityLabel={`${doneCount} of ${goals.length} goals done`}>
            <Circle cx={32} cy={32} r={27} fill="none" stroke={colors.navy4} strokeWidth={7} />
            {goals.length > 0 && (
              <Circle
                cx={32}
                cy={32}
                r={27}
                fill="none"
                stroke={colors.buttonFill}
                strokeWidth={7}
                strokeLinecap="round"
                strokeDasharray={`${(doneCount / goals.length) * RING} ${RING}`}
                transform="rotate(-90 32 32)"
              />
            )}
          </Svg>
          <View style={{ flex: 1 }}>
            <Text style={styles.ringTitle}>{goals.length > 0 ? `${doneCount} of ${goals.length} done` : 'No goals yet'}</Text>
            <Text style={styles.goalSub}>For {year} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left in the year</Text>
          </View>
        </View>

        {goals.length === 0 && <Text style={styles.emptyText}>Tap Add to add what you want to achieve this year.</Text>}

        {progressGoals.length > 0 && (
          <>
            <Text style={styles.groupHeader}>Tracking progress</Text>
            <View style={styles.listGroup}>
              <GradientFill match={styles.listGroup} />
              {progressGoals.map((g, rowIndex) => {
                const lp = linkedProgress(g, model);
                const { current, target } = goalNumbers(g, model);
                const pct = goalPct(g, model);
                const isDebt = g.linkedTo && g.linkedTo.kind !== 'pot';
                const parts: string[] = [];
                if (isDebt && lp) parts.push(`${formatPeso(current)} of ${formatPeso(target)} paid`);
                else if (target > 0) parts.push(`of ${formatPeso(target)}`);
                if (lp?.label) parts.push(lp.label);
                if (g.targetDate) parts.push(`by ${shortDate(g.targetDate)}`);
                return (
                  <SwipeableRow key={g.id} enabled={Boolean(model.settings.swipeToDeleteEnabled)} onDelete={() => handleSwipeDeleteGoal(g)} testID={`goal-swipe-${g.id}`} flat>
                    <TouchableOpacity style={[styles.goalRow, rowIndex > 0 && styles.rowDivider, { flexDirection: 'column', alignItems: 'stretch' }]} activeOpacity={0.7} onPress={() => openEditModal(g)}>
                      <GradientFill match={[styles.goalRow, rowIndex > 0 && styles.rowDivider]} />
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                        <Text style={[styles.goalTitle, { flex: 1 }]} numberOfLines={2}>{g.title || 'Untitled goal'}</Text>
                        <Text style={[styles.goalAmount, { color: isDebt ? colors.negative : colors.saving }]}>
                          {isDebt && lp ? `${formatPeso(lp.left ?? 0)} left` : formatPeso(current)}
                        </Text>
                      </View>
                      {(parts.length > 0 || who.others(g.addedBy)) && <Text style={styles.goalSub}>{[...parts, who.others(g.addedBy) ? `added by ${who.nameOf(g.addedBy)}` : ''].filter(Boolean).join(' · ')}</Text>}
                      {target > 0 && (
                        <View style={styles.progressTrack}>
                          <View style={[styles.progressFill, { width: `${pct}%` }]} />
                        </View>
                      )}
                    </TouchableOpacity>
                  </SwipeableRow>
                );
              })}
            </View>
          </>
        )}

        {checkGoals.length > 0 && (
          <>
            <Text style={styles.groupHeader}>Checklist</Text>
            <View style={styles.listGroup}>
              <GradientFill match={styles.listGroup} />
              {checkGoals.map((g, rowIndex) => (
                <SwipeableRow key={g.id} enabled={Boolean(model.settings.swipeToDeleteEnabled)} onDelete={() => handleSwipeDeleteGoal(g)} testID={`goal-swipe-${g.id}`} flat>
                  <View style={[styles.goalRow, rowIndex > 0 && styles.rowDivider]}>
                    <GradientFill match={[styles.goalRow, rowIndex > 0 && styles.rowDivider]} />
                    <TouchableOpacity
                      onPress={() => toggleDone(g)}
                      style={[styles.check, g.completed && { backgroundColor: colors.buttonFill, borderColor: colors.buttonFill }]}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: g.completed }}
                      accessibilityLabel={`Mark ${g.title} as done`}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      {g.completed && <Ionicons name="checkmark" size={15} color={colors.onButton} />}
                    </TouchableOpacity>
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => openEditModal(g)} accessibilityRole="button">
                      <Text style={[styles.goalTitle, g.completed && styles.goalTitleDone]} numberOfLines={2}>{g.title || 'Untitled goal'}</Text>
                      <Text style={styles.goalSub}>
                        {g.completed ? (g.completedDate ? `Done in ${monthName(g.completedDate)}` : 'Done') : g.targetDate ? `By ${shortDate(g.targetDate)}` : g.description || 'No date'}{who.by(g.addedBy)}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </SwipeableRow>
              ))}
            </View>
          </>
        )}
        {goals.length > 0 && <Text style={styles.groupFooter}>A goal can track an amount or just be ticked off. Tap a goal to edit it.</Text>}
      </PullToRefreshScrollView>}

      <BottomSheet
        visible={modalOpen}
        onClose={() => { draft.keep(); closeModal(); }}
        grouped
        header={<SheetBar title={editingId ? 'Edit goal' : 'New goal'} onCancel={() => { draft.discard(); closeModal(); }} onDone={handleSaveGoal} doneLabel={editingId ? 'Save' : 'Add'} />}
      >
        <DraftBanner draft={draft} onStartOver={draftStartOver} />
        {/* Voice entry (mockup V, Cath 2026-10-30). */}
        <FormGroup>
          <Guided {...fieldErrors.props('title')} focusRef={titleRef}>
            <InputRow mark="required" label="Name" value={titleInput} onChangeText={setTitleInput} placeholder="e.g. Pay off credit card" autoFocus={!editingId} testID="goal-name-input" inputRef={titleRef} invalid={fieldErrors.field === 'title'} />
          </Guided>
          <InputRow mark="optional" label="Description" value={descriptionInput} onChangeText={setDescriptionInput} placeholder="e.g. Before the holidays" />
        </FormGroup>

        <SegmentedControl<YearlyGoal['mode']>
          accessibilityLabel="Goal type"
          options={[{ id: 'progress', label: 'Track progress' }, { id: 'checklist', label: 'Checklist' }]}
          value={modeInput}
          onChange={setModeInput}
          style={{ marginBottom: 20 }}
        />

        {modeInput === 'progress' ? (
          <>
            <GroupLabel>Progress</GroupLabel>
            <FormGroup>
              <AmountRow mark="optional" label="Target amount" value={targetAmountInput} onChange={setTargetAmountInput} />
              {!linkInput && <AmountRow mark="optional" label="So far" value={currentAmountInput} onChange={setCurrentAmountInput} />}
              <Guided {...fieldErrors.props('date')} onShow={() => { if (openRow !== 'date') toggleRow('date'); }}>
              <PickerRow mark="optional" label="Target date" value={targetDateLabel} open={openRow === 'date'} invalid={fieldErrors.field === 'date'} onToggle={() => toggleRow('date')} testID="goal-target-date-row">
                <DateField value={targetDateInput} onChange={setTargetDateInput} placeholder="Pick a date" clearable testID="goal-target-date-field" />
              </PickerRow>
              </Guided>
              <PickerRow mark="optional" label="Follow" value={linkLabel} open={openRow === 'follow'} onToggle={() => toggleRow('follow')}>
                <Choices options={followOptions} value={linkInput ? `${linkInput.kind}:${linkInput.id}` : 'none'} onChange={pickFollow} />
              </PickerRow>
            </FormGroup>
            <Footnote>
              {linkInput?.kind === 'pot'
                ? 'Progress comes from what is saved in this pot.'
                : linkInput
                  ? 'Progress is how much of it you have paid off. Set the target to the full amount you started with.'
                  : 'Follow a pot or debt and the goal moves on its own, or type the amounts yourself.'}
            </Footnote>
          </>
        ) : (
          <>
            <FormGroup>
              <Guided {...fieldErrors.props('date')} onShow={() => { if (openRow !== 'date') toggleRow('date'); }}>
              <PickerRow mark="optional" label="Target date" value={targetDateLabel} open={openRow === 'date'} invalid={fieldErrors.field === 'date'} onToggle={() => toggleRow('date')} testID="goal-target-date-row">
                <DateField value={targetDateInput} onChange={setTargetDateInput} placeholder="Pick a date" clearable testID="goal-target-date-field" />
              </PickerRow>
              </Guided>
              {!!editingId && <SwitchRow label="Done" value={completedInput} onChange={setCompletedInput} />}
            </FormGroup>
            <Footnote>A simple goal you tick off when it's done.</Footnote>
          </>
        )}

        <ErrorNote text={errorMsg} />
        {editingId && <Button label="Delete goal" variant="destructive" onPress={confirmDeleteGoal} />}
      </BottomSheet>
    </View>
  );
}

function makeStyles(colors: any) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: 'transparent',
    },
    loadingContainer: { alignItems: 'center', justifyContent: 'center' },
    scrollContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40 },
    // Redesign styles
    listGroup: { backgroundColor: colors.navy3, borderRadius: 12, overflow: 'hidden', marginBottom: 12 },
    summaryCard: { backgroundColor: colors.navy3, borderRadius: 12, padding: 16, marginBottom: 20 },
    ringCard: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    ringTitle: { fontSize: 22, fontWeight: '700', color: colors.ink },
    groupHeader: { fontSize: 13, fontWeight: '600', color: colors.inkDim, textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 6, marginHorizontal: 16 },
    groupFooter: { fontSize: 13, color: colors.inkDim, marginTop: -6, marginBottom: 12, marginHorizontal: 16 },
    check: { width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: colors.inkDim, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.navy4 },
    emptyText: { fontSize: 15, color: colors.inkDim, marginBottom: 12, textAlign: 'center' },
    goalRow: {
      backgroundColor: colors.navy3,
      minHeight: 60,
      paddingVertical: 10,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
    },
    goalTitle: { fontSize: 17, fontWeight: '500', color: colors.ink, flexShrink: 1 },
    goalTitleDone: { color: '#10b981' },
    goalSub: { fontSize: 13, color: colors.inkDim, marginTop: 1 },
    goalAmount: { fontSize: 17, fontWeight: '600', color: colors.planned },
    progressTrack: {
      height: 6,
      backgroundColor: colors.navy2,
      borderRadius: 999,
      marginTop: 8,
      overflow: 'hidden',
    },
    progressFill: { height: '100%', backgroundColor: colors.planned, borderRadius: 999 },
    errorText: { fontSize: 12, color: colors.error, marginBottom: 10 },
  });
}
