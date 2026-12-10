import React, { useLayoutEffect, useState } from 'react';
import { goToMain } from '../navigation/goToMain';
import { KeyboardAwareScrollView } from '../components/KeyboardAwareScrollView';
import { alertNotSaved } from '../messages';
import { View, ScrollView, StyleSheet, Alert } from 'react-native';
import { TouchableOpacity } from '../components/Tap';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../components/AppText';
import { headerButtonText } from '../navigation/LargeHeader';
import GradientFill from '../components/GradientFill';
import { useTheme } from '../ThemeContext';
import { useData } from '../DataContext';
import { formatPeso } from '../balanceProjection';
import { accountLabel } from '../transactionActions';
import type { ThemeColors } from '../theme';
import type { HouseholdModel, PaymentMethod } from '../types';
import ChoiceSheet from '../components/ChoiceSheet';
import AccountPicker from '../components/AccountPicker';
import { approveReviewed, needsAccount, recordReviewedOnly, setReviewAccount } from '../reviewAccount';
import { isBackDated } from '../backDated';
import { dateText } from '../dateUtils';

// Redesign: "To review", from the Finance Flow mockup. Spending whose category wasn't
// picked by hand (filled in by a rule, or imported) waits here. "Looks right" accepts
// it, "Change" opens the edit form, "Approve all" accepts everything at once.
// H-100 (Cath, 2026-12-10, mockup review-account B): every card shows its Account. With none,
// it says "Pick one" (opens the account list) and Looks right stays faded until one is picked;
// "Just record it" in the list keeps it with no account. Approve all skips those rows.

export function reviewCount(model: HouseholdModel | null): number {
  return (model?.manualTransactions || []).filter((t) => t.needsReview).length;
}

