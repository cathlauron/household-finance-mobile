import React, { useEffect, useRef, useState } from 'react';
import { animateNextLayout } from '../animateLayout';
import { dateText } from '../dateUtils';
import AppSwitch from './AppSwitch';
import DateField from './DateField';
import { getNextDueDate, RecurringType, recentOccurrences } from '../recurrence';
import { View, StyleSheet, ScrollView, KeyboardTypeOptions, Platform } from 'react-native';
import { TouchableOpacity } from './Tap';
import { Ionicons } from '@expo/vector-icons';
import { Text, TextInput } from './AppText';
import AmountInput from './AmountInput';
import { useTheme } from '../ThemeContext';
import { hapticSelection } from '../haptics';
import { cardColor } from './CardFace';
import ChoiceSheet from './ChoiceSheet';
import type { HouseholdModel, PaymentMethod } from '../types';
import type { ThemeColors } from '../theme';

// Approved "Option 2: simple" forms (Forms Redesign canvas, 2026-10-15): the big amount
// at the top, then one white list of rows (label on the left, value on the right, like
// iPhone Settings). Tapping a row opens its choices right under it; tap again to close.
// Extras live under "More details". One short grey line at the bottom says what happens.

// Top bar of a sheet: Cancel / title / Done. `doneDisabled` fades Done until the form is
// ready; `hideCancel` leaves just the title and Done (e.g. a final "all done" step).
export function SheetBar({ title, onCancel, onDone, doneLabel, busy, doneDisabled, hideCancel }: { title: string; onCancel: () => void; onDone: () => void; doneLabel: string; busy?: boolean; doneDisabled?: boolean; hideCancel?: boolean }) {
  const { colors } = useTheme();
  const off = !!busy || !!doneDisabled;
  // H-10 (2026-10-22): a quick second tap on Save / Add (while the form is closing) is
  // ignored, so an entry can't be added twice. A tap more than 0.8 s later works again.
  const lastDoneAt = useRef(0);
  const done = () => {
    const now = Date.now();
    if (now - lastDoneAt.current < 800) return;
    lastDoneAt.current = now;
    onDone();
  };
  return (
    <View style={bar.row}>
      <TouchableOpacity onPress={onCancel} disabled={hideCancel} accessibilityRole="button" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={bar.side}>
        {!hideCancel && <Text style={[bar.btn, { color: colors.gold }]}>Cancel</Text>}
      </TouchableOpacity>
      <Text style={[bar.title, { color: colors.ink }]} numberOfLines={1}>{title}</Text>
      <TouchableOpacity onPress={done} disabled={off} accessibilityRole="button" accessibilityState={{ disabled: off }} testID="simple-form-done" hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={[bar.side, { alignItems: 'flex-end' }]}>
        <Text style={[bar.btn, { color: colors.gold, fontWeight: '700', opacity: off ? 0.4 : 1 }]}>{doneLabel}</Text>
      </TouchableOpacity>
    </View>
  );
}

// A password typed in a form row: label on the left, dots on the right, eye to show it.
export function PasswordRow({ label, value, onChangeText, placeholder, autoFocus, testID }: { label: string; value: string; onChangeText: (t: string) => void; placeholder?: string; autoFocus?: boolean; testID?: string }) {
  const { colors } = useTheme();
  const s = rowStyles(colors);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={s.row}>
      {/* A password box can never be left empty, so it always carries the red *. */}
      <MarkedLabel text={label} mark="required" style={[s.label, { width: 100 }]} />
      <TextInput
        testID={testID}
        autoFocus={autoFocus}
        style={s.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkFaint}
        secureTextEntry={hidden}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TouchableOpacity onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityLabel={hidden ? 'Show password' : 'Hide password'}>
        <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.inkFaint} />
      </TouchableOpacity>
    </View>
  );
}

