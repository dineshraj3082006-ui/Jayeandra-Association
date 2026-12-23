import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import MembersPage from '../../pages/public/MembersPage';
import EventsPage from '../../pages/public/EventsPage';
import EventShowcase from '../../components/EventShowcase';
import { useAuth } from '../../contexts/AuthContext';
import { subscribeToDirectoryMembers } from '../memberService';
import { fetchPublicEvents, registerEventTeam } from '../communityService';

jest.mock('../../contexts/AuthContext', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../../contexts/PwaContext', () => ({
  usePwa: () => ({ showInstallAction: false, promptInstall: jest.fn(), isOnline: true }),
}));

jest.mock('../memberService', () => ({
  subscribeToDirectoryMembers: jest.fn(),
}));

jest.mock('../communityService', () => ({
  fetchPublicEvents: jest.fn(),
  registerEventTeam: jest.fn(),
}));

describe('Public Alumni Directory & Events/Team Registration Pages', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAuth.mockReturnValue({
      currentUser: null,
      isAdmin: false,
      isMember: false,
      isAuthenticated: false,
      logout: jest.fn(),
    });
  });

  test('allows unlogged visitors to browse public Alumni Directory without exposing private PII', () => {
    subscribeToDirectoryMembers.mockImplementation((cb) => {
      cb([
        {
          id: 'u-1',
          memberId: 'ALM101',
          name: 'Karthikeyan S',
          batch: '22-23',
          group: 'Computer Science',
          joiningDate: '2026-11-01',
          isActive: true,
          notes: 'Software Engineer in Chennai',
        },
      ]);
      return () => {};
    });

    render(
      <MemoryRouter>
        <MembersPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Alumni Directory' })).toBeInTheDocument();
    expect(screen.getByText('Karthikeyan S')).toBeInTheDocument();
    expect(screen.getByText('ALM101')).toBeInTheDocument();
    expect(screen.getByText(/1 Alumni Member/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Join Directory/i })).toHaveAttribute('href', '/member/register');
    expect(screen.queryByText(/secret@example\.com/i)).not.toBeInTheDocument();
  });

  test('displays Events & Memories and lets visitors register a team on an open event', async () => {
    fetchPublicEvents.mockResolvedValue([
      {
        id: 'ev-open-1',
        title: 'Annual Alumni Cricket Meet',
        description: 'Friendly batch cricket tournament.',
        eventDate: '2027-02-15',
        location: 'Campus Sports Ground',
        imageUrl: 'https://example.com/cricket.jpg',
        category: 'event',
        registrationOpen: true,
        maxTeamSize: 6,
        teamCount: 2,
      },
      {
        id: 'mem-1',
        title: '2025 Alumni Reunion Photos',
        description: 'Memorable gathering of 2015-2024 batches.',
        eventDate: '2025-12-20',
        location: 'Auditorium',
        imageUrl: 'https://example.com/reunion.jpg',
        category: 'memory',
        registrationOpen: false,
      },
    ]);

    registerEventTeam.mockResolvedValue({
      id: 'reg-1',
      eventId: 'ev-open-1',
      teamName: 'Batch 23 Eagles',
      captainName: 'Praveen Kumar',
      teamSize: 4,
    });

    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Annual Alumni Cricket Meet')).toBeInTheDocument();
    expect(screen.getByText('2025 Alumni Reunion Photos')).toBeInTheDocument();
    expect(screen.getByText(/2 teams joined/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Register Team' }));

    fireEvent.change(screen.getByLabelText(/Team Name \*/i), {
      target: { value: 'Batch 23 Eagles' },
    });
    fireEvent.change(screen.getByLabelText(/Captain \/ Lead Name \*/i), {
      target: { value: 'Praveen Kumar' },
    });
    fireEvent.change(screen.getByLabelText(/Captain Email \*/i), {
      target: { value: 'praveen@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/Captain Mobile Number \*/i), {
      target: { value: '9876543210' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Submit Team Registration/i }));

    await waitFor(() => {
      expect(screen.getByText('Team Registered Successfully!')).toBeInTheDocument();
    });
    expect(registerEventTeam).toHaveBeenCalledWith(
      'ev-open-1',
      expect.objectContaining({
        teamName: 'Batch 23 Eagles',
        captainName: 'Praveen Kumar',
      })
    );
  });

  test('redirects directly to YouTube when clicking a video alumni memory on EventsPage and EventShowcase', async () => {
    const ytMemory = {
      id: 'mem-vid-1',
      title: '2026 Alumni Reunion Video Highlights',
      description: 'Watch the alumni meet cultural highlights.',
      eventDate: '2026-08-15',
      location: 'School Auditorium',
      imageUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      videoUrl: 'https://youtu.be/dQw4w9WgXcQ',
      category: 'memory',
      isFeatured: true,
    };

    fetchPublicEvents.mockResolvedValue([ytMemory]);

    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>
    );

    const watchLink = await screen.findByRole('link', { name: /Watch 2026 Alumni Reunion Video Highlights on YouTube/i });
    expect(watchLink).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(watchLink).toHaveAttribute('target', '_blank');
    expect(watchLink).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.getByText('Video Memory')).toBeInTheDocument();
    expect(screen.getByText(/Watch on YouTube/i)).toBeInTheDocument();
    expect(screen.queryByText(/Register Team/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Registration Unavailable/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/teams joined/i)).not.toBeInTheDocument();

    render(<EventShowcase events={[ytMemory]} loading={false} />);
    const spotlightLinks = screen.getAllByRole('link', { name: /Watch 2026 Alumni Reunion Video Highlights on YouTube/i });
    expect(spotlightLinks.length).toBeGreaterThanOrEqual(2);
    expect(spotlightLinks[1]).toHaveAttribute('href', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  test('automatically classifies past-dated items (e.g., 2022-07-02) as Memories instead of Upcoming Events', async () => {
    fetchPublicEvents.mockResolvedValue([
      {
        id: 'past-2022',
        title: 'Alumini Meet (2022)',
        eventDate: '2022-07-02',
        location: 'Jayeandra School',
        imageUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
        videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
        category: 'event',
        registrationOpen: false,
      },
    ]);

    render(
      <MemoryRouter>
        <EventsPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Alumini Meet (2022)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Events (0)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Memories (1)' })).toBeInTheDocument();
    expect(screen.getByText('Video Memory')).toBeInTheDocument();
    expect(screen.queryByText('Upcoming Event')).not.toBeInTheDocument();
  });
});
