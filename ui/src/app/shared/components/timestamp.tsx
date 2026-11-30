import * as React from 'react';
import {DateInput, formatLocal, fromNow, toDate} from '../time';

const REFRESH_INTERVAL_MS = 60_000;

// Re-renders the caller every minute so relative times ("5 minutes") stay current.
function useMinuteTick() {
    const [, setTick] = React.useState(0);
    React.useEffect(() => {
        const timer = setInterval(() => setTick(t => t + 1), REFRESH_INTERVAL_MS);
        return () => clearInterval(timer);
    }, []);
}

// How long ago `date` was: "5 minutes ago", or "5 minutes" with `withoutSuffix`.
export const FromNow = ({date, withoutSuffix, className}: {date: DateInput; withoutSuffix?: boolean; className?: string}) => {
    useMinuteTick();
    return (
        <time dateTime={String(toDate(date).getTime())} className={className}>
            {fromNow(date, withoutSuffix)}
        </time>
    );
};

// `date` in the browser's time zone: "Mon Nov 30 2026 12:55:47 GMT-0500".
export const LocalTime = ({date}: {date: DateInput}) => <time dateTime={String(toDate(date).getTime())}>{formatLocal(date)}</time>;

export const Timestamp = ({date}: {date: string | number}) => {
    return (
        <span>
            <FromNow date={date} />
            <span className='show-for-large'>
                {' '}
                (<LocalTime date={date} />)
            </span>
        </span>
    );
};
