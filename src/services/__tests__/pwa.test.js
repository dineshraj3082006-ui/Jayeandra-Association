import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { PwaProvider } from '../../contexts/PwaContext';
import PwaManager from '../../components/PwaManager';
import { applyServiceWorkerUpdate } from '../swRegistration';

describe('PWA Manifest, Icons & Service Worker Policy', () => {
  const rootDir = path.resolve(__dirname, '../../..');

  test('manifest.json defines valid Jayeandra Alumni Association identity and real PNG icons', () => {
    const manifestPath = path.join(rootDir, 'public', 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    expect(manifest.name).toBe('Jayeandra Alumni Association');
    expect(manifest.short_name).toBe('Jayeandra Alumni');
    expect(manifest.display).toBe('standalone');
    expect(manifest.scope).toBe('/');
    expect(manifest.start_url).toMatch(/^\//);
    expect(manifest.theme_color).toBe('#172B46');

    const purposes = manifest.icons.map((i) => `${i.sizes}:${i.purpose}`);
    expect(purposes).toContain('192x192:any');
    expect(purposes).toContain('512x512:any');
    expect(purposes).toContain('512x512:maskable');

    for (const icon of manifest.icons) {
      const iconPath = path.join(rootDir, 'public', icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconPath)).toBe(true);
      const buf = fs.readFileSync(iconPath);
      expect(buf.slice(0, 4).toString('hex').toUpperCase()).toBe('89504E47');
      const [expW, expH] = icon.sizes.split('x').map(Number);
      expect(buf.readUInt32BE(16)).toBe(expW);
      expect(buf.readUInt32BE(20)).toBe(expH);
    }

    const appleTouchPath = path.join(rootDir, 'public', 'icons', 'apple-touch-icon.png');
    expect(fs.existsSync(appleTouchPath)).toBe(true);
    const appleBuf = fs.readFileSync(appleTouchPath);
    expect(appleBuf.readUInt32BE(16)).toBe(180);
    expect(appleBuf.readUInt32BE(20)).toBe(180);
  });

  test('service worker excludes auth, API, cross-origin, and financial routes from caching', () => {
    const swCode = fs.readFileSync(path.join(rootDir, 'public', 'sw.js'), 'utf8');
    expect(swCode).toContain("url.origin !== self.location.origin");
    expect(swCode).toContain("url.pathname.startsWith('/api/')");
    expect(swCode).toContain("request.headers.has('authorization')");
    expect(swCode).toContain("request.method !== 'GET'");
    expect(swCode).toContain('/offline.html');
    expect(swCode).toContain("event?.data?.type === 'SKIP_WAITING'");
  });
});

describe('PWA Install Experience, Offline Indicator & Update Guard', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('shows install banner only after beforeinstallprompt and suppresses repeat prompts on dismiss', async () => {
    render(
      <PwaProvider>
        <PwaManager />
      </PwaProvider>
    );

    expect(screen.queryByRole('complementary', { name: /Install Jayeandra Alumni Association App/i })).not.toBeInTheDocument();

    const promptMock = jest.fn(() => Promise.resolve());
    const bipEvent = new Event('beforeinstallprompt');
    bipEvent.prompt = promptMock;
    bipEvent.userChoice = Promise.resolve({ outcome: 'dismissed' });

    act(() => {
      window.dispatchEvent(bipEvent);
    });

    expect(screen.getByText('Install Jayeandra Alumni App')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Dismiss install banner/i }));
    expect(screen.queryByText('Install Jayeandra Alumni App')).not.toBeInTheDocument();
  });

  test('renders honest offline banner when navigator loses connectivity', () => {
    render(
      <PwaProvider>
        <PwaManager />
      </PwaProvider>
    );

    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(screen.getByText(/Live balances, login, and Razorpay payments require an internet connection/i)).toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    expect(screen.queryByText(/Live balances, login, and Razorpay payments require an internet connection/i)).not.toBeInTheDocument();
  });

  test('refuses service worker reload activation while a Razorpay payment modal is open', () => {
    const postMessage = jest.fn();
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { addEventListener: jest.fn() },
    });

    const activeEl = document.createElement('div');
    activeEl.setAttribute('data-razorpay-active', 'true');
    document.body.appendChild(activeEl);

    try {
      const triggered = applyServiceWorkerUpdate({ postMessage });
      expect(triggered).toBe(false);
      expect(postMessage).not.toHaveBeenCalled();
    } finally {
      activeEl.remove();
    }
  });
});