// Icon in a soft circle, a title and a line of explanation, centred at the top of a sheet.
// A 4-6 digit PIN in a form row, with a show/hide eye (PIN setup sheet).
export function PinRow({ label, value, onChangeText, autoFocus, testID }: { label: string; value: string; onChangeText: (t: string) => void; autoFocus?: boolean; testID?: string }) {
  const { colors } = useTheme();
  const s = rowStyles(colors);
  const [hidden, setHidden] = useState(true);
  return (
    <View style={s.row}>
      <MarkedLabel text={label} mark="required" style={[s.label, { width: 122 }]} />
      <TextInput
        testID={testID}
        autoFocus={autoFocus}
        style={s.input}
        value={value}
        onChangeText={(t) => onChangeText(t.replace(/[^0-9]/g, '').slice(0, 6))}
        placeholder="4 to 6 digits"
        placeholderTextColor={colors.inkFaint}
        secureTextEntry={hidden}
        keyboardType="number-pad"
        maxLength={6}
      />
      <TouchableOpacity onPress={() => setHidden((h) => !h)} hitSlop={10} accessibilityLabel={hidden ? 'Show PIN' : 'Hide PIN'}>
        <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.inkFaint} />
      </TouchableOpacity>
    </View>
  );
}

export function SheetHero({ icon, title, sub, tone = 'accent' }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; sub?: string; tone?: 'accent' | 'ok' }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: 12, marginBottom: 20 }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: tone === 'ok' ? colors.okBg : colors.accentTint, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={26} color={tone === 'ok' ? colors.ok : colors.gold} />
      </View>
      <Text style={{ fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 12, textAlign: 'center' }}>{title}</Text>
      {!!sub && <Text style={{ fontSize: 15, lineHeight: 20, color: colors.inkDim, marginTop: 4, textAlign: 'center' }}>{sub}</Text>}
    </View>
  );
}

const bar = StyleSheet.create({
  side: { minWidth: 64 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 2, paddingBottom: 8, gap: 12 },
  btn: { fontSize: 17 },
  title: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
});

export { MarkedLabel } from './MarkedLabel';
export type { FieldMark } from './MarkedLabel';
import { MarkedLabel, FieldMark } from './MarkedLabel';

// The one big number at the top of the form.
export function BigAmount({ label, value, onChange, color, autoFocus, focusRef, invalid, mark }: { label: string; value: number | ''; onChange: (v: number | '') => void; color: string; autoFocus?: boolean; focusRef?: React.Ref<{ focus: () => void }>; invalid?: boolean; mark?: FieldMark }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingTop: 4, paddingBottom: 16 }}>
      <MarkedLabel text={label} mark={mark} style={{ fontSize: 13, color: invalid ? colors.error : colors.inkDim, fontWeight: invalid ? '700' : undefined }} />
      <AmountInput
        autoFocus={autoFocus}
        focusRef={focusRef}
        centered
        value={value}
        onChangeAmount={onChange}
        style={{ backgroundColor: 'transparent', justifyContent: 'center', minHeight: 60, marginBottom: 0 }}
        inputStyle={{ fontSize: 40, fontWeight: '800', textAlign: 'center', flex: 0, minWidth: 140, color }}
      />
    </View>
  );
}

// A white group of rows with thin lines between them.
export function FormGroup({ children, style }: { children: React.ReactNode; style?: any }) {
  const { colors } = useTheme();
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={[{ backgroundColor: colors.navy3, borderRadius: 16, overflow: 'hidden', marginBottom: 20 }, style]}>
      {items.map((child, i) => (
        <View key={i} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.navy4 } : undefined}>
          {child}
        </View>
      ))}
    </View>
  );
}

export function InputRow({ label, value, onChangeText, placeholder, autoFocus, keyboardType, testID, inputRef, invalid, mark }: { label: string; value: string; onChangeText: (t: string) => void; placeholder?: string; autoFocus?: boolean; keyboardType?: KeyboardTypeOptions; testID?: string; inputRef?: React.Ref<any>; invalid?: boolean; mark?: FieldMark }) {
  const { colors } = useTheme();
  const s = rowStyles(colors);
  return (
    <View style={s.row}>
      {/* Review 10-27: the label keeps its width (like a picker row's), and typed values end
          where the values with an arrow end, so the whole form shares one right edge. */}
      <MarkedLabel text={label} mark={mark} style={[s.label, s.pickLabel, invalid && { color: colors.error, fontWeight: '700' }]} />
      <TextInput
        ref={inputRef}
        testID={testID}
        autoFocus={autoFocus}
        style={s.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkFaint}
        keyboardType={keyboardType}
      />
    </View>
  );
}

