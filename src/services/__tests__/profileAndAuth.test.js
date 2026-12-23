import React from 'react';
import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  CURRENT_STATUS_OPTIONS,
  sanitizeProfileByStatus,
  validateMemberProfileForm,
} from '../profileSchema';
import { toDirectoryMember } from '../memberService';
import { getCanonicalUrl } from '../../config/siteConfig';
import PageMeta from '../../components/PageMeta';
import { shouldPlayHomepageIntro, resetHomepageIntroForTest } from '../introOrchestrator';
import MemberRegisterPage from '../../pages/member/MemberRegisterPage';
import LoginPage from '../../pages/admin/LoginPage';
import HomePage from '../../pages/public/HomePage';

import PaymentStatusPage from '../../pages/public/PaymentStatusPage';
import { fetchVerifiedPaymentStatus } from '../upiGatewayService';

const mockRpc = jest.fn();
const mockGetSession = jest.fn(() => Promise.resolve({ data: { session: null }, error: null }));
const mockRefreshSession = jest.fn(() => Promise.resolve({ data: { session: null }, error: null }));

jest.mock('../../supabase', () => {
  const makeChannel = () => {
    const ch = {
      on: () => ch,
      subscribe: () => ch,
    };
    return ch;
  };
  const makeQuery = () => {
    const q = {
      select: () => q,
      eq: () => q,
      neq: () => q,
      order: () => q,
      maybeSingle: () => Promise.resolve({ data: null, error: null }),
      then: (cb) => Promise.resolve({ data: [], error: null }).then(cb),
    };
    return q;
  };
  return {
    supabase: {
      auth: {
        signUp: () => Promise.resolve({ data: { user: null }, error: null }),
        signInWithPassword: () => Promise.resolve({ data: { user: null }, error: null }),
        getSession: (...args) => mockGetSession(...args),
        refreshSession: (...args) => mockRefreshSession(...args),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      },
      rpc: (...args) => mockRpc(...args),
      channel: makeChannel,
      removeChannel: () => {},
      from: makeQuery,
    },
  };
});

let mockAuthState = {
  login: jest.fn(),
  logout: jest.fn(),
  isAuthenticated: false,
  isAdmin: false,
  isMember: false,
  currentUser: null,
};

