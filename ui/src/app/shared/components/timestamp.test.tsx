import {act, render} from '@testing-library/react';
import * as React from 'react';

import {FromNow, LocalTime, Timestamp} from './timestamp';

const NOW = new Date(2026, 5, 15, 12, 0, 0);

beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
});

afterEach(() => {
    jest.useRealTimers();
});

describe('FromNow', () => {
    it('renders the same <time> markup react-moment did', () => {
        const date = new Date(NOW.getTime() - 5 * 60_000);
        const {container} = render(<FromNow date={date.toISOString()} withoutSuffix={true} className='label' />);
        expect(container.innerHTML).toBe(`<time datetime="${date.getTime()}" class="label">5 minutes</time>`);
    });

    it('adds "ago" unless withoutSuffix is set', () => {
        const {container} = render(<FromNow date={NOW.getTime() - 3 * 3_600_000} />);
        expect(container.textContent).toBe('3 hours ago');
    });

    it('refreshes every minute', () => {
        const {container} = render(<FromNow date={NOW.getTime() - 44 * 60_000} withoutSuffix={true} />);
        expect(container.textContent).toBe('44 minutes');
        act(() => {
            jest.advanceTimersByTime(60_000);
        });
        expect(container.textContent).toBe('an hour');
    });

    it('treats a missing date as now, like react-moment', () => {
        const {container} = render(<FromNow date={undefined} withoutSuffix={true} />);
        expect(container.textContent).toBe('a few seconds');
    });
});

describe('LocalTime', () => {
    it('shows the date in local time', () => {
        const {container} = render(<LocalTime date={NOW.getTime()} />);
        expect(container.textContent).toMatch(/^Mon Jun 15 2026 12:00:00 GMT[+-]\d{4}$/);
    });
});

describe('Timestamp', () => {
    it('shows the relative and absolute time', () => {
        const {container} = render(<Timestamp date={NOW.getTime() - 2 * 60_000} />);
        expect(container.textContent).toMatch(/^2 minutes ago \(Mon Jun 15 2026 11:58:00 GMT[+-]\d{4}\)$/);
    });
});
