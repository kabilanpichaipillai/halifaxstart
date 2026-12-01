import { useState } from 'react';
import { dayOfWeek, daysInMonth, parseIsoDate, toIsoDate } from '../utils/dates';
import { DAYS_PER_WEEK, MONTHS_PER_YEAR } from '../utils/time';

const WEEKDAYS = [
  ['Su', 'Sunday'],
  ['Mo', 'Monday'],
  ['Tu', 'Tuesday'],
  ['We', 'Wednesday'],
  ['Th', 'Thursday'],
  ['Fr', 'Friday'],
  ['Sa', 'Saturday'],
];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function shiftMonth({ year, month }, delta) {
  const zeroBased = month - 1 + delta;
  // % can be negative in JavaScript, so add a year before wrapping into 0..11.
  const monthIndex = ((zeroBased % MONTHS_PER_YEAR) + MONTHS_PER_YEAR) % MONTHS_PER_YEAR;
  return { year: year + Math.floor(zeroBased / MONTHS_PER_YEAR), month: monthIndex + 1 };
}

/**
 * Month grid (wireframe p. 12): today outlined, the chosen day filled, days outside the allowed
 * range greyed out. Opens on the chosen date's month, else the current month.
 */
export default function Calendar({ id, selected, today, isSelectable, onSelect }) {
  const [view, setView] = useState(() => {
    const { year, month } = parseIsoDate(selected || today);
    return { year, month };
  });
  const { year, month } = view;

  const previous = shiftMonth(view, -1);
  const next = shiftMonth(view, 1);
  const canGoBack = isSelectable(
    toIsoDate(previous.year, previous.month, daysInMonth(previous.year, previous.month)),
  );
  const canGoForward = isSelectable(toIsoDate(next.year, next.month, 1));

  const cells = [
    ...Array(dayOfWeek(year, month, 1)).fill(null),
    ...Array.from({ length: daysInMonth(year, month) }, (_, i) => i + 1),
  ];
  const weeks = Array.from({ length: Math.ceil(cells.length / DAYS_PER_WEEK) }, (_, i) =>
    cells.slice(i * DAYS_PER_WEEK, (i + 1) * DAYS_PER_WEEK),
  );

  const title = `${MONTHS[month - 1]} ${year}`;

  return (
    <div id={id} className="calendar" role="group" aria-label="Choose a date">
      <div className="calendar__header">
        <button
          type="button"
          className="calendar__nav"
          aria-label="Previous month"
          disabled={!canGoBack}
          onClick={() => setView(previous)}
        >
          ‹
        </button>
        <h2 className="calendar__title" aria-live="polite">
          {title}
        </h2>
        <button
          type="button"
          className="calendar__nav"
          aria-label="Next month"
          disabled={!canGoForward}
          onClick={() => setView(next)}
        >
          ›
        </button>
      </div>

      <table className="calendar__grid">
        <thead>
          <tr>
            {WEEKDAYS.map(([short, full]) => (
              <th key={short} scope="col" abbr={full}>
                {short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, row) => (
            <tr key={row}>
              {week.map((day, column) => {
                if (day === null) return <td key={column} />;
                const iso = toIsoDate(year, month, day);
                const isSelected = iso === selected;
                const isToday = iso === today;
                const classes = ['calendar__day'];
                if (isToday) classes.push('calendar__day--today');
                if (isSelected) classes.push('calendar__day--selected');
                return (
                  <td key={column}>
                    <button
                      type="button"
                      className={classes.join(' ')}
                      aria-label={`${WEEKDAYS[column][1]} ${day} ${MONTHS[month - 1]} ${year}`}
                      aria-pressed={isSelected}
                      aria-current={isToday ? 'date' : undefined}
                      disabled={!isSelectable(iso)}
                      onClick={() => onSelect(iso)}
                    >
                      {day}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
