import { useEffect, useId, useRef, useState } from 'react';
import { errorMessage, getMarkdown } from './report-api';

type ExportState = { status: 'closed' | 'loading' } | { status: 'error'; message: string }
  | { status: 'ready'; text: string };

export function MarkdownExport({ id }: { id: string }) {
  const panelId = useId();
  const request = useRef<AbortController | null>(null);
  const preview = useRef<HTMLTextAreaElement>(null);
  const [state, setState] = useState<ExportState>({ status: 'closed' });
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copying' | 'copied' | 'manual'>('idle');

  useEffect(() => () => request.current?.abort(), []);

  async function load() {
    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'loading' });
    try {
      const text = await getMarkdown(id, controller.signal);
      if (!controller.signal.aborted) setState({ status: 'ready', text });
    } catch (error) {
      if (!controller.signal.aborted) setState({ status: 'error', message: errorMessage(error) });
    }
  }

  function close() {
    request.current?.abort();
    setCopyStatus('idle');
    setState({ status: 'closed' });
  }

  async function copy(text: string) {
    const field = preview.current;
    setCopyStatus('copying');
    try {
      await navigator.clipboard.writeText(text);
      if (field === preview.current) setCopyStatus('copied');
    } catch {
      if (!field || field !== preview.current) return;
      field.focus();
      field.select();
      setCopyStatus('manual');
    }
  }

  const open = state.status !== 'closed';
  return (
    <div className="export">
      <button type="button" className={open ? 'secondary' : undefined} aria-expanded={open} aria-controls={panelId}
        onClick={open ? close : () => void load()}>{open ? 'Close Markdown' : 'Export Markdown'}</button>
      <div id={panelId} hidden={!open}>
        {state.status === 'loading' && <p role="status">Preparing Markdown…</p>}
        {state.status === 'error' && <div className="callout error">
          <p role="alert">{state.message}</p>
          <button type="button" onClick={() => void load()}>Retry export</button>
        </div>}
        {state.status === 'ready' && <>
          <label>Markdown preview
            <textarea ref={preview} readOnly spellCheck={false} rows={12} value={state.text} />
          </label>
          <div className="review-actions">
            <button type="button" disabled={copyStatus === 'copying'}
              onClick={() => void copy(state.text)}>Copy Markdown</button>
            <span role="status" className="muted">
              {copyStatus === 'manual' ? 'Copy the selected text with ⌘C or Ctrl+C.' :
                copyStatus === 'copied' ? 'Markdown copied.' : 'Check for private details before sharing.'}
            </span>
          </div>
        </>}
      </div>
    </div>
  );
}