jest.mock('../../contexts/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

beforeEach(() => {
  mockRpc.mockReset();
  mockAuthState = {
    login: jest.fn(),
    logout: jest.fn(),
    isAuthenticated: false,
    isAdmin: false,
    isMember: false,
    currentUser: null,
  };
});

describe('Frontend Profile Validation & Privacy Mapping', () => {
  test('supports all 7 statuses cleanly', () => {
    expect(CURRENT_STATUS_OPTIONS).toEqual([
      'Student',
      'Employee',
      'Self-employed / Business Owner',
      'Entrepreneur',
      'Freelancer',
      'Looking for Opportunities',
      'Other',
    ]);
  });

  test('clears stale hidden conditional fields when switching status', () => {
    const cleaned = sanitizeProfileByStatus({
      name: 'Test Member',
      email: 'test@example.com',
      phone: '9876543210',
      currentStatus: 'Entrepreneur',
      startupName: 'NovaTech',
      industry: 'SaaS',
      profession: 'Founder',
      companyName: 'Old Employer',
      currentYearOfStudy: '2nd Year',
      collegeLocation: 'Chennai',
    });

    expect(cleaned.startupName).toBe('NovaTech');
    expect(cleaned.companyName).toBe('');
    expect(cleaned.currentYearOfStudy).toBe('');
    expect(cleaned.collegeLocation).toBe('');
  });

  test('toDirectoryMember strictly exposes only approved non-PII directory fields', () => {
    const mapped = toDirectoryMember({
      id: 'u1',
      member_id: 'ALM001',
      name: 'Arun Kumar',
      email: 'private-email@example.com',
      phone: '9876543210',
      date_of_birth: '2000-01-01',
      register_number: 'REG12345',
      batch: '23-24',
      school_group: 'Computer Science',
      joining_date: '2026-01-01',
      is_active: true,
      current_status: 'Employee',
      notes: 'Software Engineer',
      role: 'member',
    });

    expect(mapped.memberId).toBe('ALM001');
    expect(mapped.name).toBe('Arun Kumar');
    expect(mapped.currentStatus).toBe('Employee');
    expect(mapped.email).toBeUndefined();
    expect(mapped.phone).toBeUndefined();
    expect(mapped.dateOfBirth).toBeUndefined();
    expect(mapped.registerNumber).toBeUndefined();
    expect(mapped.role).toBeUndefined();
  });

  test('validates Student required fields only when Student is selected', () => {
    const invalidStudent = validateMemberProfileForm(
      {
        name: 'Arun',
        email: 'arun@example.com',
        phone: '9876543210',
        batch: '23-24',
        group: 'Computer Science',
        currentStatus: 'Student',
        password: 'password123',
        confirmPassword: 'password123',
      },
      { requirePassword: true, requireStatus: true }
    );
    expect(invalidStudent.valid).toBe(false);
    expect(invalidStudent.errors.institutionName).toBeTruthy();
    expect(invalidStudent.errors.degree).toBeTruthy();
    expect(invalidStudent.errors.companyName).toBeUndefined();
  });
});

describe('MemberRegisterPage UI & Conditional Fields', () => {
  test('renders 4 organized sections and switches dynamic fields per status', () => {
    render(
      <MemoryRouter>
        <MemberRegisterPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/SECTION 1 – Personal Information/i)).toBeInTheDocument();
    expect(screen.getByText(/SECTION 2 – Academic Information/i)).toBeInTheDocument();
    expect(screen.getByText(/SECTION 3 – Current Professional Information/i)).toBeInTheDocument();
    expect(screen.getByText(/SECTION 4 – Account Information/i)).toBeInTheDocument();

    const statusSelect = screen.getByLabelText(/What is your current status/i);

    fireEvent.change(statusSelect, { target: { value: 'Student' } });
    expect(screen.getByLabelText(/Currently Studying College \/ Institution Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Current Year of Study/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Company \/ Organization Name/i)).not.toBeInTheDocument();

    fireEvent.change(statusSelect, { target: { value: 'Employee' } });
    expect(screen.getByLabelText(/Company \/ Organization Name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Current Job Title \/ Designation/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Current Year of Study/i)).not.toBeInTheDocument();

    fireEvent.change(statusSelect, { target: { value: 'Entrepreneur' } });
    expect(screen.getByLabelText(/Startup \/ Venture Name/i)).toBeInTheDocument();

    fireEvent.change(statusSelect, { target: { value: 'Self-employed / Business Owner' } });
    expect(screen.getByLabelText(/Business \/ Organization Name/i)).toBeInTheDocument();

    fireEvent.change(statusSelect, { target: { value: 'Freelancer' } });
    expect(screen.getByLabelText(/Area of Specialization/i)).toBeInTheDocument();
  });
});

