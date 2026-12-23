import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TouchableOpacity } from './Tap';
import { Text } from './AppText';
import { useTheme } from '../ThemeContext';
import { formatPeso } from '../balanceProjection';
import { dateText } from '../dateUtils';
import { isBackDated } from '../backDated';
import type { HouseholdModel, ManualTransaction, PaymentMethod } from '../types';
import BottomSheet from './BottomSheet';
import AccountPicker from './AccountPicker';
import GradientFill from './GradientFill';

// H-100, look A (mockup "To review: pick the account"): "Looks right" on a row with no account
// brings up the account list. Picking one sets it and accepts the row in one go.
type Props = {
  model: HouseholdModel;
  txn: ManualTransaction | null; // open while there is one
  onClose: () => void;
  onPick: (txn: ManualTransaction, pm: PaymentMethod | null, takeOff: boolean) => void;
};
const day = (iso: string) => dateText(new Date(iso + 'T00:00:00'));

export default function ReviewAccountSheet({ model, txn, onClose, onPick }: Props) {
  const { colors } = useTheme();
  const [takeOff, setTakeOff] = useState(false);
  // Keeps the row's words while the sheet slides away.
  const last = useRef<ManualTransaction | null>(txn);
  if (txn) last.current = txn;
  const t = last.current;
  const done = useRef(false); // a second quick tap while it closes is ignored
  useEffect(() => {
    if (!txn) return;
    done.current = false;
    setTakeOff(false);
  }, [txn?.id]);

  const pick = (pm: PaymentMethod | null) => {
    if (!t || done.current) return;
    done.current = true;
    onPick(t, pm, !!pm && takeOff);
  };
  const moneyIn = t?.direction === 'in';

  return (
    <BottomSheet visible={!!txn} onClose={onClose} grouped title="Which account?" testID="review-account-sheet">
      {!!t && (
        <View style={{ paddingBottom: 24 }}>
          <Text style={[styles.sub, { color: colors.inkDim }]}>
            {`${t.label} · ${moneyIn ? '+' : '−'}${formatPeso(t.amount)} · ${day(t.date)}`}
          </Text>
          {isBackDated(model, t.date) && (
            <View style={[styles.note, { backgroundColor: colors.indigoBg }]}>
              <Text style={{ fontSize: 14, lineHeight: 20, color: colors.ink }}>
                Your balances were updated on {day(model.balanceAccounts.asOfDate as string)}, so this is already in them. Your balance won't change.
              </Text>
              <TouchableOpacity onPress={() => setTakeOff((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: takeOff }} style={styles.tick} testID="review-takeoff">
                <View style={[styles.check, { borderColor: colors.gold, backgroundColor: takeOff ? colors.gold : 'transparent' }]}>
                  {takeOff && <Ionicons name="checkmark" size={13} color={colors.onButton} />}
                </View>
                <Text style={{ fontSize: 14, fontWeight: '700', color: colors.gold, flexShrink: 1 }}>
                  {moneyIn ? "It isn't included, add it to my balance" : "It isn't included, take it off my balance"}
                </Text>
              </TouchableOpacity>
            </View>
          )}
          <AccountPicker noLabel mark="optional" model={model} direction={t.direction} amount={t.amount} value={undefined} excludeTxnId={t.id} onChange={pick} />
          <TouchableOpacity onPress={() => pick(null)} accessibilityRole="button" testID="review-just-record" style={[styles.just, { backgroundColor: colors.navy2 }]}>
            <GradientFill match={[styles.just, { backgroundColor: colors.navy2 }]} />
            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.ink }}>Just record it</Text>
            <Text style={{ fontSize: 13, color: colors.inkDim, marginTop: 1 }}>No account, no balance change</Text>
          </TouchableOpacity>
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sub: { fontSize: 14, textAlign: 'center', marginBottom: 12 },
  note: { borderRadius: 14, padding: 12, marginBottom: 12 },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  just: { overflow: 'hidden', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, minHeight: 54, justifyContent: 'center' },
});