export default function ReviewScreen() {
  const { colors } = useTheme();
  const { model, saveModel } = useData();
  const navigation = useNavigation<any>();
  const styles = makeStyles(colors);
  const items = (model?.manualTransactions || []).filter((t) => t.needsReview).sort((a, b) => (a.date < b.date ? 1 : -1));

  const [pickId, setPickId] = useState<string | null>(null);
  const [takeOff, setTakeOff] = useState(false);
  const picking = pickId ? items.find((t) => t.id === pickId) : undefined;

  async function save(next: HouseholdModel) {
    try {
      await saveModel(next);
    } catch {
      Alert.alert(...alertNotSaved('this change'));
    }
  }

  async function approve(ids: string[]) {
    if (!model) return;
    const { model: next, skipped } = approveReviewed(model, ids);
    await save(next);
    if (skipped > 0 && ids.length > 1) {
      Alert.alert(
        skipped === 1 ? '1 still needs an account' : `${skipped} still need an account`,
        'Tap Pick one on each, or choose Just record it there to keep it with no account.'
      );
    }
  }

  function openPick(id: string) {
    setTakeOff(false);
    setPickId(id);
  }

  async function pick(pm: PaymentMethod) {
    if (!model || !pickId) return;
    const id = pickId;
    setPickId(null);
    await save(setReviewAccount(model, id, pm, takeOff));
  }

  async function recordOnly() {
    if (!model || !pickId) return;
    const id = pickId;
    setPickId(null);
    await save(recordReviewedOnly(model, id));
  }

  useLayoutEffect(() => {
    navigation.setOptions({
      headerBackTitle: 'Transactions',
      headerRight: items.length
        ? () => (
            <TouchableOpacity onPress={() => approve(items.map((t) => t.id))} accessibilityRole="button">
              <Text style={[headerButtonText, { color: colors.gold }]}>Approve all</Text>
            </TouchableOpacity>
          )
        : undefined,
    });
  });

  if (items.length === 0) {
    return (
      <View style={styles.done}>
        <View style={styles.doneIcon}>
          <GradientFill match={styles.doneIcon} />
          <Ionicons name="checkmark" size={32} color={colors.gold} />
        </View>
        <Text style={styles.doneTitle}>All caught up</Text>
        <Text style={styles.doneSub}>New spending will show up here to check.</Text>
      </View>
    );
  }

  return (
    <KeyboardAwareScrollView pageBounce contentContainerStyle={styles.content}>
      <Text style={styles.intro}>Check the category on new spending. One tap if it's right.</Text>
      {items.map((t) => (
        <View key={t.id} style={styles.card}>
          <GradientFill match={styles.card} />
          <View style={styles.top}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>{t.label}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {[t.date, model ? accountLabel(model, t.paymentMethod) : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
            <Text style={[styles.amount, { color: t.direction === 'in' ? colors.positive : colors.negative }]}>
              {t.direction === 'in' ? '+' : '−'}
              {formatPeso(t.amount)}
            </Text>
          </View>
          <TouchableOpacity style={styles.catRow} onPress={() => openPick(t.id)} accessibilityRole="button" testID={`review-account-${t.id}`}>
            <Text style={styles.catLabel}>Account</Text>
            {model && !needsAccount(model, t) ? (
              <Text style={styles.catValue}>{accountLabel(model, t.paymentMethod)}</Text>
            ) : (
              <Text style={[styles.catValue, { color: colors.gold, fontWeight: '700' }]}>Pick one ›</Text>
            )}
          </TouchableOpacity>
          <View style={[styles.catRow, styles.nextRow]}>
            <Text style={styles.catLabel}>Category</Text>
            <Text style={styles.catValue}>{t.category || 'Uncategorized'}</Text>
          </View>
          {!!t.reviewWhy && <Text style={styles.why}>{t.reviewWhy}</Text>}
          <View style={styles.buttons}>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: colors.buttonFill }, !!model && needsAccount(model, t) && { opacity: 0.45 }]}
              onPress={() => approve([t.id])}
              disabled={!!model && needsAccount(model, t)}
              accessibilityRole="button"
              accessibilityState={{ disabled: !!model && needsAccount(model, t) }}
              testID={`review-ok-${t.id}`}
            >
              <GradientFill color={colors.buttonFill} strength={0.18} />
              <Text style={[styles.btnText, { color: colors.onButton }]}>Looks right</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: colors.accentTint }]}
              onPress={() => goToMain(navigation, { screen: 'Transactions', params: { editId: t.id, editNonce: Date.now() } })}
              accessibilityRole="button"
            >
              <GradientFill match={[styles.btn, { backgroundColor: colors.accentTint }]} />
              <Text style={[styles.btnText, { color: colors.gold }]}>Change</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
      <ChoiceSheet visible={!!picking} title="Which account?" onClose={() => setPickId(null)} testID="review-account-list">
        {!!picking && !!model && (
          <>
            <Text style={styles.sheetSub}>
              {picking.label} · {picking.direction === 'in' ? '+' : '−'}
              {formatPeso(picking.amount)} · {dateText(new Date(picking.date + 'T00:00:00'))}
            </Text>
            {isBackDated(model, picking.date) && (
              <View style={[styles.balanceNote, { backgroundColor: colors.indigoBg }]}>
                <Text style={{ fontSize: 14, lineHeight: 20, color: colors.ink }}>
                  Your balances were updated on {dateText(new Date((model.balanceAccounts.asOfDate as string) + 'T00:00:00'))}, so this is already in them. Your balance won't change.
                </Text>
                <TouchableOpacity onPress={() => setTakeOff((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: takeOff }} style={styles.checkRow} testID="review-takeoff">
                  <View style={[styles.check, { borderColor: colors.gold, backgroundColor: takeOff ? colors.gold : 'transparent' }]}>
                    {takeOff && <Ionicons name="checkmark" size={13} color={colors.onButton} />}
                  </View>
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gold, flexShrink: 1 }}>
                    {picking.direction === 'in' ? "It isn't included, add it to my balance" : "It isn't included, take it off my balance"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            <AccountPicker
              model={model}
              direction={picking.direction}
              amount={picking.amount}
              value={needsAccount(model, picking) ? undefined : picking.paymentMethod}
              onChange={pick}
              excludeTxnId={picking.id}
              mark="required"
              noLabel
            />
            <TouchableOpacity style={styles.justRow} onPress={recordOnly} accessibilityRole="button" testID="review-just-record">
              <GradientFill match={styles.justRow} />
              <Text style={styles.justTitle}>Just record it</Text>
              <Text style={styles.justSub}>No account, no balance change</Text>
            </TouchableOpacity>
          </>
        )}
      </ChoiceSheet>
    </KeyboardAwareScrollView>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    content: { paddingHorizontal: 16, paddingBottom: 40 },
    intro: { fontSize: 15, color: colors.inkDim, marginBottom: 16, marginLeft: 4 },
    card: { backgroundColor: colors.navy3, borderRadius: 12, padding: 16, marginBottom: 12 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    name: { fontSize: 17, fontWeight: '600', color: colors.ink },
    meta: { fontSize: 13, color: colors.inkDim, marginTop: 1 },
    amount: { fontSize: 17, fontWeight: '600' },
    catRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.navy4 },
    catLabel: { fontSize: 15, color: colors.inkDim },
    nextRow: { marginTop: 0, paddingTop: 10, borderTopWidth: 0 },
    sheetSub: { fontSize: 13, color: colors.inkDim, textAlign: 'center', marginTop: -4 },
    balanceNote: { borderRadius: 12, padding: 12 },
    checkRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
    check: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    justRow: { backgroundColor: colors.navy2, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12 },
    justTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
    justSub: { fontSize: 12, color: colors.inkDim, marginTop: 1 },
    catValue: { fontSize: 15, fontWeight: '600', color: colors.ink },
    why: { fontSize: 13, color: colors.inkDim, marginTop: 4 },
    buttons: { flexDirection: 'row', gap: 10, marginTop: 14 },
    btn: { overflow: 'hidden', flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    btnText: { fontSize: 15, fontWeight: '600' },
    done: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, paddingBottom: 120 },
    doneIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
    doneTitle: { fontSize: 22, fontWeight: '700', color: colors.ink },
    doneSub: { fontSize: 15, color: colors.inkDim, marginTop: 6, textAlign: 'center' },
  });
}
