import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import EventShowcase from '../../components/EventShowcase';
import AlumniGroupChat from '../../components/AlumniGroupChat';
import MemberDashboard from '../../pages/member/MemberDashboard';
import { useAuth } from '../../contexts/AuthContext';
import { fetchEvents, fetchChatMessages, sendChatMessage, subscribeToCommunityUpdates } from '../communityService';
import { findMemberByAuthUser, findMemberByEmail } from '../memberService';
import { subscribeToMemberPayments, getMemberTransactions } from '../paymentService';
import { fetchVerifiedPaymentStatus, getGatewayConfig, checkBackendHealth } from '../upiGatewayService';

jest.mock('../../contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../../contexts/PwaContext', () => ({
  usePwa: () => ({ showInstallAction: false, promptInstall: jest.fn(), isOnline: true }),
}));

jest.mock('../communityService', () => ({
  fetchEvents: jest.fn(),
  createEvent: jest.fn(),
  updateEvent: jest.fn(),
  deleteEvent: jest.fn(),
  fetchChatMessages: jest.fn(),
  sendChatMessage: jest.fn(),
  deleteChatMessage: jest.fn(),
  subscribeToCommunityUpdates: jest.fn(() => () => {}),
  compressEventImageFile: jest.fn(),
}));

jest.mock('../memberService', () => ({
  toAppMember: (r) => r,
  updateOwnMemberProfile: jest.fn(),
  findMemberByAuthUser: jest.fn(),
  findMemberByEmail: jest.fn(),
  subscribeToActiveMembers: jest.fn(() => () => {}),
}));

jest.mock('../paymentService', () => ({
  WEEKS_LIST: [
    { key: 'w1', label: 'Week 1', amount: 25 },
    { key: 'w2', label: 'Week 2', amount: 25 },
    { key: 'w3', label: 'Week 3', amount: 25 },
    { key: 'w4', label: 'Week 4', amount: 25 },
  ],
  WEEKLY_AMOUNT: 25,
  MONTHLY_AMOUNT: 100,
  subscribeToMemberPayments: jest.fn(),
  getMemberTransactions: jest.fn(),
  findPaymentDoc: jest.fn(),
}));

jest.mock('../upiGatewayService', () => ({
  fetchVerifiedPaymentStatus: jest.fn(),
  getGatewayConfig: jest.fn(() => ({ isLiveKey: false, displayOrigin: 'http://localhost:3000' })),
  checkBackendHealth: jest.fn().mockResolvedValue({ reachable: true, mode: 'test' }),
  prepareUpiOrder: jest.fn(),
  launchRazorpayUpiCheckout: jest.fn(),
}));

