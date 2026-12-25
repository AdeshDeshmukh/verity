import { CalendarPage } from './CalendarPage';
import { useState } from 'react';
import { Icon } from './Icon';

export function Welcome({ onExplore, disabled }: { onExplore(): void; disabled: boolean }) {
  const [october, setOctober] = useState(false);
  const [turning, setTurning] = useState(false);
  function flip(next: boolean) {
    if (next === october) return;
    setTurning(true);
    setOctober(next);
  }
  return (
    <header className="welcome">
      <div className="welcome-top">
        <strong>Verity</strong>
        <span>Regression verification</span>
      </div>
      <h1>
        <span>Check</span> <span>the fix.</span>
      </h1>
      <div className={turning ? 'illustration turning' : 'illustration'}>
        <button className="example" aria-pressed={!october} onClick={() => flip(false)}>
          <span>S4 · Sep 30, 15:00 UTC</span>
          <strong>
            <Icon name="pass" /> Include
          </strong>
          Inside the filter
        </button>
        <button
          className="calendar"
          onClick={() => flip(!october)}
          aria-label="Flip between September 30 and October 1"
        >
          <CalendarPage date={october ? '2026-10-01' : '2026-09-30'} />
        </button>
        <button className="example" aria-pressed={october} onClick={() => flip(true)}>
          <span>S5 · Oct 1, 00:00 UTC</span>
          <strong>
            <Icon name="fail" /> Exclude
          </strong>
          Outside the filter
        </button>
      </div>
      <div className="welcome-bottom">
        <div>
          <h2>Same score. Different failure.</h2>
          <p>
            Compare two revisions and see how a fix for missing September records can accidentally include
            October 1.
          </p>
        </div>
        <button disabled={disabled} onClick={onExplore}>
          Explore demo <Icon name="arrow" />
        </button>
      </div>
    </header>
  );
}
