import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CircularCarousel, { CAMPUS_CAROUSEL_ITEMS } from '../../components/CircularCarousel';
import HomePage from '../../pages/public/HomePage';
import { useAuth } from '../../contexts/AuthContext';
import { usePwa } from '../../contexts/PwaContext';
import {
  subscribeToActiveMembers,
  subscribeToDirectoryMembers,
  getPublicHomeSummary,
} from '../memberService';
import { getMonthlyTotals, getPaymentStatusOverview } from '../paymentService';
import { markHomepageIntroConsumed } from '../introOrchestrator';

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

describe('CircularCarousel & Homepage Campus Gallery', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    markHomepageIntroConsumed();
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
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  test('renders CircularCarousel with all 10 campus items and triggers onItemClick', () => {
    const handleClick = jest.fn();
    render(
      <CircularCarousel
        items={CAMPUS_CAROUSEL_ITEMS}
        preset="cylinder"
        intro="none"
        captions
        onItemClick={handleClick}
      />
    );

    expect(CAMPUS_CAROUSEL_ITEMS).toHaveLength(10);
    const slides = screen.getAllByRole('group');
    expect(slides).toHaveLength(10);
    expect(screen.getByText(CAMPUS_CAROUSEL_ITEMS[0].title)).toBeInTheDocument();

    fireEvent.click(slides[0]);
    expect(handleClick).toHaveBeenCalledWith(CAMPUS_CAROUSEL_ITEMS[0], 0);
  });

  test('renders Campus Through the Years carousel on HomePage across desktop and mobile media queries', async () => {
    window.matchMedia = jest.fn().mockImplementation((query) => ({
      matches: query.includes('max-width: 767.98px'),
      media: query,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }));

    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    expect(screen.getByText('Campus Through the Years')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3D Ring' })).toHaveAttribute('aria-pressed', 'true');
    const orbitButton = screen.getByRole('button', { name: 'Orbit' });
    fireEvent.click(orbitButton);
    expect(orbitButton).toHaveAttribute('aria-pressed', 'true');

    const slides = screen.getAllByRole('group', { name: /of 10/i });
    expect(slides).toHaveLength(10);
    fireEvent.click(slides[0]);
    expect(await screen.findByText('1 / 10')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    expect(await screen.findByText('2 / 10')).toBeInTheDocument();
  });
});
