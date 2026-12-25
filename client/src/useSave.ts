import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { canonicalJson } from '../../server/src/canonical-json.js';
import { acknowledge, type SaveKind } from './report-api';

type Receipt = { id: string; releaseKey?(): void };
type Write = (signal: AbortSignal) => Promise<Receipt>;

// A validated POST and its receipt are separate steps. Once we have the ID,
// retries must only repeat the idempotent PUT, even if its response was lost.
export function useSave(kind: SaveKind, onSaved: (id: string) => void) {
  const active = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<Receipt | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => () => active.current?.abort(), []);

  async function submit(step: Write | Receipt) {
    if (active.current) return;
    const origin = window.location.hash;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && window.location.hash === origin;
    active.current = controller;
    setError(null);
    setSaving(true);
    try {
      const receipt = typeof step === 'function' ? await step(controller.signal) : step;
      if (!current()) return;
      setPending(receipt);
      try {
        await acknowledge(kind, receipt.id);
      } catch {
        // Keep the original ID available for confirmation or review in history.
        return;
      } finally {
        // The POST is known to have succeeded. The receipt now owns retries,
        // and a different tab may finish confirmation from history.
        receipt.releaseKey?.();
      }
      if (current()) {
        setPending(null);
        onSaved(receipt.id);
      }
    } catch (cause) {
      if (current()) setError(cause);
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  const confirmation = pending && {
    href: '#/' + kind + '/' + pending.id, saving,
    retry: () => void submit(pending),
  };
  return {
    saving, confirmation, error, clearError: () => setError(null),
    save: (write: Write) => pending ? Promise.resolve() : submit(write),
  };
}

// The demo overlays the current form without changing the URL. Do not let
// a background form finish saving and navigate away from an active demo.
export const ManualSaveContext = createContext<(busy: boolean) => void>(() => {});

// Keep only the current submission in memory. MongoDB can match the same
// pending input in another tab, even when the browser cannot store a key.
export function useManualSave(kind: SaveKind, onSaved: (id: string) => void) {
  const last = useRef<{ input: string; key: string } | null>(null);
  const state = useSave(kind, (id) => {
    last.current = null;
    onSaved(id);
  });
  const setBusy = useContext(ManualSaveContext);
  useLayoutEffect(() => {
    if (!state.saving) return;
    setBusy(true);
    return () => setBusy(false);
  }, [setBusy, state.saving]);

  function keyFor(body: unknown) {
    const input = canonicalJson(body);
    if (last.current?.input !== input) last.current = { input, key: crypto.randomUUID() };
    return last.current.key;
  }
  return { ...state, keyFor };
}
