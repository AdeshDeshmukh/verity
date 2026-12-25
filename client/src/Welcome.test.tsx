import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Welcome } from './Welcome';

afterEach(cleanup);

it('keeps the highlighted example in sync with the calendar without opening the demo', () => {
  const onExplore = vi.fn();
  const { rerender } = render(<Welcome onExplore={onExplore} disabled />);
  const calendar = screen.getByRole('button', { name: /Flip between/ });
  const inside = screen.getByRole('button', { name: /S4/ });
  const outside = screen.getByRole('button', { name: /S5/ });
  const explore = screen.getByRole('button', { name: 'Explore demo' });
  function checkDate(october: boolean) {
    expect(inside.getAttribute('aria-pressed')).toBe(String(!october));
    expect(outside.getAttribute('aria-pressed')).toBe(String(october));
    expect(within(calendar).getByText(october ? 'OCTOBER' : 'SEPTEMBER')).toBeTruthy();
    expect(within(calendar).getByText(october ? '1' : '30')).toBeTruthy();
    expect(within(calendar).getByText(october ? 'THURSDAY' : 'WEDNESDAY')).toBeTruthy();
  }

  checkDate(false);
  fireEvent.click(outside);
  checkDate(true);
  fireEvent.click(outside);
  checkDate(true);
  fireEvent.click(inside);
  checkDate(false);
  fireEvent.click(calendar);
  checkDate(true);
  fireEvent.click(explore);
  expect(onExplore).not.toHaveBeenCalled();

  rerender(<Welcome onExplore={onExplore} disabled={false} />);
  fireEvent.click(explore);
  expect(onExplore).toHaveBeenCalledOnce();
});
