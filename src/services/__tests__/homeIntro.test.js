import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HomePage from '../../pages/public/HomePage';
import { useAuth } from '../../contexts/AuthContext';
import { usePwa } from '../../contexts/PwaContext';
import {
  subscribeToActiveMembers,
  subscribeToDirectoryMembers,
  getPublicHomeSummary,
} from '../memberService';
import { getMonthlyTotals, getPaymentStatusOverview } from '../paymentService';
import {
  shouldPlayHomepageIntro,
  markHomepageIntroConsumed,
  resetHomepageIntroForTest,
} from '../introOrchestrator';

jest.mock('../../contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../../contexts/PwaContext', () => ({
  usePwa: jest.fn(),
}));

jest.mock('../memberService', () => ({
  subscribeToActiveMembers: jest.fn(),
  subscribeToDirectoryMembers: jest.fn(),
  getPublicHomeSummary: jest.fn(),
}));

jest.mock('../paymentService', () => ({
  getMonthlyTotals: jest.fn(),
  getPaymentStatusOverview: jest.fn(),
}));

describe('Homepage 5-Stage Intro Orchestrator & Choreography', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    jest.useFakeTimers();
    resetHomepageIntroForTest();
    window.__FORCE_HOME_INTRO_FOR_TEST__ = true;
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';

    useAuth.mockReturnValue({
      currentUser: null,
      isAdmin: false,
      isAuthenticated: false,
      logout: jest.fn(),
    });
    usePwa.mockReturnValue({
      showInstallAction: false,
      promptInstall: jest.fn(),
    });
    subscribeToActiveMembers.mockReturnValue(() => {});
    subscribeToDirectoryMembers.mockReturnValue(() => {});
    getPublicHomeSummary.mockResolvedValue({ status: 'unavailable' });
    getMonthlyTotals.mockResolvedValue([]);
    getPaymentStatusOverview.mockResolvedValue(null);

    window.matchMedia = jest.fn(() => ({
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }));
  });

  afterEach(() => {
    jest.useRealTimers();
    delete window.__FORCE_HOME_INTRO_FOR_TEST__;
    window.matchMedia = originalMatchMedia;
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  });

  test('plays once per browser load/refresh on Homepage and skips after SPA mark or reduced motion', () => {
    expect(shouldPlayHomepageIntro()).toBe(true);
    markHomepageIntroConsumed();
    expect(shouldPlayHomepageIntro()).toBe(false);

    resetHomepageIntroForTest();
    window.matchMedia = jest.fn(() => ({ matches: true }));
    expect(shouldPlayHomepageIntro()).toBe(false);
  });

  test('progresses cleanly through Splash -> Fill -> Morph -> Hero Reveal -> Done and unlocks scroll', async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    // Stage 1 (0s): Splash overlay mounted, scroll locked
    expect(screen.getByTestId('home-intro-curtain')).toHaveAttribute('data-stage', 'splash');
    expect(document.body.style.overflow).toBe('hidden');
    expect(document.body.dataset.homeIntroCurtain).toBe('true');

    // Stage 2 (1.0s): Solid fill & spotlight expansion
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('home-intro-curtain')).toHaveAttribute('data-stage', 'fill');

    // Stage 3 (1.7s): Curtain-up morph into navbar
    act(() => {
      jest.advanceTimersByTime(700);
    });
    expect(screen.getByTestId('home-intro-curtain')).toHaveAttribute('data-stage', 'morph');

    // Stage 4 (2.3s): Scroll immediately unlocked, curtain removed, staggered hero reveal active
    act(() => {
      jest.advanceTimersByTime(600);
    });
    expect(screen.queryByTestId('home-intro-curtain')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(document.body.dataset.homeIntroCurtain).toBeUndefined();
    expect(screen.getByTestId('hero-title-word-1')).toHaveClass('intro-word-reveal');
    expect(screen.getByTestId('hero-title-word-2')).toHaveClass('intro-word-reveal');
    expect(screen.getByTestId('hero-photo-card')).toHaveClass('intro-photo-reveal');

    // Stage 5 (3.35s): Intro completes cleanly with zero leftover filter classes
    act(() => {
      jest.advanceTimersByTime(1050);
    });
    expect(screen.queryByTestId('hero-title-word-1')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Jayeandra Alumni Association/i })).toBeInTheDocument();

    await act(async () => {
      await Promise.resolve();
    });
  });

  test('pressing Escape skips splash immediately and unlocks scrolling', async () => {
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('home-intro-curtain')).toHaveAttribute('data-stage', 'splash');
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(screen.queryByTestId('home-intro-curtain')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
    expect(shouldPlayHomepageIntro()).toBe(false);

    await act(async () => {
      await Promise.resolve();
    });
  });
});
