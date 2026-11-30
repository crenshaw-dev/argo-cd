import {calendar, diffMs, formatDateTime, formatLocal, fromNow, relativeTime, toDate} from './time';

// Expected strings are what moment 2.31 returned for the same inputs, so these tests pin the
// helpers to the output the UI showed before it dropped moment.

const BASE = new Date(2026, 5, 15, 12, 0, 0); // local time, so results don't depend on TZ
const SEC = 1000;
const MIN = 60 * SEC;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('relativeTime', () => {
    test.each([
        [0, 'a few seconds'],
        [44 * SEC, 'a few seconds'],
        [45 * SEC, 'a minute'],
        [89 * SEC, 'a minute'],
        [90 * SEC, '2 minutes'],
        [44 * MIN + 29 * SEC, '44 minutes'],
        [44 * MIN + 30 * SEC, 'an hour'],
        [89 * MIN + 59 * SEC, 'an hour'],
        [90 * MIN, '2 hours'],
        [21 * HOUR + 29 * MIN, '21 hours'],
        [21 * HOUR + 30 * MIN, 'a day'],
        [35 * HOUR + 59 * MIN, 'a day'],
        [36 * HOUR, '2 days'],
        [25 * DAY + 11 * HOUR, '25 days'],
        [25 * DAY + 12 * HOUR, 'a month'],
        [45 * DAY, 'a month'],
        [46 * DAY, '2 months'],
        [319 * DAY, '10 months'],
        [320 * DAY, 'a year'],
        [540 * DAY, 'a year'],
        [560 * DAY, '2 years'],
        [5 * 365 * DAY, '5 years']
    ])('%i ms ago reads "%s"', (ago, text) => {
        expect(relativeTime(BASE.getTime() - ago, BASE, false)).toBe(text);
        expect(relativeTime(BASE.getTime() - ago, BASE, true)).toBe(`${text} ago`);
        expect(relativeTime(BASE.getTime() + ago + (ago === 0 ? 1 : 0), BASE, true)).toBe(`in ${text}`);
    });

    test('counts calendar months the way moment does across short months', () => {
        // Jan 31 -> Mar 1 is one whole calendar month (to Feb 28) plus a day.
        expect(relativeTime(new Date(2026, 0, 31, 12), new Date(2026, 2, 1, 12), true)).toBe('a month ago');
        expect(relativeTime(new Date(2026, 0, 31, 12), new Date(2026, 3, 1, 12), true)).toBe('2 months ago');
    });

    test('reports invalid input like moment', () => {
        expect(relativeTime(null, BASE, true)).toBe('Invalid date');
        expect(relativeTime('not a date', BASE, true)).toBe('Invalid date');
    });
});

describe('fromNow', () => {
    test('measures from the current time, and treats undefined as now', () => {
        expect(fromNow(Date.now() - 5 * MIN)).toBe('5 minutes ago');
        expect(fromNow(Date.now() - 5 * MIN, true)).toBe('5 minutes');
        expect(fromNow(undefined)).toBe('a few seconds ago');
    });
});

describe('calendar', () => {
    test.each([
        [new Date(2026, 5, 15, 9, 5), 'Today at 9:05 AM'],
        [new Date(2026, 5, 14, 14, 30), 'Yesterday at 2:30 PM'],
        [new Date(2026, 5, 10, 16, 0), 'Last Wednesday at 4:00 PM'],
        [new Date(2026, 5, 9, 0, 1), 'Last Tuesday at 12:01 AM'],
        [new Date(2026, 5, 8, 23, 59), '06/08/2026'],
        [new Date(2026, 5, 7, 12, 0), '06/07/2026'],
        [new Date(2026, 5, 16, 8, 0), 'Tomorrow at 8:00 AM'],
        [new Date(2026, 5, 19, 8, 0), 'Friday at 8:00 AM'],
        [new Date(2026, 5, 23, 8, 0), '06/23/2026']
    ])('%s reads "%s"', (date, text) => {
        expect(calendar(date, BASE)).toBe(text);
    });
});

describe('formatLocal', () => {
    test("matches moment's default format, in local time", () => {
        const d = new Date(2026, 10, 30, 17, 5, 9);
        const offset = -d.getTimezoneOffset();
        const sign = offset >= 0 ? '+' : '-';
        const hhmm = `${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}${String(Math.abs(offset) % 60).padStart(2, '0')}`;
        expect(formatLocal(d)).toBe(`Mon Nov 30 2026 17:05:09 GMT${sign}${hhmm}`);
        expect(formatLocal(null)).toBe('Invalid date');
    });
});

describe('formatDateTime', () => {
    test('formats as MM/DD/YYYY HH:mm:ss in local time', () => {
        expect(formatDateTime(new Date(2026, 0, 2, 3, 4, 5))).toBe('01/02/2026 03:04:05');
        expect(formatDateTime(null)).toBe('Invalid date');
    });
});

describe('toDate and diffMs', () => {
    test('parse like moment: undefined is now, null is invalid', () => {
        expect(Math.abs(toDate(undefined).getTime() - Date.now())).toBeLessThan(1000);
        expect(isNaN(toDate(null).getTime())).toBe(true);
        expect(diffMs('2026-06-15T12:00:10Z', '2026-06-15T12:00:00Z')).toBe(10 * SEC);
    });
});