export function AmountRow({ label, value, onChange, placeholder, mark }: { label: string; value: number | ''; onChange: (v: number | '') => void; placeholder?: string; mark?: FieldMark }) {
  const { colors } = useTheme();
  const s = rowStyles(colors);
  return (
    <View style={s.row}>
      <MarkedLabel text={label} mark={mark} style={[s.label, s.pickLabel]} />
      <AmountInput
        value={value}
        onChangeAmount={onChange}
        placeholder={placeholder ?? '0.00'}
        style={{ flex: 1, backgroundColor: 'transparent', marginBottom: 0, minHeight: 44, paddingHorizontal: 0, justifyContent: 'flex-end', marginRight: 22 }}
        // Cath 2026-10-27 ("not aligned"): the ₱ sits right next to the amount, not far left of it.
        // (On the phone the box grows with the number; a web box doesn't, so it gets room.)
        inputStyle={{ textAlign: 'right', flex: 0, minWidth: Platform.OS === 'web' ? 110 : 44, paddingLeft: 2 }}
      />
    </View>
  );
}

// A row that opens its choices right underneath when tapped.
export function PickerRow({
  label,
  value,
  dot,
  open,
  onToggle,
  children,
  testID,
  invalid,
  mark,
  tag,
}: {
  label: string;
  value: string;
  invalid?: boolean;
  mark?: FieldMark;
  dot?: string | null;
  open: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
  testID?: string;
  // H-46: a small tag after the value ("Suggested" when it was guessed for you).
  tag?: string;
}) {
  const { colors } = useTheme();
  const s = rowStyles(colors);
  // H-46 (Cath, 2026-10-29, canvas E2): a row whose choices are a list (Choices, account lists)
  // is a real dropdown: its choices rise from the bottom in their own list, and picking one
  // closes it. Rows with dates or typing only stay as they were (they open below the row).
  const kids = React.Children.toArray(children);
  const hasDate = kids.some((k) => React.isValidElement(k) && (k.type === DateField || k.type === DayStrip || k.type === ScheduleChoices));
  const isList = !hasDate && kids.some((k) => React.isValidElement(k) && (k.type as any)?.listChoice);
  if (isList) {
    return (
      <View>
        <TouchableOpacity style={s.row} onPress={() => { hapticSelection(); onToggle(); }} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={testID}>
          <MarkedLabel text={label} mark={mark} style={[s.label, s.pickLabel, invalid && { color: colors.error, fontWeight: '700' }]} />
          <View style={s.valueBox}>
            {!!dot && <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: dot, marginRight: 6 }} />}
            <Text style={s.value} numberOfLines={1}>{value}</Text>
            {!!tag && <Text style={[s.tag, { color: colors.gold, backgroundColor: colors.accentTint }]} testID={testID ? `${testID}-tag` : undefined}>{tag}</Text>}
          </View>
          <Ionicons name="chevron-expand" size={16} color={colors.inkFaint} style={{ marginLeft: 6 }} />
        </TouchableOpacity>
        <ChoiceSheet visible={open} title={label} onClose={onToggle} testID={testID ? `${testID}-list` : undefined}>
          {kids.map((k) => (React.isValidElement(k) && (k.type as any)?.listChoice ? React.cloneElement(k as React.ReactElement<any>, { variant: 'list', onPicked: onToggle }) : k))}
        </ChoiceSheet>
      </View>
    );
  }
  return (
    <View>
      <TouchableOpacity style={s.row} onPress={() => { hapticSelection(); animateNextLayout(); onToggle(); }} accessibilityRole="button" accessibilityState={{ expanded: open }} testID={testID}>
        {/* 2026-10-27 (Cath's screenshot: "Dates (optional)" one letter per line): the label
            keeps its own width (up to 60%, wrapping by words) and a long value shrinks
            instead, ending in "…". */}
        <MarkedLabel text={label} mark={mark} style={[s.label, s.pickLabel, invalid && { color: colors.error, fontWeight: '700' }]} />
        {/* Cath 2026-10-27 ("forms look messy"): the value takes all the room left, so every
            value and chevron lines up on the right edge, whatever the label's length. */}
        <View style={s.valueBox}>
          {!!dot && <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: dot, marginRight: 6 }} />}
          <Text style={s.value} numberOfLines={1}>{value}</Text>
        </View>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={colors.inkFaint} style={{ marginLeft: 6 }} />
      </TouchableOpacity>
      {open && <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>{children}</View>}
    </View>
  );
}

