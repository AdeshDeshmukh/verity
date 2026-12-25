import { useEffect, useState } from 'react';
import { getHealth, type Health } from './api';

type Connection = Health['status'] | 'checking';

const messages: Record<Connection, { api: string; database: string; detail: string }> = {
  checking: { api: 'Checking', database: 'Checking', detail: 'Checking your local services.' },
  ready: { api: 'Ready', database: 'Ready', detail: 'Your local workspace is ready.' },
  'database-unavailable': {
    api: 'Ready', database: 'Unavailable',
    detail: 'Start MongoDB or check its connection, then retry.',
  },
  'timed-out': {
    api: 'Timed out', database: 'Unknown',
    detail: 'The health check timed out. Retry the connection.',
  },
  'invalid-response': {
    api: 'Unexpected reply', database: 'Unknown',
    detail: 'Unexpected health response. Check the API address and retry.',
  },
  'api-unavailable': {
    api: 'Unavailable', database: 'Unknown',
    detail: 'Start the Verity API, then retry.',
  },
};

export function ConnectionStatus() {
  const [status, setStatus] = useState<Connection>('checking');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getHealth(controller.signal).then(
      (health) => { if (!controller.signal.aborted) setStatus(health.status); },
      () => { if (!controller.signal.aborted) setStatus('api-unavailable'); },
    );
    return () => controller.abort();
  }, [attempt]);

  const message = messages[status];

  return (
      <section className="connection" aria-labelledby="connection-title">
        <h2 id="connection-title">Workspace connection</h2>
        <div role="status">
          <dl>
            <div><dt>API</dt><dd data-state={message.api}>{message.api}</dd></div>
            <div><dt>MongoDB</dt><dd data-state={message.database}>{message.database}</dd></div>
          </dl>
          <p>{message.detail}</p>
        </div>
        <button type="button" disabled={status === 'checking'} onClick={() => {
          setStatus('checking');
          setAttempt((value) => value + 1);
        }}>
          {status === 'ready' ? 'Check again' : 'Retry connection'}
        </button>
      </section>
  );
}