describe('Campus EventShowcase, AlumniGroupChat & Heritage Member Dashboard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    subscribeToCommunityUpdates.mockReturnValue(() => {});
    getGatewayConfig.mockReturnValue({ isLiveKey: false, displayOrigin: 'http://localhost:3000' });
    checkBackendHealth.mockResolvedValue({ reachable: true, mode: 'test' });
  });

  test('EventShowcase displays featured admin event photo and switches gallery thumbnails', () => {
    const events = [
      {
        id: 'ev-1',
        title: 'Founders Day Reunion',
        description: 'Alumni lighting the ceremonial lamp.',
        eventDate: '2026-12-10',
        location: 'Campus Hall',
        imageUrl: 'https://example.com/ev1.jpg',
        isFeatured: true,
      },
      {
        id: 'ev-2',
        title: 'Sports Meet Gallery',
        description: 'Track & field highlights.',
        eventDate: '2026-11-18',
        location: 'Playgrounds',
        imageUrl: 'https://example.com/ev2.jpg',
        isFeatured: false,
      },
    ];

    render(<EventShowcase events={events} loading={false} />);
    expect(screen.getByRole('heading', { name: 'Founders Day Reunion' })).toBeInTheDocument();
    expect(screen.getByText('Featured Event')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Preview Sports Meet Gallery' }));
    expect(screen.getByRole('heading', { name: 'Sports Meet Gallery' })).toBeInTheDocument();
  });

  test('AlumniGroupChat loads existing messages and lets signed-in user send a message', async () => {
    fetchChatMessages.mockResolvedValue([
      {
        id: 'msg-1',
        senderUserId: 'other-user',
        senderName: 'Karthik S',
        senderBatch: '22-23',
        senderRole: 'member',
        message: 'Welcome to the alumni hub!',
        createdAt: '2026-12-20T09:00:00.000Z',
      },
    ]);
    sendChatMessage.mockResolvedValue({
      id: 'msg-2',
      senderUserId: 'me-1',
      senderName: 'Arunkumar',
      senderBatch: '23-24',
      senderRole: 'member',
      message: 'Happy to join!',
      createdAt: '2026-12-20T09:05:00.000Z',
    });

    render(
      <AlumniGroupChat
        currentUser={{ id: 'me-1' }}
        isAdmin={false}
        compact
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Welcome to the alumni hub!')).toBeInTheDocument();
    });

    const input = screen.getByLabelText('Write a message to alumni');
    fireEvent.change(input, { target: { value: 'Happy to join!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => {
      expect(sendChatMessage).toHaveBeenCalledWith('Happy to join!');
    });
    expect(screen.getByText('Happy to join!')).toBeInTheDocument();
  });

  test('MemberDashboard overview hides detailed payment tables and group chat embed, showing Event Photos and Monthly Collection', async () => {
    const profile = {
      id: 'mem-1',
      memberId: 'ALM005',
      name: 'Arunkumar',
      email: 'arun@sjsv.in',
      batch: '23-24',
      group: 'Computer Science',
      joiningDate: '2025-06-15',
      currentStatus: 'Employee',
      isActive: true,
    };

    useAuth.mockReturnValue({
      currentUser: { id: 'uid-1', email: 'arun@sjsv.in', memberProfile: profile },
      isAdmin: false,
      isAuthenticated: true,
      logout: jest.fn(),
      refreshCurrentUser: jest.fn(),
      loading: false,
    });

    findMemberByAuthUser.mockResolvedValue(profile);
    findMemberByEmail.mockResolvedValue(null);

    subscribeToMemberPayments.mockImplementation((_memberId, cb) => {
      const now = new Date();
      cb([
        {
          id: 'pay-1',
          memberId: 'ALM005',
          month: now.getMonth() + 1,
          year: now.getFullYear(),
          amount: 100,
          isPaid: true,
          paidWeeksCount: 4,
        },
      ]);
      return () => {};
    });
    getMemberTransactions.mockResolvedValue([]);
    fetchVerifiedPaymentStatus.mockResolvedValue({ transactions: [] });
    fetchEvents.mockResolvedValue([
      {
        id: 'ev-99',
        title: 'Annual Convocation 2026',
        description: 'Graduating alumni showcase.',
        eventDate: '2026-12-12',
        location: 'Villupuram Campus',
        imageUrl: 'https://example.com/convocation.jpg',
        isFeatured: true,
      },
    ]);
    fetchChatMessages.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/member/dashboard']}>
        <MemberDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Annual Convocation 2026')).toBeInTheDocument();
    });

    // Shows member KPI details first, followed by Event Showcase (with voluntary support & no pending reminders)
    expect(screen.getByText(/Months Contributed/i)).toBeInTheDocument();
    expect(screen.getByText(/No pending fees/i)).toBeInTheDocument();
    expect(screen.queryByText(/Pending Payment Reminder/i)).not.toBeInTheDocument();
    expect(screen.getByText('Campus Events & Memories')).toBeInTheDocument();

    // Detailed ledger, weekly payment section, transaction history, and group chat must NOT show on main dashboard
    expect(screen.queryByText(/Contribution Records/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Online Transaction History/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Write a message to alumni')).not.toBeInTheDocument();
  });

  test('MemberDashboard ?tab=chat opens the dedicated Alumni Group Chat view', async () => {
    const profile = {
      id: 'mem-1',
      memberId: 'ALM005',
      name: 'Arunkumar',
      email: 'arun@sjsv.in',
      batch: '23-24',
      group: 'Computer Science',
      joiningDate: '2025-06-15',
      isActive: true,
    };

    useAuth.mockReturnValue({
      currentUser: { id: 'uid-1', email: 'arun@sjsv.in', memberProfile: profile },
      isAdmin: false,
      isAuthenticated: true,
      logout: jest.fn(),
      refreshCurrentUser: jest.fn(),
      loading: false,
    });

    findMemberByAuthUser.mockResolvedValue(profile);
    subscribeToMemberPayments.mockImplementation((_memberId, cb) => {
      cb([]);
      return () => {};
    });
    getMemberTransactions.mockResolvedValue([]);
    fetchVerifiedPaymentStatus.mockResolvedValue({ transactions: [] });
    fetchEvents.mockResolvedValue([]);
    fetchChatMessages.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/member/dashboard?tab=chat']}>
        <MemberDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText('Write a message to alumni')).toBeInTheDocument();
    });
  });

  test('MemberDashboard ?tab=payments shows voluntary contribution records without week-wise breakdown', async () => {
    const profile = {
      id: 'mem-1',
      memberId: 'ALM005',
      name: 'Arunkumar',
      email: 'arun@sjsv.in',
      batch: '23-24',
      group: 'Computer Science',
      joiningDate: '2025-06-15',
      isActive: true,
    };

    useAuth.mockReturnValue({
      currentUser: { id: 'uid-1', email: 'arun@sjsv.in', memberProfile: profile },
      isAdmin: false,
      isAuthenticated: true,
      logout: jest.fn(),
      refreshCurrentUser: jest.fn(),
      loading: false,
    });

    findMemberByAuthUser.mockResolvedValue(profile);
    subscribeToMemberPayments.mockImplementation((_memberId, cb) => {
      cb([]);
      return () => {};
    });
    getMemberTransactions.mockResolvedValue([]);
    fetchVerifiedPaymentStatus.mockResolvedValue({ transactions: [] });
    fetchEvents.mockResolvedValue([]);
    fetchChatMessages.mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/member/dashboard?tab=payments']}>
        <MemberDashboard />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Contribution Records \(/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/100% self-interest voluntary contributions/i)).toBeInTheDocument();
    expect(screen.queryByText(/Week 1/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Weekly Breakdown/i)).not.toBeInTheDocument();
  });
});
