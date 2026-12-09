import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import PortalShell from '../../components/PortalShell';
import {
  FaTachometerAlt, FaUsers, FaMoneyBillWave,
  FaReceipt, FaChartBar, FaGlobe, FaCog
} from 'react-icons/fa';

/**
 * Unified Admin Portal Shell with responsive sidebar navigation across all Admin pages.
 */
export default function AdminShell({
  activeKey,
  headerTitle,
  headerSubtitle,
  headerActions = null,
  children,
}) {
  const { currentUser, logout } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    navigate('/admin/login', { replace: true });
    try {
      await logout();
    } catch (err) {
      console.warn('Admin logout error:', err);
    }
  }

  const navItems = [
    { key: 'dashboard', label: 'Admin Dashboard', icon: <FaTachometerAlt />, to: '/admin/dashboard' },
    { key: 'members', label: 'Member Management', icon: <FaUsers />, to: '/admin/members' },
    { key: 'payments', label: 'Payment Management', icon: <FaMoneyBillWave />, to: '/admin/payments' },
    { key: 'transactions', label: 'Transaction History', icon: <FaReceipt />, to: '/admin/transactions' },
    { key: 'reports', label: 'Reports', icon: <FaChartBar />, to: '/admin/reports' },
    { key: 'website', label: 'Website Management', icon: <FaGlobe />, to: '/admin/website' },
    { key: 'settings', label: 'Settings', icon: <FaCog />, to: '/admin/settings' },
  ];

  return (
    <PortalShell
      portalTitle="Jayeandra Admin"
      portalSubtitle="Sri Jayeandra Saraswathy Vidyaalayaa"
      roleLabel="ADMINISTRATOR"
      isAdminShell={true}
      userName={currentUser?.displayName || 'Administrator'}
      userMeta={currentUser?.email || 'jayeandraassociation@gmail.com'}
      navItems={navItems}
      activeKey={activeKey}
      onLogout={handleLogout}
      headerTitle={headerTitle}
      headerSubtitle={headerSubtitle}
      headerActions={headerActions}
    >
      {children}
    </PortalShell>
  );
}
