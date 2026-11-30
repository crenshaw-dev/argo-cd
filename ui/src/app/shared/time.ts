import {addMonths, format, formatRelative} from 'date-fns';

// Date helpers that reproduce the English output of the moment.js calls the UI used to make, so
// replacing moment changes nothing users see. time.test.ts pins each one against fixed inputs.

export type DateInput = string | number | Date | undefined | null;

const INVALID_DATE = 'Invalid date';

// Parses like moment(value): `undefined` means "now"; `null` and unparseable input are invalid.
export function toDate(value: DateInput): Date {
    if (value === undefined) {
        return new Date();
    }
    if (value === null) {
        return new Date(NaN);
    }
    return new Date(value);
}

export function isValidDate(d: Date): boolean {
    return !isNaN(d.getTime());
}

// Milliseconds from `b` to `a`, like moment(a).diff(b).
export function diffMs(a: DateInput, b: DateInput): number {
    return toDate(a).getTime() - toDate(b).getTime();
}

// Whole calendar months from `from` to `to` (from <= to), and the remaining milliseconds.
// Same decomposition as moment's positiveMomentsDifference.
function monthsAndMs(from: Date, to: Date): {months: number; ms: number} {
    let months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
    if (addMonths(from, months).getTime() > to.getTime()) {
        months--;
    }
    return {months, ms: to.getTime() - addMonths(from, months).getTime()};
}

const DAYS_PER_MONTH = 146097 / 4800; // moment's monthsToDays / daysToMonths ratio

// The duration between two dates in English, with moment's thresholds and rounding:
// "a few seconds", "a minute", "5 minutes", "an hour", "3 hours", "a day", "12 days", "a month",
// "4 months", "a year", "2 years". With `withSuffix`, adds "ago" for the past or "in" for the future.
export function relativeTime(date: DateInput, base: DateInput, withSuffix: boolean): string {
    const d = toDate(date);
    const b = toDate(base);
    if (!isValidDate(d) || !isValidDate(b)) {
        return INVALID_DATE;
    }
    const future = d.getTime() > b.getTime();
    const {months: monthsPart, ms} = future ? monthsAndMs(b, d) : monthsAndMs(d, b);
    const days = Math.round(monthsPart * DAYS_PER_MONTH);
    const seconds = Math.round(days * 86400 + ms / 1000);
    const minutes = Math.round(days * 1440 + ms / 6e4);
    const hours = Math.round(days * 24 + ms / 36e5);
    const wholeDays = Math.round(days + ms / 864e5);
    const months = Math.round(monthsPart + ms / 864e5 / DAYS_PER_MONTH);
    const years = Math.round((monthsPart + ms / 864e5 / DAYS_PER_MONTH) / 12);

    let text: string;
    if (seconds < 45) {
        text = 'a few seconds';
    } else if (minutes <= 1) {
        text = 'a minute';
    } else if (minutes < 45) {
        text = `${minutes} minutes`;
    } else if (hours <= 1) {
        text = 'an hour';
    } else if (hours < 22) {
        text = `${hours} hours`;
    } else if (wholeDays <= 1) {
        text = 'a day';
    } else if (wholeDays < 26) {
        text = `${wholeDays} days`;
    } else if (months <= 1) {
        text = 'a month';
    } else if (months < 11) {
        text = `${months} months`;
    } else if (years <= 1) {
        text = 'a year';
    } else {
        text = `${years} years`;
    }
    if (!withSuffix) {
        return text;
    }
    return future ? `in ${text}` : `${text} ago`;
}

// moment(date).fromNow(): "5 minutes ago". moment(date).fromNow(true): "5 minutes".
export function fromNow(date: DateInput, withoutSuffix = false): string {
    return relativeTime(date, new Date(), !withoutSuffix);
}

// moment(date).calendar(): "Today at 2:30 PM", "Yesterday at 9:05 AM", "Last Monday at 4:00 PM",
// or "12/25/2025" further out. date-fns uses the same day boundaries, only lower-cased.
export function calendar(date: DateInput, base: DateInput = new Date()): string {
    const d = toDate(date);
    const b = toDate(base);
    if (!isValidDate(d) || !isValidDate(b)) {
        return INVALID_DATE;
    }
    const text = formatRelative(d, b);
    return text.charAt(0).toUpperCase() + text.slice(1);
}

// moment(date).format() with no pattern, i.e. moment's toString: "Mon Nov 30 2026 12:55:47 GMT-0500".
export function formatLocal(date: DateInput): string {
    const d = toDate(date);
    return isValidDate(d) ? format(d, "EEE MMM dd yyyy HH:mm:ss 'GMT'xx") : INVALID_DATE;
}

// moment(date).format(pattern) for the one pattern the UI uses, in date-fns tokens.
export function formatDateTime(date: DateInput): string {
    const d = toDate(date);
    return isValidDate(d) ? format(d, 'MM/dd/yyyy HH:mm:ss') : INVALID_DATE;
}