export function SwitchRow({ label, value, onChange, testID }: { label: string; value: boolean; onChange: (v: boolean) => void; testID?: string }) {
  const { colors } = useTheme();
  const s = rowStyles(colors);
  return (
    <View style={s.row}>
      <Text style={[s.label, { flex: 1 }]}>{label}</Text>
      <AppSwitch testID={testID} value={value} onValueChange={(v) => { hapticSelection(); onChange(v); }} trackColor={{ true: colors.buttonFill, false: colors.navy4 }} />
    </View>
  );
}

// A small grey caps label above a group ("CHECKLIST").
export function GroupLabel({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ fontSize: 13, color: colors.inkDim, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 6, marginHorizontal: 16 }}>{children}</Text>;
}

// The one big number at the top when it adds itself up (not typed): a trip budget, a meal total.
export function BigTotal({ label, value, sub, color }: { label: string; value: string; sub?: string; color: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingTop: 4, paddingBottom: 16 }}>
      <Text style={{ fontSize: 13, color: colors.inkDim }}>{label}</Text>
      <Text style={{ fontSize: 40, fontWeight: '800', color, marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {!!sub && <Text style={{ fontSize: 13, color: colors.inkDim, marginTop: 2 }}>{sub}</Text>}
    </View>
  );
}

