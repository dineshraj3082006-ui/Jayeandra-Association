import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import PortalShell from '../../components/PortalShell';
import {
  FaTachometerAlt,
  FaComments,
  FaUserGraduate,
  FaCreditCard,
  FaHistory,
  FaBell,
  FaUsers,
  FaCalendarCheck,
} from 'react-icons/fa';

/**
 * Unified Member Portal Shell keeping the sidebar, header, and mobile navigation
 * identical across /member/dashboard, /members, and /payment-status.
 */
export default function MemberShell({
  activeKey = 'dashboard',
  onSelectSection = null,
  memberProfile = null,
  badges = {},
  headerTitle = '',
  headerSubtitle = '',
  headerActions = null,
  children,
}) {
  const { currentUser, isAdmin, logout } = useAuth();
  const navigate = useNavigate();

  const resolvedProfile = memberProfile || currentUser?.memberProfile || null;
  const userName =
    resolvedProfile?.name ||
    currentUser?.displayName ||
    currentUser?.email?.split('@')[0] ||
    'Alumni Member';
  const userMeta =
    resolvedProfile?.memberId ||
    (isAdmin ? 'ADMIN-01' : currentUser?.email || 'Member Account');

  async function handleLogout() {
    navigate('/', { replace: true });
    try {
      await logout();
    } catch (err) {
      console.warn('Member portal logout error:', err);
    }
  }

  function handleSelectNav(key) {
    if (onSelectSection) {
      onSelectSection(key);
      return;
    }
    const targetUrl = key === 'dashboard' ? '/member/dashboard' : `/member/dashboard?tab=${encodeURIComponent(key)}`;
    navigate(targetUrl);
  }

  const navItems = [
    {
      key: 'dashboard',
      group: 'Member Portal',
      label: 'Dashboard',
      mobileLabel: 'Home',
      icon: <FaTachometerAlt />,
    },
    {
      key: 'chat',
      group: 'Member Portal',
      label: 'Group Chat',
      mobileLabel: 'Chat',
      icon: <FaComments />,
    },
    {
      key: 'payments',
      group: 'Member Portal',
      label: 'My Contributions',
      mobileLabel: 'Pay',
      icon: <FaCreditCard />,
      badge: badges.payments ?? null,
      badgeBg: 'warning',
    },
    {
      key: 'profile',
      group: 'Member Portal',
      label: 'My Profile',
      mobileLabel: 'Profile',
      icon: <FaUserGraduate />,
    },
    {
      key: 'history',
      group: 'Member Portal',
      label: 'Payment History',
      mobileLabel: 'History',
      icon: <FaHistory />,
      badge: badges.history ?? null,
      badgeBg: 'info',
    },
    {
      key: 'notifications',
      group: 'Member Portal',
      label: 'Notifications',
      icon: <FaBell />,
      badge: badges.notifications ?? null,
      badgeBg: badges.notificationUrgent ? 'danger' : 'warning',
      badgeText: badges.notificationUrgent ? 'white' : 'dark',
    },
    {
      key: 'dir',
      group: 'Association',
      label: 'Alumni Directory',
      icon: <FaUsers />,
      to: '/members',
    },
    {
      key: 'status',
      group: 'Association',
      label: 'Payment Ledger',
      icon: <FaCalendarCheck />,
      to: '/payment-status',
    },
  ];

  return (
    <PortalShell
      portalTitle="Jayeandra Member"
      portalSubtitle="Sri Jayeandra Saraswathy Vidyaalayaa"
      roleLabel={isAdmin ? 'ADMIN PREVIEW' : 'ALUMNI MEMBER'}
      isAdminShell={false}
      userName={userName}
      userMeta={userMeta}
      navItems={navItems}
      activeKey={activeKey}
      onSelectNav={handleSelectNav}
      onLogout={handleLogout}
      headerTitle={headerTitle}
      headerSubtitle={headerSubtitle}
      headerActions={headerActions}
    >
      {children}
    </PortalShell>
  );
}
