import { useEffect, useRef, useState } from 'react';
import { verdictLabels } from '../../server/src/review.js';
import { acknowledge, errorMessage, getReport, listReports, type SaveKind, type HistoryEntry } from './report-api';

function PendingSave({ kind, id }: { kind: SaveKind; id: string }) {
  const [state, setState] = useState<'pending' | 'sending' | 'confirmed' | 'error'>('pending');
  async function confirm() {
    setState('sending');
    try {
      await acknowledge(kind, id);
      setState('confirmed');
    } catch {
      setState('error');
    }
  }
  if (state === 'confirmed') return <span role="status">Save confirmed</span>;
  return <div className="callout">
    <span>
      {state === 'error' ? 'Confirmation failed. Your save is still here.' : 'Saved, awaiting confirmation.'}
      {' '}Confirm before saving a separate copy with identical inputs.
    </span>
    <button type="button" disabled={state === 'sending'} onClick={() => void confirm()}>Confirm save</button>
  </div>;
}

type Page = Awaited<ReturnType<typeof listReports | typeof getReport>>;

function entries(page: Page): HistoryEntry[] {
  return 'reports' in page ? page.reports : page.verifications;
}

// A successful first-page refresh remounts just this list, never the draft form.
export function SavedHistory({ initial }: { initial: Page }) {
  const kind = 'reports' in initial ? 'reports' : 'verifications';
  const [rows, setRows] = useState(() => entries(initial));
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [pending, setPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const focusIndex = useRef<number | null>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (focusIndex.current !== null) {
      list.current?.children[focusIndex.current]?.querySelector('a')?.focus();
      focusIndex.current = null;
    }
  }, [rows]);

  async function load(append: boolean) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    const options = append ? { pending, cursor } : { pending: !pending };
    try {
      const page = 'reports' in initial ? await listReports(controller.signal, options)
        : await getReport(initial.report.id, controller.signal, options);
      if (controller.signal.aborted) return;
      if (append) focusIndex.current = rows.length;
      setRows(append ? [...rows, ...entries(page)] : entries(page));
      setCursor(page.nextCursor);
      setPending(options.pending);
    } catch (reason) {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <>
    {initial.nextCursor && <div className="review-actions">
      <span role="status" className="muted">
        {busy ? 'Loading…' : `Showing ${rows.length} ${pending ? 'pending ' : ''}${rows.length === 1 ? kind.slice(0, -1) : kind}`}
      </span>
      <button type="button" className="quiet" disabled={busy} onClick={() => void load(false)}>
        {pending ? 'Show all' : 'Pending only'}
      </button>
    </div>}
    {rows.length === 0 ? <p className="muted">{pending ? 'No saves awaiting confirmation.'
      : kind === 'reports' ? 'No reports yet. Create a report to record your first comparison.'
        : 'No verifications saved for this report.'}</p> :
      <ul ref={list} className="link-list">{rows.map(row => (
        <li key={row.id}>
          <a href={`#/${kind}/${row.id}`}>{'title' in row ? row.title : `${row.originalRevision} → ${row.candidateRevision}`}</a>
          <span className="muted">
            {'project' in row ? row.project : verdictLabels[row.verdict]} · <time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString()}</time>
          </span>
          {row.pending && <PendingSave kind={kind} id={row.id} />}
        </li>
      ))}</ul>}
    {error && <p role="alert" className="callout error">{error}</p>}
    {cursor && <button type="button" disabled={busy} onClick={() => void load(true)}>Load more {kind}</button>}
  </>;
}