export function Footnote({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text style={{ fontSize: 13, lineHeight: 18, color: colors.inkDim, marginTop: -10, marginBottom: 16, marginHorizontal: 16 }}>{children}</Text>;
}

// Chips for picking one option inside an open row.
export function Choices<T extends string>({ options, value, onChange, variant, onPicked }: { options: { id: T; label: string; tag?: string }[]; value: T | '' | null | undefined; onChange: (v: T) => void; variant?: 'list'; onPicked?: () => void }) {
  const { colors } = useTheme();
  if (variant === 'list') return <ChoiceList options={options} value={value} onChange={(v) => { onChange(v); onPicked?.(); }} />;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <TouchableOpacity
            key={o.id}
            onPress={() => { hapticSelection(); onChange(o.id); }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: on ? colors.accentTint : colors.navy2 }}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Text style={{ fontSize: 15, fontWeight: on ? '700' : '600', color: on ? colors.gold : colors.ink }}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// H-46 (canvas E2): Choices shown as a list in the bottom sheet: one full-width row each, a tick
// on the chosen one, and a "Suggested" tag when it was guessed.
(Choices as any).listChoice = true;
function ChoiceList<T extends string>({ options, value, onChange }: { options: { id: T; label: string; tag?: string }[]; value: T | '' | null | undefined; onChange: (v: T) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ borderRadius: 16, overflow: 'hidden', backgroundColor: colors.navy2 }}>
      {options.map((o, i) => {
        const on = value === o.id;
        return (
          <TouchableOpacity
            key={o.id}
            onPress={() => { hapticSelection(); onChange(o.id); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 16, borderTopWidth: i > 0 ? StyleSheet.hairlineWidth : 0, borderTopColor: colors.navy4, backgroundColor: on ? colors.accentTint : 'transparent' }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            testID={`choice-${o.id}`}
          >
            <Text style={{ flex: 1, fontSize: 17, fontWeight: on ? '700' : '400', color: colors.ink }} numberOfLines={1}>{o.label}</Text>
            {!!o.tag && <Text style={{ fontSize: 12, fontWeight: '700', color: colors.gold, backgroundColor: colors.accentTint, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' }}>{o.tag}</Text>}
            {on && <Ionicons name="checkmark" size={18} color={colors.gold} />}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// A sideways row of day numbers (1 to 31); the chosen one scrolls into view.
export function DayStrip({ value, onChange }: { value: number | null; onChange: (d: number) => void }) {
  const { colors } = useTheme();
  const ref = useRef<ScrollView>(null);
  useEffect(() => {
    if (value) setTimeout(() => ref.current?.scrollTo({ x: Math.max(0, (value - 3) * 46), animated: false }), 0);
  }, []);
  return (
    <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
      {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => {
        const on = d === value;
        return (
          <TouchableOpacity
            key={d}
            onPress={() => { hapticSelection(); onChange(d); }}
            style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.buttonFill : colors.navy2 }}
            accessibilityRole="button"
            accessibilityLabel={`Day ${d}`}
            accessibilityState={{ selected: on }}
          >
            <Text style={{ fontSize: on ? 17 : 15, fontWeight: on ? '800' : '600', color: on ? colors.onButton : colors.inkDim }}>{d}</Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// A list of your accounts, each with its colour square, for "Paid from" style rows.
export function AccountChoices({ model, value, onChange: onChangeRaw, optional, noCredit, onPicked }: { model: HouseholdModel; value?: PaymentMethod; onChange: (pm: PaymentMethod | undefined) => void; optional?: boolean; noCredit?: boolean; variant?: 'list'; onPicked?: () => void }) {
  const { colors } = useTheme();
  // In the bottom list (H-46), picking an account closes the list.
  const onChange = (pm: PaymentMethod | undefined) => { onChangeRaw(pm); onPicked?.(); };
  // noCredit: for money that's kept or moved (a savings pot), credit cards aren't offered.
  const groups: Array<'cash' | 'debit' | 'credit'> = noCredit ? ['cash', 'debit'] : ['cash', 'debit', 'credit'];
  const rows = groups.flatMap((g) => (model.balanceAccounts[g] || []).map((a) => ({ g, a })));
  if (rows.length === 0) return <Text style={{ fontSize: 15, color: colors.inkDim }}>Add an account first (Home › Accounts).</Text>;
  return (
    <View style={{ gap: 6 }}>
      {rows.map(({ g, a }) => {
        const on = value?.type === g && value?.accountId === a.id;
        return (
          <TouchableOpacity
            key={`${g}:${a.id}`}
            onPress={() => { hapticSelection(); onChange(on && optional ? undefined : { type: g, accountId: a.id }); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: on ? colors.accentTint : colors.navy2 }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
          >
            <View style={{ width: 22, height: 15, borderRadius: 4, backgroundColor: cardColor(a, g) }} />
            <Text style={{ flex: 1, fontSize: 16, fontWeight: on ? '700' : '500', color: colors.ink }} numberOfLines={1}>{a.name || g}</Text>
            {on && <Ionicons name="checkmark" size={18} color={colors.gold} />}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

(AccountChoices as any).listChoice = true;

export function accountName(model: HouseholdModel, pm?: PaymentMethod): string | null {
  if (!pm) return null;
  const list = model.balanceAccounts[pm.type] || [];
  const a = pm.accountId ? list.find((x) => x.id === pm.accountId) : list[0];
  return a?.name || (pm.type === 'cash' ? 'Cash' : pm.type === 'debit' ? 'Debit' : 'Credit');
}

function rowStyles(colors: ThemeColors) {
  return StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 16, gap: 12 },
    label: { fontSize: 17, color: colors.ink },
    value: { fontSize: 17, color: colors.inkDim, flexShrink: 1, textAlign: 'right' },
    pickLabel: { flexShrink: 0, maxWidth: '60%' },
    valueBox: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
    tag: { marginLeft: 8, fontSize: 12, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, overflow: 'hidden' },
    input: { flex: 1, minWidth: 0, fontSize: 17, color: colors.ink, textAlign: 'right', paddingVertical: 12, marginRight: 22 },
  });
}

// Which row's choices are open (one at a time); closes everything when the form closes.
export function useOpenRow(formOpen: boolean): [string | null, (row: string) => void] {
  const [openRow, setOpenRow] = useState<string | null>(null);
  useEffect(() => {
    if (!formOpen) setOpenRow(null);
  }, [formOpen]);
  return [openRow, (row: string) => setOpenRow((cur) => (cur === row ? null : row))];
}

export function repeatLabel(rt: RecurringType): string {
  return rt === 'onetime' ? 'Once' : rt === 'monthly' ? 'Every month' : rt === 'annual' ? 'Every year' : 'Custom';
}

export const REPEAT_CHOICES: { id: RecurringType; label: string }[] = [
  { id: 'onetime', label: 'Once' },
  { id: 'monthly', label: 'Every month' },
  { id: 'annual', label: 'Every year' },
];

function niceDate(d: Date): string {
  return dateText(d, { weekday: true });
}

// "the 15th", "Mar 15" or "Sun, Nov 15" for the Due on row.
export function scheduleLabel(rt: RecurringType, date: string, day: string, month: string, firstDue?: string): string {
  if (rt === 'onetime') return date ? niceDate(new Date(date + 'T00:00:00')) : 'Choose';
  if (firstDue) return niceDate(new Date(firstDue + 'T00:00:00'));
  if (rt === 'monthly') return day ? `the ${ordinal(parseInt(day, 10))}` : 'Choose';
  return day && month ? `${MONTHS_SHORT[parseInt(month, 10) - 1] ?? ''} ${parseInt(day, 10)}` : 'Choose';
}

export function nextDateFor(rt: RecurringType, date: string, day: string, month: string, firstDue?: string): Date | null {
  if (rt === 'onetime') return date ? new Date(date + 'T00:00:00') : null;
  if (firstDue) return new Date(firstDue + 'T00:00:00');
  const d = getNextDueDate(rt, rt === 'monthly' ? { day } : { day, month: month ? parseInt(month, 10) : '' });
  return d && !isNaN(d.getTime()) ? d : null;
}

export function nextDateText(prefix: string, d: Date | null): string {
  return d ? `${prefix} ${niceDate(d)}.` : '';
}

// The choices under a "Due on" row: a date for one-time, days for monthly, month + day for yearly.
export function ScheduleChoices({ rt, date, onDate, day, onDay, month, onMonth, testID, firstDue, onFirstDue }: { rt: RecurringType; date: string; onDate: (v: string) => void; day: string; onDay: (v: string) => void; month: string; onMonth: (v: string) => void; testID?: string; firstDue?: string; onFirstDue?: (iso: string) => void }) {
  if (rt === 'onetime') return <DateField value={date} onChange={onDate} placeholder="Pick a date" testID={testID} />;
  // Version 2.1 (Cath, round 8): repeating ones use the same date box as Once. The date
  // picked is the first one due (any month or year); its day (and month, for yearly) repeat.
  if (onFirstDue && (rt === 'monthly' || rt === 'annual')) {
    return (
      <DateField
        value={firstDue ?? ''}
        onChange={(iso) => {
          onFirstDue(iso);
          if (!iso) return;
          const d = new Date(iso + 'T00:00:00');
          onDay(String(d.getDate()));
          if (rt === 'annual') onMonth(String(d.getMonth() + 1));
        }}
        placeholder="Pick a date"
        testID={testID}
      />
    );
  }
  return (
    <>
      {rt === 'annual' && (
        <View style={{ marginBottom: 10 }}>
          <Choices options={MONTHS_SHORT.map((m, i) => ({ id: String(i + 1), label: m }))} value={month} onChange={onMonth} />
        </View>
      )}
      <DayStrip value={parseInt(day, 10) || null} onChange={(d) => onDay(String(d))} />
    </>
  );
}

// Version 2.1: which month's bill or debt is due now. The newest (next) is picked unless you
// choose an earlier one because you're behind; that one then shows as overdue until paid.
export function DueNowChoice({ rt, day, month, value, onChange }: { rt: RecurringType; day: string; month: string; value: string; onChange: (iso: string) => void }) {
  const { colors } = useTheme();
  if (rt !== 'monthly' && rt !== 'annual') return null;
  const opts = recentOccurrences(rt, rt === 'monthly' ? { day } : { day, month: month ? parseInt(month, 10) : '' });
  if (opts.length < 2) return null;
  const chosen = opts.includes(value) ? value : opts[opts.length - 1];
  const label = (iso: string) => {
    const d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('en-US', rt === 'annual' ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });
  };
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.inkDim, marginBottom: 6 }}>Which one is due now?</Text>
      <Choices options={opts.map((o) => ({ id: o, label: label(o) }))} value={chosen} onChange={onChange} />
      {chosen !== opts[opts.length - 1] && (
        <Text style={{ fontSize: 13, lineHeight: 18, color: colors.inkDim, marginTop: 8 }}>
          It shows as overdue until you pay it. After that, it moves on to the next month by itself.
        </Text>
      )}
    </View>
  );
}

// A small grey label and a field, used inside an open row (More details).
export function InlineField({ label, value, onChangeText, placeholder, keyboardType, multiline, mark, testID, autoFocus }: { label: string; value: string; onChangeText: (t: string) => void; placeholder?: string; keyboardType?: KeyboardTypeOptions; multiline?: boolean; mark?: FieldMark; testID?: string; autoFocus?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: 10 }}>
      <MarkedLabel text={label} mark={mark} style={{ fontSize: 13, fontWeight: '600', color: colors.inkDim, marginBottom: 6 }} />
      <TextInput
        testID={testID}
        autoFocus={autoFocus}
        style={{ backgroundColor: colors.navy2, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.ink }}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.inkFaint}
        keyboardType={keyboardType}
        multiline={multiline}
      />
    </View>
  );
}

export function InlineAmount({ label, value, onChange, placeholder, mark, testID }: { label: string; value: number | ''; onChange: (v: number | '') => void; placeholder?: string; mark?: FieldMark; testID?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ marginBottom: 10 }}>
      <MarkedLabel text={label} mark={mark} style={{ fontSize: 13, fontWeight: '600', color: colors.inkDim, marginBottom: 6 }} />
      <AmountInput testID={testID} value={value} onChangeAmount={onChange} placeholder={placeholder ?? '0.00'} style={{ backgroundColor: colors.navy2, marginBottom: 0 }} />
    </View>
  );
}

// Version 2.2 fix (Cath: typing "card" became "Car"): the "Or type your own" box keeps
// what you type, even when it matches one of the choices above it. Picking a choice
// clears the box. `style` set = a plain box (Bills); otherwise the labelled InlineField.
export function OwnChoiceField({ options, value, onChange, label = 'Or type your own', style, placeholder }: { options: string[]; value: string; onChange: (v: string) => void; label?: string; style?: any; placeholder?: string }) {
  const { colors } = useTheme();
  const [text, setText] = React.useState(options.includes(value) ? '' : value);
  const typed = React.useRef(text);
  React.useEffect(() => {
    // A choice was picked (or the form was reset/opened for another item).
    if (value !== typed.current) {
      const next = options.includes(value) ? '' : value;
      typed.current = next;
      setText(next);
    }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (v: string) => {
    typed.current = v;
    setText(v);
    onChange(v);
  };
  if (style) {
    return <TextInput style={style} placeholder={placeholder ?? label} placeholderTextColor={colors.inkFaint} value={text} onChangeText={change} />;
  }
  return <InlineField label={label} value={text} onChangeText={change} placeholder={placeholder} />;
}