describe('PaymentStatusPage Overview Privacy Compatibility', () => {
  test('shows aggregate summary & own row details while hiding other members amounts', async () => {
    mockAuthState = {
      login: jest.fn(),
      logout: jest.fn(),
      isAuthenticated: true,
      isAdmin: false,
      isMember: true,
      currentUser: {
        id: 'auth-u1',
        email: 'm1@example.com',
        role: 'member',
        memberProfile: { id: 'uuid-m1', memberId: 'ALM001', name: 'Member One', isActive: true },
      },
    };

    mockRpc.mockImplementation((fnName) => {
      if (fnName === 'get_member_directory') {
        return Promise.resolve({
          data: [
            { id: 'uuid-m1', member_id: 'ALM001', name: 'Member One', batch: '23-24', school_group: 'Computer Science', is_active: true },
            { id: 'uuid-m2', member_id: 'ALM002', name: 'Member Two', batch: '24-25', school_group: 'Commerce', is_active: true },
          ],
          error: null,
        });
      }
      if (fnName === 'get_payment_status_overview') {
        return Promise.resolve({
          data: {
            summary: { totalMembers: 2, fullPaidCount: 0, partialPaidCount: 2, unpaidCount: 0, totalCollected: 75, totalTarget: 200 },
            myPayment: { member_id: 'ALM001', month: 12, year: 2026, is_paid: false, amount: 25, weeks: { w1: true, w2: false, w3: false, w4: false } },
            memberStatuses: [
              { memberId: 'ALM001', status: 'partial' },
              { memberId: 'ALM002', status: 'partial' },
            ],
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    render(
      <MemoryRouter>
        <PaymentStatusPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Member Two').length).toBeGreaterThanOrEqual(1);
    });

    // Aggregate total collected renders while other member's row marks amount as Private
    expect(screen.getAllByText(/₹75/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Private').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Voluntary contribution recorded').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/Week 1/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/₹50/)).not.toBeInTheDocument();
  });
});

describe('Homepage Public CTA & RPC Availability Handling', () => {
  test('renders real metrics when get_public_home_summary succeeds and safe fallback when unavailable', async () => {
    mockRpc.mockResolvedValue({ data: { activeMemberCount: 5, currentMonthCollected: 400 }, error: null });
    const { unmount } = render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    const registerBtns = await screen.findAllByRole('button', { name: /Register as a Member/i });
    expect(registerBtns.length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByText('5')).toBeInTheDocument();
    expect(await screen.findByText('₹400')).toBeInTheDocument();
    unmount();

    mockRpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Not found' } });
    render(
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    );

    expect(await screen.findByText('Sign in to view directory')).toBeInTheDocument();
    expect(screen.getByText('Sign in to view ledger')).toBeInTheDocument();
    expect(screen.queryByText('₹0')).not.toBeInTheDocument();
  });

  test('resolves canonical URL via centralized siteConfig helper', () => {
    const prev = process.env.REACT_APP_SITE_URL;
    process.env.REACT_APP_SITE_URL = 'https://alumni.example.org/';
    expect(getCanonicalUrl('/about')).toBe('https://alumni.example.org/about');
    if (prev === undefined) delete process.env.REACT_APP_SITE_URL;
    else process.env.REACT_APP_SITE_URL = prev;
  });
});

describe('Admin LoginPage Security Hardening', () => {
  test('does not prefill admin credentials or render quick-fill admin button', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const emailInput = screen.getByPlaceholderText(/admin@association\.org/i);
    const passwordInput = screen.getByPlaceholderText(/Enter password/i);
    expect(emailInput.value).toBe('');
    expect(passwordInput.value).toBe('');
    expect(screen.queryByText(/Auto-fill/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/association@123/i)).not.toBeInTheDocument();
  });
});

describe('UPI Gateway Token Refresh & 401 Retry Regression', () => {
  test('refreshes near-expired token proactively and retries once on HTTP 401', async () => {
    const originalFetch = global.fetch;
    const expiredEpochSec = Math.floor(Date.now() / 1000) - 30;
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: 'stale-jwt-token',
          expires_at: expiredEpochSec,
        },
      },
      error: null,
    });
    mockRefreshSession
      .mockResolvedValueOnce({
        data: { session: { access_token: 'refreshed-jwt-1' } },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { session: { access_token: 'refreshed-jwt-2' } },
        error: null,
      });

    const fetchCalls = [];
    global.fetch = jest.fn(async (_url, opts) => {
      fetchCalls.push(opts?.headers?.Authorization);
      if (fetchCalls.length === 1) {
        return {
          ok: false,
          status: 401,
          json: async () => ({ error: 'Invalid or expired session token.' }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ outstandingBalance: 75, transactions: [] }),
      };
    });

    try {
      const result = await fetchVerifiedPaymentStatus({ memberId: 'ALM001', month: 12, year: 2026 });
      expect(result.outstandingBalance).toBe(75);
      expect(fetchCalls).toEqual(['Bearer refreshed-jwt-1', 'Bearer refreshed-jwt-2']);
      expect(mockRefreshSession).toHaveBeenCalledTimes(2);
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe('Frontend Supabase Initialization & Placeholder Guard', () => {
  test('never connects to placeholder.supabase.co when env vars are missing and returns clear config error', async () => {
    const prevUrl = process.env.REACT_APP_SUPABASE_URL;
    const prevKey = process.env.REACT_APP_SUPABASE_ANON_KEY;
    const origError = console.error;
    const logged = [];
    console.error = (...args) => logged.push(args.join(' '));

    delete process.env.REACT_APP_SUPABASE_URL;
    delete process.env.REACT_APP_SUPABASE_ANON_KEY;

    try {
      let supaModule;
      const createClientSpy = jest.fn();

      jest.isolateModules(() => {
        jest.unmock('../../supabase');
        jest.doMock('@supabase/supabase-js', () => ({ createClient: createClientSpy }));
        supaModule = require('../../supabase');
      });

      expect(supaModule.isSupabaseConfigured).toBe(false);
      expect(supaModule.getSupabaseConfigError()).toBe(supaModule.SUPABASE_CONFIG_ERROR);
      expect(createClientSpy).not.toHaveBeenCalled();
      expect(logged.some((msg) => msg.includes('REACT_APP_SUPABASE_URL'))).toBe(true);

      const sessionRes = await supaModule.supabase.auth.getSession();
      expect(sessionRes).toEqual({ data: { session: null }, error: null });

      const signInRes = await supaModule.supabase.auth.signInWithPassword({
        email: 'member@example.com',
        password: 'password123',
      });
      expect(signInRes.error).toBeInstanceOf(Error);
      expect(signInRes.error.code).toBe('SUPABASE_NOT_CONFIGURED');
      expect(signInRes.error.message).toBe(supaModule.SUPABASE_CONFIG_ERROR);

      const rpcRes = await supaModule.supabase.rpc('get_public_home_summary');
      expect(rpcRes.error.code).toBe('SUPABASE_NOT_CONFIGURED');
    } finally {
      console.error = origError;
      if (prevUrl === undefined) delete process.env.REACT_APP_SUPABASE_URL;
      else process.env.REACT_APP_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.REACT_APP_SUPABASE_ANON_KEY;
      else process.env.REACT_APP_SUPABASE_ANON_KEY = prevKey;
    }
  });

  test('normalizes quoted REACT_APP_SUPABASE_* values and initializes real client when configured', () => {
    const prevUrl = process.env.REACT_APP_SUPABASE_URL;
    const prevKey = process.env.REACT_APP_SUPABASE_ANON_KEY;

    process.env.REACT_APP_SUPABASE_URL = ' "https://msderwhvfqztqhfwcyjc.supabase.co/" ';
    process.env.REACT_APP_SUPABASE_ANON_KEY = " 'public-anon-test-key' ";

    try {
      let supaModule;
      const mockClient = { auth: { getSession: jest.fn() } };
      const createClientSpy = jest.fn(() => mockClient);

      jest.isolateModules(() => {
        jest.unmock('../../supabase');
        jest.doMock('@supabase/supabase-js', () => ({ createClient: createClientSpy }));
        supaModule = require('../../supabase');
      });

      expect(supaModule.isSupabaseConfigured).toBe(true);
      expect(supaModule.getSupabaseConfigError()).toBe('');
      expect(createClientSpy).toHaveBeenCalledTimes(1);
      expect(createClientSpy).toHaveBeenCalledWith(
        'https://msderwhvfqztqhfwcyjc.supabase.co',
        'public-anon-test-key',
        expect.objectContaining({
          auth: { persistSession: true, autoRefreshToken: true },
        })
      );
      expect(supaModule.supabase).toBe(mockClient);
    } finally {
      if (prevUrl === undefined) delete process.env.REACT_APP_SUPABASE_URL;
      else process.env.REACT_APP_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.REACT_APP_SUPABASE_ANON_KEY;
      else process.env.REACT_APP_SUPABASE_ANON_KEY = prevKey;
    }
  });
});

describe('SEO Metadata Hardening', () => {
  /* eslint-disable testing-library/no-node-access */
  test('PageMeta sets keywords, OG/Twitter tags, canonical URL, and JSON-LD alternateName', () => {
    const prevSiteUrl = process.env.REACT_APP_SITE_URL;
    process.env.REACT_APP_SITE_URL = 'https://jayeandra-association.vercel.app';

    try {
      const sampleJsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'Jayeandra Alumni Association',
        alternateName: [
          'Jayendra Association',
          'Jayeandra Alumini Association',
          'Jayeandra Alumini',
        ],
      };

      render(
        <PageMeta
          title="Jayeandra Alumni Association | Sri Jayeandra Saraswathy Vidyaalayaa"
          description="Official alumni portal for Jayendra Association and Jayeandra Alumini."
          keywords="jayendra association, jayeandra alumini association, jayeandra alumini"
          canonicalPath="/events"
          jsonLd={sampleJsonLd}
        />
      );

      expect(document.title).toBe(
        'Jayeandra Alumni Association | Sri Jayeandra Saraswathy Vidyaalayaa'
      );
      expect(document.querySelector('meta[name="keywords"]')?.getAttribute('content')).toContain(
        'jayeandra alumini association'
      );
      expect(document.querySelector('meta[property="og:site_name"]')?.getAttribute('content')).toBe(
        'Jayeandra Alumni Association'
      );
      expect(document.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(
        'Jayeandra Alumni Association | Sri Jayeandra Saraswathy Vidyaalayaa'
      );
      expect(document.querySelector('meta[name="twitter:title"]')?.getAttribute('content')).toBe(
        'Jayeandra Alumni Association | Sri Jayeandra Saraswathy Vidyaalayaa'
      );
      expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
        'https://jayeandra-association.vercel.app/events'
      );

      const scriptEl = document.getElementById('jayeandra-structured-data');
      expect(scriptEl).not.toBeNull();
      const parsed = JSON.parse(scriptEl.textContent);
      expect(parsed.alternateName).toEqual(
        expect.arrayContaining([
          'Jayendra Association',
          'Jayeandra Alumini Association',
          'Jayeandra Alumini',
        ])
      );
    } finally {
      if (prevSiteUrl === undefined) delete process.env.REACT_APP_SITE_URL;
      else process.env.REACT_APP_SITE_URL = prevSiteUrl;
    }
  });

  test('PageMeta enforces noindex and removes canonical/structured data for private routes', () => {
    render(
      <PageMeta
        title="Member Dashboard"
        description="Private portal"
        canonicalPath="/member/dashboard"
        noindex
      />
    );

    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow'
    );
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.getElementById('jayeandra-structured-data')).toBeNull();
  });
  /* eslint-enable testing-library/no-node-access */

  test('skips homepage intro splash curtain for search engine crawlers', () => {
    const prevUA = navigator.userAgent;
    const prevForce = window.__FORCE_HOME_INTRO_FOR_TEST__;
    resetHomepageIntroForTest();
    window.__FORCE_HOME_INTRO_FOR_TEST__ = true;
    Object.defineProperty(window.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      configurable: true,
    });

    try {
      expect(shouldPlayHomepageIntro()).toBe(false);
    } finally {
      Object.defineProperty(window.navigator, 'userAgent', {
        value: prevUA,
        configurable: true,
      });
      if (prevForce === undefined) delete window.__FORCE_HOME_INTRO_FOR_TEST__;
      else window.__FORCE_HOME_INTRO_FOR_TEST__ = prevForce;
      resetHomepageIntroForTest();
    }
  });
});
