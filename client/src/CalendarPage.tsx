const month = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat('en-US', { weekday: 'long', timeZone: 'UTC' });

export function CalendarPage({ date }: { date: string }) {
  const stamp = Date.parse(date);
  const valid = Number.isFinite(stamp);
  return (
    <>
      <span className="sheet">
        <span className="cap">
          <b>{valid ? month.format(stamp).toUpperCase() : 'DATE'}</b>
          <b>{date.slice(0, 4)}</b>
        </span>
        <span className="leaf" key={date}>
          <span className="bigdate">{valid ? new Date(stamp).getUTCDate() : '–'}</span>
          <span className="day">{valid && day.format(stamp).toUpperCase()}</span>
        </span>
      </span>
      <i className="coil" />
      <i className="coil" />
    </>
  );
}
