//app/dashboard/drone-dashboard/src/App.js
/**
 * Copyright (c) 2025 Alireza Ghaderi
 * SPDX-License-Identifier: CC-BY-NC-SA-4.0
 *
 * This file is part of MAVSDK Drone Show
 * https://github.com/alireza787b/mavsdk_drone_show
 *
 * Licensed under Creative Commons Attribution-NonCommercial-ShareAlike 4.0
 * For commercial licensing, contact: p30planets@gmail.com
 */

import React, { useEffect, useState, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { FaBars, FaTimes } from 'react-icons/fa';

// Import theme system
import { ThemeProvider } from './contexts/ThemeContext';
import { CommandActivityProvider } from './contexts/CommandActivityContext';
import { MapProvider } from './contexts/MapContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';

// Import design tokens first
import './styles/DesignTokens.css';

import SidebarMenu from './components/SidebarMenu';
import RouteDocsShortcut from './components/RouteDocsShortcut';
import SyncWarningBanner from './components/SyncWarningBanner';
import ErrorBoundary from './components/ErrorBoundary';
import useGcsRuntimeStatus from './hooks/useGcsRuntimeStatus';
import LiveFeedTab from './components/LiveFeedTab';
import { DefectMap } from './components/DefectMap';
import { CompareWidget } from './components/CompareWidget';
import { InspectorChat } from './components/InspectorChat';

// External styles and toast
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import 'leaflet/dist/leaflet.css';
import './App.css';

const LoginPage = lazy(() => import('./pages/LoginPage'));

/**
 * Main Application Component
 * Clean routing with Mapbox-based trajectory planning
 * Now includes unified design system with dynamic sidebar
 */
const MOBILE_BREAKPOINT = 960;

const getIsMobileViewport = () => {
  if (typeof window === 'undefined') {
    return false;
  }
  return window.innerWidth <= MOBILE_BREAKPOINT;
};

const AppLoadingFallback = () => (
  <div className="page-loading" role="status" aria-live="polite" aria-label="Loading mission dashboard">
    <div className="page-loading__card">
      <div className="page-loading__radar" aria-hidden="true">
        <span className="page-loading__sweep" />
        <span className="page-loading__node page-loading__node--one" />
        <span className="page-loading__node page-loading__node--two" />
        <span className="page-loading__node page-loading__node--three" />
      </div>
      <div className="page-loading__copy">
        <strong>Loading mission dashboard</strong>
        <span>Preparing fleet view</span>
      </div>
      <div className="page-loading__dots" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </div>
  </div>
);

const AuthLoadingFallback = () => (
  <div className="page-loading" role="status" aria-live="polite" aria-label="Checking dashboard access">
    <div className="page-loading__card">
      <div className="page-loading__radar" aria-hidden="true">
        <span className="page-loading__sweep" />
        <span className="page-loading__node page-loading__node--one" />
        <span className="page-loading__node page-loading__node--two" />
      </div>
      <div className="page-loading__copy">
        <strong>Checking dashboard access</strong>
        <span>Preparing secure session</span>
      </div>
    </div>
  </div>
);

const AuthGate = ({ children }) => {
  const auth = useAuth();

  if (auth.loading && !auth.status?.dashboard_auth_enabled) {
    return <AuthLoadingFallback />;
  }

  if (auth.dashboardAuthEnabled && !auth.authenticated) {
    return (
      <Suspense fallback={<AuthLoadingFallback />}>
        <LoginPage />
      </Suspense>
    );
  }

  return children;
};

const AppShell = () => {
  const [selectedDrone, setSelectedDrone] = useState(null);
  const [isMobile, setIsMobile] = useState(getIsMobileViewport);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(getIsMobileViewport);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const runtimeStatus = useGcsRuntimeStatus();
  const auth = useAuth();
  void selectedDrone;
  void setSelectedDrone;

  useEffect(() => {
    const handleResize = () => {
      const mobileViewport = getIsMobileViewport();
      setIsMobile(mobileViewport);
      if (!mobileViewport) {
        setMobileSidebarOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleSidebarToggle = (nextState) => {
    if (isMobile) {
      setMobileSidebarOpen(Boolean(nextState));
      return;
    }

    setDesktopSidebarCollapsed(Boolean(nextState));
  };

  const handleSidebarNavigate = () => {
    if (isMobile) {
      setMobileSidebarOpen(false);
    }
  };

  const sidebarCollapsed = isMobile ? false : desktopSidebarCollapsed;
  const contentClassName = `content ${
    isMobile
      ? 'content-mobile'
      : sidebarCollapsed
        ? 'sidebar-collapsed'
        : 'sidebar-expanded'
  }`;

  return (
    <Router
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
              <div className={`app-container ${isMobile ? 'app-mobile' : 'app-desktop'} bg-surface text-text`}>
                {isMobile && (
                  <>
                    <div className={`mobile-shell-controls ${mobileSidebarOpen ? 'is-open' : ''}`}>
                      <button
                        className={`mobile-sidebar-toggle ${mobileSidebarOpen ? 'is-open' : ''}`}
                        onClick={() => setMobileSidebarOpen((current) => !current)}
                        aria-label={mobileSidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
                      >
                        {mobileSidebarOpen ? <FaTimes /> : <FaBars />}
                      </button>
                    </div>
                    {mobileSidebarOpen && (
                      <button
                        className="sidebar-backdrop"
                        type="button"
                        aria-label="Close navigation overlay"
                        onClick={() => setMobileSidebarOpen(false)}
                      />
                    )}
                  </>
                )}
                <SidebarMenu
                  collapsed={sidebarCollapsed}
                  mobile={isMobile}
                  mobileOpen={mobileSidebarOpen}
                  onNavigate={handleSidebarNavigate}
                  onToggle={handleSidebarToggle}
                  runtimeStatus={runtimeStatus}
                  authStatus={auth.status}
                  currentUser={auth.user}
                  onLogout={auth.logout}
                  onChangePassword={auth.changePassword}
                />
                <div className={`${contentClassName} bg-surface text-text`}>
                  <RouteDocsShortcut />
                  <SyncWarningBanner />
                  <Suspense fallback={<AppLoadingFallback />}>
                    <Routes>
                      <Route path="/live" element={<LiveFeedTab />} />
                      <Route path="/map" element={<DefectMap />} />
                      <Route path="/compare" element={<CompareWidget />} />
                      <Route path="/chat" element={<InspectorChat />} />
                      <Route path="/" element={<Navigate to="/live" replace />} />
                    </Routes>
                  </Suspense>
                </div>
              </div>
              <ToastContainer
                position="top-right"
                autoClose={5000}
                hideProgressBar={false}
                newestOnTop={false}
                closeOnClick
                limit={3}
                rtl={false}
                pauseOnFocusLoss
                draggable
                pauseOnHover
                // Enhanced styling to match design system
                className="toast-container"
                toastClassName="toast-item"
                bodyClassName="toast-body"
                progressClassName="toast-progress"
              />
    </Router>
  );
};

const App = () => (
  <ThemeProvider>
    <ErrorBoundary>
      <CommandActivityProvider>
        <MapProvider>
          <AuthProvider>
            <AuthGate>
              <AppShell />
            </AuthGate>
          </AuthProvider>
        </MapProvider>
      </CommandActivityProvider>
    </ErrorBoundary>
  </ThemeProvider>
);

export default App;
