import * as React from 'react';
import {act, render, screen} from '@testing-library/react';
import '@testing-library/jest-dom';

import {services} from './shared/services';
import {App} from './app';

jest.mock('./shared/services', () => {
    // one object: useViewPreferences reads it through useSyncExternalStore, which needs a stable snapshot
    const prefs = {theme: 'light'};
    return {
        services: {
            viewPreferences: {
                init: jest.fn(),
                getPreferences: jest.fn(() => jest.requireActual('rxjs').of(prefs)),
                getCurrentPreferences: jest.fn(() => prefs)
            },
            version: {version: jest.fn(() => Promise.resolve({Version: 'v0.0.0'}))},
            extensions: {addEventListener: jest.fn()},
            authService: {settings: jest.fn()},
            users: {get: jest.fn()}
        }
    };
});

// The landing route lazily imports the applications page, which pulls in lodash-es (ESM-only) and many heavy deps.
// These tests only cover the app bootstrap, so stub the page.
jest.mock('./applications', () => ({
    __esModule: true,
    default: {component: () => null}
}));

jest.mock('./shared/services/requests', () => ({
    __esModule: true,
    default: {
        setBaseHRef: jest.fn(),
        toAbsURL: (url: string) => url,
        onError: {subscribe: jest.fn(() => ({unsubscribe: jest.fn()}))}
    }
}));

const pausedKey = 'argocd.sso.autoLoginPaused:/';

const renderApp = async () => {
    await act(async () => {
        render(<App />);
    });
    expect(console.error).not.toHaveBeenCalledWith('Failed to bootstrap app session', expect.anything());
};

beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(pausedKey, '0');
    jest.mocked(services.authService.settings).mockResolvedValue({oidcConfig: {name: 'Keycloak'}, ssoAutoLogin: true} as any);
    jest.spyOn(console, 'error');
});

afterEach(() => {
    jest.mocked(console.error).mockRestore();
});

describe('App bootstrap', () => {
    it('keeps a pause written after the session check started', async () => {
        const pausedAt = String(Number.MAX_SAFE_INTEGER);
        window.localStorage.setItem(pausedKey, pausedAt);
        jest.mocked(services.users.get).mockResolvedValue({loggedIn: true, username: 'alice', iss: 'https://idp.example.com', groups: []});

        await renderApp();

        expect(window.localStorage.getItem(pausedKey)).toBe(pausedAt);
    });

    it('resumes SSO auto-login when the browser holds an SSO session', async () => {
        jest.mocked(services.users.get).mockResolvedValue({loggedIn: true, username: 'alice', iss: 'https://idp.example.com', groups: []});

        await renderApp();

        expect(window.localStorage.getItem(pausedKey)).toBeNull();
    });

    it('keeps SSO auto-login paused for a local account session', async () => {
        jest.mocked(services.users.get).mockResolvedValue({loggedIn: true, username: 'admin', iss: 'argocd', groups: []});

        await renderApp();

        expect(window.localStorage.getItem(pausedKey)).toBe('0');
    });

    it('renders the page with the settings it bootstrapped with, without waiting on a second request', async () => {
        jest.mocked(services.users.get).mockResolvedValue({loggedIn: true, username: 'admin', iss: 'argocd', groups: []});
        // the bootstrap gets the settings; any later request never answers
        jest.mocked(services.authService.settings)
            .mockReset()
            .mockResolvedValueOnce({help: {}, uiBannerContent: 'Maintenance tonight', uiBannerPermanent: true} as any)
            .mockReturnValue(new Promise(() => {}));

        await renderApp();

        expect(await screen.findByText('Maintenance tonight')).toBeInTheDocument();
    });
});
