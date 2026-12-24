import React, { useEffect, useState } from 'react';
import PayNowSheet from './PayNowSheet';
import { onPayNow, type PayTarget } from '../payNow';

// The pay sheet behind the Pay buttons on To-Pay's rows. Not built until the first Pay; after
// that it is kept, so the next ones open at once.
export default function PayNowHost() {
  const [target, setTarget] = useState<(PayTarget & { nonce: number }) | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => onPayNow((t) => setTarget({ ...t, nonce: Date.now() })), []);
  // Opened once it's there, so it slides up like every other sheet.
  useEffect(() => {
    if (target) setOpen(true);
  }, [target]);
  if (!target) return null;
  return <PayNowSheet kind={target.kind} id={target.id} visible={open} onClose={() => setOpen(false)} />;
}
