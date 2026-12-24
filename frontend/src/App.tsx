'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { BackgroundGradients } from './components/BackgroundGradients';
import { Navigation } from './components/Navigation';
import { TopAppBar } from './components/TopAppBar';
import { HomeDashboard } from './components/HomeDashboard';
import { SessionsManager } from './components/sessions/SessionsManager';
import { LoginPage } from './components/LoginPage';
import { AboutAppPage } from './components/AboutAppPage';
import { SemsLogo } from './components/SemsLogo';
import { StatusToast, ToastItem, ToastVariant } from './components/StatusToast';
import { FormBuilderPage } from './components/forms/FormBuilderPage';
import { PaymentReviewPage } from './components/reviews/PaymentReviewPage';
import { CertificatesPage } from './components/certificates/CertificatesPage';
import { UsersPage } from './components/users/UsersPage';
import { CategoriesTypesPage } from './components/lookups/CategoriesTypesPage';
import { ProfilePage } from './components/profile/ProfilePage';
import { AccessDeniedPage } from './components/AccessDeniedPage';
import { parseHash, isRouteProtected, getRequiredRoleForRoute } from './utils/router';
import { useTheme } from './context/ThemeContext';
import {
  Screen,
  UserRole,
  AuthUser,
  DashboardRole,
  NavTab,
  SessionItem,
  EventItem,
  RegistrantItem,
  CertificateItem,
  RegistrationFormConfig,
} from './types';
import { DEFAULT_REGISTRATION_FORM } from './data/mockForms';
import { getRoleDisplayName } from './utils/roleUtils';
import { DEMO_MODE } from './config';
import { eventService } from './services/eventService';
import { formService } from './services/formService';
import { apiFetch, eventsApi, registrationApi, clearStoredSession, getStoredAuthToken } from './lib/api';

const STORAGE_LOGIN_KEY = 'sems_is_logged_in';
const STORAGE_ACTIVE_SESSION_KEY = 'sems_active_session';
const STORAGE_ACTIVE_TAB_KEY = 'sems_active_tab';
const STORAGE_ACTIVE_SCREEN_KEY = 'sems_active_screen';

function normalizePath(target: string): string {
  const cleaned = target.replace(/^#/, '');
  if (!cleaned) return '/';
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export default function App() {
  const router = useRouter();
  const pathname = usePathname() || '/';

  // Hydrate client-only storage in useEffect to prevent Next.js SSR hydration mismatches
  const [hasHydrated, setHasHydrated] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [currentRole, setCurrentRole] = useState<DashboardRole>('guest');

  // Main screen routing (synchronized with Next.js App Router pathname)
  const [currentScreen, setCurrentScreen] = useState<Screen>('about');
  const [currentTab, setCurrentTab] = useState<NavTab>('home');
  const [targetSessionId, setTargetSessionId] = useState<string | null>(null);
  const [targetEventId, setTargetEventId] = useState<string | null>(null);
  const [targetCertificateId, setTargetCertificateId] = useState<string | null>(null);
  const [isVerifyMode, setIsVerifyMode] = useState<boolean>(false);
  const [isDesktopSidebarCollapsed, setIsDesktopSidebarCollapsed] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const [backendError, setBackendError] = useState<string | null>(null);

  // Global theme
  const { activeTheme, setTheme } = useTheme();

  // Authoritative Event hierarchy state: Event -> Multiple Sessions
  const [events, setEvents] = useState<EventItem[]>([]);

  useEffect(() => {
    try {
      const savedSession = sessionStorage.getItem(STORAGE_ACTIVE_SESSION_KEY);
      const isLoggedIn = sessionStorage.getItem(STORAGE_LOGIN_KEY) === 'true';
      if (isLoggedIn && savedSession) {
        const parsedUser: AuthUser = JSON.parse(savedSession);
        if (parsedUser && (parsedUser.email || parsedUser.primaryEmail)) {
          const validBackend = parsedUser.isBackendConnected && Boolean(getStoredAuthToken());
          if (validBackend || (DEMO_MODE && !parsedUser.isBackendConnected)) {
            setUser(parsedUser);
            setCurrentRole(validBackend ? ((parsedUser.role as DashboardRole) || 'guest') : 'guest');
          }
        }
      }
    } catch {
      // safe fallback
    }
    setEvents(eventService.getEvents());
    setFormConfig(formService.getActiveForm());
    setHasHydrated(true);
  }, []);

  // Live events from the backend. Re-runs on login/logout, when the tab regains focus, and every 60 s.
  useEffect(() => {
    let isMounted = true;
    const load = () =>
      eventService.refreshFromBackend().then((ok) => {
        if (!isMounted) return;
        if (ok) {
          setBackendError(null);
          setEvents(eventService.getEvents());
        } else {
          setBackendError('Unable to reach the server. Please check that the backend is running and try again.');
        }
      });
    load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', load);
    const timer = window.setInterval(load, 60000);
    return () => {
      isMounted = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', load);
      window.clearInterval(timer);
    };
  }, [user?.primaryEmail]);

  // Derived visible events & sessions respecting Event lifecycle states
  const visibleEvents = useMemo(() => {
    return eventService.getVisibleEvents(currentRole);
  }, [events, currentRole]);

  const sessions = useMemo(() => {
    return visibleEvents.flatMap((e) => e.sessions);
  }, [visibleEvents]);

  const [registrants, setRegistrants] = useState<RegistrantItem[]>([]);

  const [certificates, setCertificates] = useState<CertificateItem[]>([]);

  // Dynamic Registration Form Configuration configured by Head/Admin (Preserved across versions)
  const [formConfig, setFormConfig] = useState<RegistrationFormConfig>(DEFAULT_REGISTRATION_FORM);

  const reloadRegistrants = useCallback(async () => {
    if (!user?.isBackendConnected || !getStoredAuthToken()) {
      setRegistrants([]);
      return;
    }

    try {
      if (currentRole === 'admin' || currentRole === 'super_admin') {
        const all = await Promise.all(
          eventService
            .getEvents()
            .flatMap((event) => event.sessions || [])
            .map((session) => registrationApi.forSession(session.id))
        );
        setRegistrants(all.flat());
      } else {
        setRegistrants(await registrationApi.mine());
      }
    } catch (error: any) {
      setRegistrants([]);
      showNotification(error?.message || 'Failed to load registrations.');
    }
  }, [currentRole, sessions, user?.isBackendConnected]);

  useEffect(() => {
    reloadRegistrants();
    const onFocus = () => reloadRegistrants();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reloadRegistrants]);


  // Map navigation tabs to App Router paths
  const tabToHash = (tab: NavTab): string => {
    switch (tab) {
      case 'home':
        return '/home';
      case 'sessions':
        return '/sessions';
      case 'registrants':
      case 'reviews':
        return '/registrants';
      case 'form-builder':
        return '/form-builder';
      case 'certificates':
        return targetCertificateId ? `/certificates/${targetCertificateId}` : '/certificates';
      case 'categories':
        return '/categories';
      case 'users':
        return '/users';
      case 'profile':
        return '/profile';
      case 'about':
        return '/about';
      default:
        return '/home';
    }
  };

  const navigate = useCallback(
    (target: string) => {
      const nextPath = normalizePath(target);
      if (pathname !== nextPath) {
        router.push(nextPath);
      }
    },
    [pathname, router]
  );

  // Synchronize route state from Next.js App Router pathname
  useEffect(() => {
    if (!hasHydrated) return;
    const route = parseHash(pathname);
    const path = route.path;
    const isLoggedIn = Boolean(user?.isLoggedIn);

    // Root path '/'
    if (path === '/' || path === '') {
      if (isLoggedIn) {
        setCurrentScreen('dashboard');
        setCurrentTab('home');
        router.replace('/home');
      } else {
        // State 1: Not signed in, not exploring -> land directly on About page (never login)
        setCurrentScreen('about');
      }
      return;
    }

    // Check protection for logged-out users: save return destination and send to login
    if (isRouteProtected(path) && !isLoggedIn) {
      try {
        sessionStorage.setItem('sems_return_url', path);
      } catch {
        // Safe fallback
      }
      setCurrentScreen('login');
      if (path !== '/login') {
        router.replace('/login');
      }
      return;
    }

    // Public routes
    if (path === '/login') {
      if (isLoggedIn) {
        setCurrentScreen('dashboard');
        setCurrentTab('home');
        router.replace('/home');
      } else {
        setCurrentScreen('login');
      }
      return;
    }

    if (path === '/signup') {
      if (isLoggedIn) {
        setCurrentScreen('dashboard');
        setCurrentTab('home');
        router.replace('/home');
      } else {
        setCurrentScreen('signup');
      }
      return;
    }

    if (path === '/about' || path === '/landing') {
      if (isLoggedIn) {
        setCurrentScreen('dashboard');
        setCurrentTab('about');
      } else {
        setCurrentScreen('about');
      }
      return;
    }

    if (path === '/events' || path.startsWith('/events/')) {
      const eId = route.params.eventId || null;
      setTargetEventId(eId);
      setCurrentScreen('dashboard');
      setCurrentTab('sessions');
      return;
    }

    if (path === '/sessions' || path.startsWith('/sessions/')) {
      const sId = route.params.sessionId || null;
      setTargetSessionId(sId);
      setCurrentScreen('dashboard');
      setCurrentTab('sessions');
      return;
    }

    if (path.startsWith('/verify/')) {
      const certCode = route.params.certificateId || null;
      setTargetCertificateId(certCode);
      setIsVerifyMode(true);
      if (isLoggedIn) {
        setCurrentScreen('dashboard');
        setCurrentTab('certificates');
      } else {
        setCurrentScreen('verify');
      }
      return;
    }

    // Authenticated Dashboard Routes
    setCurrentScreen('dashboard');

    // Enforce role-based access for privileged routes
    const requiredRole = getRequiredRoleForRoute(path);
    if (requiredRole) {
      if (requiredRole === 'super_admin' && currentRole !== 'super_admin') {
        setCurrentTab('home');
        showNotification('Access Denied: Super Administrator privileges required.');
        router.replace('/home');
        return;
      }
      if (requiredRole === 'admin' && currentRole !== 'admin' && currentRole !== 'super_admin') {
        setCurrentTab('home');
        showNotification('Access Denied: Administrator privileges required.');
        router.replace('/home');
        return;
      }
    }

    if (path === '/home' || path === '/dashboard') {
      setCurrentTab('home');
      return;
    }

    if (path === '/certificates' || path.startsWith('/certificates/')) {
      const certId = route.params.certificateId || null;
      setTargetCertificateId(certId);
      setIsVerifyMode(false);
      setCurrentTab('certificates');
      return;
    }

    if (path === '/profile') {
      setCurrentTab('profile');
      return;
    }

    if (path === '/registrants') {
      setCurrentTab('registrants');
      return;
    }

    if (path === '/form-builder') {
      setCurrentTab('form-builder');
      return;
    }

    if (path === '/users') {
      setCurrentTab('users');
      return;
    }

    if (path === '/categories') {
      setCurrentTab('categories');
      return;
    }

    if (path === '/reviews') {
      setCurrentTab('registrants');
      router.replace('/registrants');
      return;
    }

    // Fallback
    setCurrentTab('home');
  }, [hasHydrated, pathname, user?.isLoggedIn, currentRole, router]);

  // Track active tab and screen in localStorage for refresh preservation
  useEffect(() => {
    try {
      if (user?.isLoggedIn) {
        localStorage.setItem(STORAGE_ACTIVE_TAB_KEY, currentTab);
        if (currentScreen !== 'login' && currentScreen !== 'signup') {
          localStorage.setItem(STORAGE_ACTIVE_SCREEN_KEY, currentScreen);
        }
      }
    } catch {
      // Safe fallback
    }
  }, [currentTab, currentScreen, user?.isLoggedIn]);

  const dismissNotification = useCallback((id: string) => {
    const timer = toastTimersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showNotification = useCallback(
    (msg: string, variant?: ToastVariant) => {
      const resolvedVariant: ToastVariant =
        variant ??
        (/\b(error|failed|fail|invalid|denied|unauthorized|cannot|could not|unable|expired|locked|required)\b/i.test(msg)
          ? 'error'
          : 'success');
      const durationMs = resolvedVariant === 'error' ? 6000 : 4000;
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

      setToasts((prev) => {
        const next = [...prev, { id, message: msg, variant: resolvedVariant }];
        if (next.length > 3) {
          const dropped = next.slice(0, next.length - 3);
          dropped.forEach((item) => {
            const oldTimer = toastTimersRef.current.get(item.id);
            if (oldTimer !== undefined) {
              window.clearTimeout(oldTimer);
              toastTimersRef.current.delete(item.id);
            }
          });
          return next.slice(-3);
        }
        return next;
      });

      const timer = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    []
  );

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const handleLoginSuccess = (
    authUser: {
      name: string;
      email: string;
      primaryEmail?: string;
      secondaryEmail?: string;
      role?: UserRole;
      isBackendConnected?: boolean;
    },
    isNewSignup?: boolean
  ) => {
    const effectiveEmail = authUser.primaryEmail || authUser.email;
    // Role comes strictly from GET /auth/me. Never infer or default roles client-side.
    const serverRole = authUser.role as DashboardRole | undefined;
    if (!serverRole) {
      showNotification('Authentication error: could not determine account role from server.');
      return;
    }
    const roleDisplayName = getRoleDisplayName(serverRole);
    const secondary = authUser.secondaryEmail || undefined;

    const sessionUser: AuthUser = {
      name: authUser.name,
      email: effectiveEmail,
      primaryEmail: effectiveEmail,
      secondaryEmail: secondary,
      role: serverRole,
      isLoggedIn: true,
      isBackendConnected: Boolean(authUser.isBackendConnected),
      authMode: 'remote',
    };

    setUser(sessionUser);
    setCurrentRole(serverRole);
    try {
      sessionStorage.setItem(STORAGE_LOGIN_KEY, 'true');
      sessionStorage.setItem(STORAGE_ACTIVE_SESSION_KEY, JSON.stringify(sessionUser));
      localStorage.setItem(STORAGE_ACTIVE_SCREEN_KEY, 'dashboard');
      localStorage.setItem(STORAGE_ACTIVE_TAB_KEY, 'home');
      sessionStorage.setItem('sems_user_email', effectiveEmail);
      sessionStorage.setItem('sems_auth_backend_connected', String(Boolean(authUser.isBackendConnected)));
      if (secondary) {
        sessionStorage.setItem('sems_user_secondary_email', secondary);
      } else {
        sessionStorage.removeItem('sems_user_secondary_email');
      }
      sessionStorage.setItem('sems_user_name', authUser.name);
    } catch {
      // Safe fallback
    }

    showNotification(
      isNewSignup
        ? `Account registered! Welcome, ${authUser.name}!`
        : `Signed in as ${authUser.name} (${roleDisplayName})`
    );

    // Return to preserved protected route if exists, otherwise /home
    let target = '/home';
    try {
      const returnUrl = sessionStorage.getItem('sems_return_url');
      if (returnUrl) {
        const normalized = normalizePath(returnUrl);
        if (normalized !== '/login' && normalized !== '/signup') {
          sessionStorage.removeItem('sems_return_url');
          target = normalized;
        }
      }
    } catch {
      // Safe fallback
    }
    navigate(target);
  };

  const handleUpdateUser = (updatedUser: AuthUser) => {
    setUser(updatedUser);
    try {
      sessionStorage.setItem(STORAGE_ACTIVE_SESSION_KEY, JSON.stringify(updatedUser));
      sessionStorage.setItem('sems_user_email', updatedUser.primaryEmail || updatedUser.email);
      if (updatedUser.secondaryEmail) {
        sessionStorage.setItem('sems_user_secondary_email', updatedUser.secondaryEmail);
      }
      sessionStorage.setItem('sems_user_name', updatedUser.name);
    } catch {
      // Safe fallback
    }
    showNotification('Profile & email credentials successfully saved.');
  };

  const handleLogout = () => {
    clearStoredSession();
    eventService.saveEvents([]);
    setEvents([]);
    setRegistrants([]);
    setCertificates([]);
    setUser(null);
    setCurrentRole('guest');
    try {
      localStorage.removeItem(STORAGE_ACTIVE_TAB_KEY);
      localStorage.removeItem(STORAGE_ACTIVE_SCREEN_KEY);
      sessionStorage.removeItem('sems_return_url');
    } catch {
      // Safe fallback
    }
    showNotification('Logged out successfully. Please sign in to continue.');
    navigate('#/login');
  };

  // Token expired or revoked: apiFetch fires this event after a 401 on a logged-in request.
  useEffect(() => {
    const onUnauthorized = () => {
      handleLogout();
      showNotification('Your session expired. Please sign in again.');
    };
    window.addEventListener('sems:unauthorized', onUnauthorized);
    return () => window.removeEventListener('sems:unauthorized', onUnauthorized);
  }, []);

  // Re-validate the saved backend session on startup: logs out deactivated users, refreshes the role.
  useEffect(() => {
    if (!user?.isBackendConnected) return;
    apiFetch('/auth/me')
      .then(async (res) => {
        if (!res.ok) return; // a 401 fires 'sems:unauthorized' inside apiFetch
        const me = await res.json();
        if (me?.role && me.role !== currentRole) setCurrentRole(me.role as DashboardRole);
      })
      .catch(() => {});
  }, [user?.primaryEmail]);

  const handleNavigateToSession = (sessionId: string) => {
    setTargetSessionId(sessionId);
    navigate(`#/sessions/${sessionId}`);
  };

  const handleOpenAuth = (mode: 'login' | 'signup' = 'login') => {
    try {
      if (pathname && pathname !== '/login' && pathname !== '/signup') {
        sessionStorage.setItem('sems_return_url', pathname);
      }
    } catch {
      // Safe fallback
    }
    navigate(mode === 'signup' ? '/signup' : '/login');
  };

  // Registered session IDs for the active user (dynamically matched to user's identity)
  const registeredSessionIds = useMemo(() => {
    if (!user) return [];
    const userPrimary = (user.primaryEmail || user.email || '').toLowerCase().trim();
    const userSecondary = (user.secondaryEmail || '').toLowerCase().trim();
    const userName = (user.name || '').toLowerCase().trim();
    const userRoll = (user.rollNumber || '').toLowerCase().trim();

    return registrants
      .filter((r) => {
        const regPrimary = (r.primaryEmail || r.email || '').toLowerCase().trim();
        const regSecondary = (r.secondaryEmail || '').toLowerCase().trim();
        const regName = (r.name || '').toLowerCase().trim();
        const regRoll = (r.rollNumber || '').toLowerCase().trim();

        const emailMatch =
          Boolean(userPrimary && (regPrimary === userPrimary || regSecondary === userPrimary)) ||
          Boolean(userSecondary && (regPrimary === userSecondary || regSecondary === userSecondary));
        const rollMatch = Boolean(userRoll && regRoll && regRoll === userRoll);
        const nameMatch = Boolean(userName && regName && regName === userName);

        return emailMatch || rollMatch || nameMatch;
      })
      .map((r) => r.sessionId);
  }, [registrants, user]);

  return (
    <div
      id="sems-application-root"
      className="relative min-h-[100dvh] w-full bg-[var(--bg-start)] text-white overflow-x-hidden font-inter selection:bg-[var(--primary-accent)] selection:text-white"
    >
      {/* Universal Background Gradients */}
      <BackgroundGradients />

      {/* Backend Unreachable Error Banner */}
      {backendError && (
        <div
          role="alert"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] max-w-xl w-[calc(100%-2rem)] px-4 py-2.5 rounded-xl bg-rose-950/95 border border-rose-500/50 text-rose-200 text-xs font-inter shadow-2xl flex items-center justify-between gap-3 backdrop-blur-md"
        >
          <span>{backendError}</span>
          <button
            type="button"
            onClick={() => setBackendError(null)}
            className="text-rose-300 hover:text-white font-semibold shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1. SCREEN: LOGIN & SIGNUP (Default First Page) */}
      {(currentScreen === 'login' || currentScreen === 'signup') && (
        <LoginPage
          initialMode={currentScreen === 'signup' ? 'signup' : 'signin'}
          onSuccessLogin={handleLoginSuccess}
          onNavigateToSignup={() => navigate('#/signup')}
          onNavigateToSessions={() => navigate('#/sessions')}
          onNavigateToAbout={() => navigate('#/about')}
          onForgotPassword={(email) =>
            showNotification(`Password reset link dispatched to ${email}`)
          }
        />
      )}

      {/* 2. SCREEN: STANDALONE SESSIONS (When user clicks "View Sessions") */}
      {currentScreen === 'sessions' && (
        <div className="relative min-h-[100dvh] w-full bg-[var(--bg-start)] text-white flex flex-col">
          <BackgroundGradients />
          {/* Standalone Top Bar with No Sidebar/Dashboard Clutter */}
          <header className="sticky top-0 z-30 w-full bg-[var(--bg-start)]/85 backdrop-blur-xl border-b border-white/[0.12] px-4 sm:px-8 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <SemsLogo />
              <span className="hidden sm:inline text-xs text-[var(--text-sec-80)] border-l border-white/20 pl-3">
                Campus Sessions Catalog
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate('#/about')}
                className="px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.16] text-xs font-inter text-white transition-all cursor-pointer"
              >
                About
              </button>
              <button
                type="button"
                onClick={() => handleOpenAuth('login')}
                className="px-4 py-1.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-xs font-inter font-medium text-white transition-all shadow cursor-pointer"
              >
                Sign In
              </button>
            </div>
          </header>

          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 relative z-10">
            <SessionsManager
              currentRole="guest"
              events={visibleEvents}
              sessions={sessions}
              formConfig={formConfig}
              registeredSessionIds={[]}
              registrants={registrants}
              onUpdateEvents={() => {}}
              onRegisterNewParticipant={(newReg) => {
                return reloadRegistrants().then(() =>
                  showNotification(`Registration saved for ${newReg.sessionTitle}`)
                );
              }}
              onReloadRegistrants={reloadRegistrants}
              onNavigateHome={() => navigate('#/login')}
              onNavigateToAuth={(mode) => handleOpenAuth(mode)}
              onNotify={showNotification}
              initialSelectedSessionId={targetSessionId}
              initialSelectedEventId={targetEventId}
              initialSubScreen={targetEventId ? 'event-detail' : undefined}
            />
          </main>
        </div>
      )}

      {/* 3. SCREEN: STANDALONE ABOUT (Landing page when not signed in) */}
      {(currentScreen === 'about' || currentScreen === 'landing') && (
        <div className="relative min-h-[100dvh] w-full bg-[var(--bg-start)] text-white">
          <BackgroundGradients />
          <div className="relative z-10">
            <AboutAppPage
              isLoggedIn={false}
              onNavigateToLogin={() => navigate('/login')}
              onNavigateToSignup={() => navigate('/signup')}
              onExploreAsGuest={() => navigate('/home')}
            />
          </div>
        </div>
      )}

      {/* 4. SCREEN: STANDALONE CERTIFICATE VERIFICATION (When opened via #/verify/:id without login) */}
      {currentScreen === 'verify' && (
        <div className="relative min-h-[100dvh] w-full bg-[var(--bg-start)] text-white flex flex-col">
          <BackgroundGradients />
          {/* Standalone Top Bar with No Sidebar/Dashboard Clutter */}
          <header className="sticky top-0 z-30 w-full bg-[var(--bg-start)]/85 backdrop-blur-xl border-b border-white/[0.12] px-4 sm:px-8 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <SemsLogo />
              <span className="hidden sm:inline text-xs text-[var(--text-sec-80)] border-l border-white/20 pl-3">
                Credential Verification Ledger
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => navigate('#/sessions')}
                className="px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.16] text-xs font-inter text-white transition-all cursor-pointer"
              >
                Browse Sessions
              </button>
              <button
                type="button"
                onClick={() => handleOpenAuth('login')}
                className="px-4 py-1.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-xs font-inter font-medium text-white transition-all shadow cursor-pointer"
              >
                Sign In
              </button>
            </div>
          </header>

          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 relative z-10">
            <CertificatesPage
              currentRole="guest"
              currentUser={null}
              certificates={certificates}
              registrants={registrants}
              targetCertificateId={targetCertificateId}
              isVerifyMode={true}
              onBack={() => navigate('#/sessions')}
              onNotify={showNotification}
            />
          </main>
        </div>
      )}

      {/* 5. SCREEN: AUTHENTICATED DASHBOARD (ONLY WHEN USER LOGS IN) */}
      {currentScreen === 'dashboard' && (
        <div className="min-h-screen flex flex-col w-full">
          {/* Persistent Navigation (Desktop Left Sidebar & Mobile Bottom Bar) */}
          <Navigation
            currentTab={currentTab}
            onSelectTab={(tab) => {
              if (tab === 'sessions') {
                setTargetSessionId(null);
              }
              navigate(tabToHash(tab));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            isDesktopSidebarCollapsed={isDesktopSidebarCollapsed}
            onToggleDesktopSidebar={() => setIsDesktopSidebarCollapsed((prev) => !prev)}
            currentRole={currentRole}
            isLoggedIn={Boolean(user?.isLoggedIn)}
            onOpenAuthModal={(mode) => handleOpenAuth(mode || 'login')}
            onLogout={handleLogout}
          />

          {/* Main Layout Area: Adaptively shifts right by sidebar width on desktop */}
          <div
            id="sems-layout-wrapper"
            className={`flex-1 flex flex-col min-w-0 w-full transition-all duration-300 ease-in-out ${
              isDesktopSidebarCollapsed ? 'lg:pl-[74px]' : 'lg:pl-[240px]'
            }`}
          >
            {/* Top App Bar with Notifications and Profile Shortcut */}
            <TopAppBar
              currentTab={currentTab}
              currentRole={currentRole}
              isDesktopSidebarCollapsed={isDesktopSidebarCollapsed}
              userName={
                user?.name ||
                (currentRole === 'guest'
                  ? 'Guest User'
                  : currentRole === 'student'
                  ? 'Jordan Lee'
                  : currentRole === 'super_admin'
                  ? 'Prof. Dean Taylor'
                  : 'Alex Morgan (President)')
              }
              userEmail={
                user?.primaryEmail ||
                user?.email ||
                (currentRole === 'student'
                  ? 'student@university.edu.pk'
                  : currentRole === 'super_admin'
                  ? 'dean.taylor@university.edu.pk'
                  : currentRole === 'admin'
                  ? 'admin@university.edu.pk'
                  : undefined)
              }
              isLoggedIn={user?.isLoggedIn ?? false}
              isBackendConnected={Boolean(user?.isBackendConnected)}
              onOpenProfile={() => navigate('#/profile')}
              onOpenAuth={() => handleOpenAuth('login')}
              onLogout={handleLogout}
              onNavigateTab={(tab) => navigate(tabToHash(tab))}
            />

            {/* Main Content Area */}
            <main
              id="sems-main-content"
              className="flex-1 w-full min-w-0 pb-24 lg:pb-12 px-3 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-6"
            >
              <div className="w-full max-w-[1800px] mx-auto min-w-0">
                <AnimatePresence mode="wait">
          {/* TAB 1: HOME DASHBOARD (Adapts for Guest vs Student vs Head/Admin) */}
          {currentTab === 'home' && (
            <motion.div
              key="tab-home"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <HomeDashboard
                currentRole={currentRole}
                events={visibleEvents}
                sessions={sessions}
                registrants={registrants}
                certificates={certificates}
                currentUserEmail={user?.primaryEmail || user?.email}
                currentUserName={user?.name}
                onNotify={showNotification}
                onNavigateToAuth={handleOpenAuth}
                onNavigateToSession={handleNavigateToSession}
                onNavigateToSessionsList={() => navigate('#/sessions')}
                onNavigateToEvents={() => navigate('#/sessions')}
                onNavigateToFormBuilder={() => navigate('#/form-builder')}
                onNavigateToRegistrants={() => navigate('#/registrants')}
                onNavigateToCertificates={() => navigate('#/certificates')}
                onNavigateToUsers={() => navigate('#/users')}
                onNavigateToCreateSession={() => {
                  navigate('#/sessions');
                }}
                onApproveEvent={async (evtId) => {
                  if (currentRole !== 'super_admin') {
                    showNotification('Unauthorized: Only Super Admin can approve events for publication.');
                    return;
                  }

                  try {
                    const res = await eventsApi.publishEvent(evtId);
                    await eventService.refreshFromBackend();
                    setEvents(eventService.getEvents());
                    showNotification(`Event "${res.title}" approved & published to campus!`);
                  } catch (error: any) {
                    const message = error?.message || 'Failed to publish event.';
                    showNotification(message);
                    throw error;
                  }
                }}
              />
            </motion.div>
          )}

          {/* TAB 2: SESSIONS MODULE */}
          {currentTab === 'sessions' && (
            <motion.div
              key="tab-sessions"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <SessionsManager
                currentRole={currentRole}
                events={visibleEvents}
                sessions={sessions}
                formConfig={formConfig}
                registeredSessionIds={registeredSessionIds}
                currentUserEmail={user?.primaryEmail || user?.email}
                currentUserName={user?.name}
                registrants={registrants}
                onUpdateEvents={(updated) => {
                  setEvents(updated);
                  showNotification('Event repository synchronized.');
                }}
                onRegisterNewParticipant={(newReg) => {
                  return reloadRegistrants().then(() =>
                    showNotification(`Registration saved for ${newReg.sessionTitle}`)
                  );
                }}
                onReloadRegistrants={reloadRegistrants}
                onNavigateHome={() => navigate('#/home')}
                onNavigateToAuth={handleOpenAuth}
                onNotify={showNotification}
                initialSelectedSessionId={targetSessionId}
                initialSelectedEventId={targetEventId}
                initialSubScreen={targetEventId ? 'event-detail' : undefined}
              />
            </motion.div>
          )}

          {/* TAB 3: DYNAMIC FORM BUILDER (Head/Admin Role - Protected from Student/Guest) */}
          {currentTab === 'form-builder' && (
            <motion.div
              key="tab-form-builder"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              {currentRole !== 'admin' && currentRole !== 'super_admin' ? (
                <AccessDeniedPage
                  currentRole={currentRole}
                  requiredRole="Administrator"
                  onNavigateHome={() => navigate('#/home')}
                  onNavigateSessions={() => navigate('#/sessions')}
                />
              ) : (
                <FormBuilderPage
                  currentRole={currentRole}
                  initialForm={formConfig}
                  onSaveForm={(newConfig: RegistrationFormConfig) => {
                    setFormConfig(newConfig);
                    showNotification(`Published form: "${newConfig.formName}" with ${newConfig.fields.length} fields.`);
                  }}
                  onBack={() => navigate('#/home')}
                  onNotify={showNotification}
                />
              )}
            </motion.div>
          )}

          {/* TAB 4: REGISTRANTS & PAYMENTS (Head/Admin Role or Student My Registrations) */}
          {currentTab === 'registrants' && (
            <motion.div
              key="tab-registrants"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <PaymentReviewPage
                currentRole={currentRole}
                registrants={registrants}
                currentUserEmail={user?.primaryEmail || user?.email}
                currentUserName={user?.name}
                onReloadRegistrants={reloadRegistrants}
                onBack={() => navigate('#/home')}
                onNotify={showNotification}
                onNavigateToSession={handleNavigateToSession}
              />
            </motion.div>
          )}

          {/* TAB: REVIEWS (Admin / Super Admin only route) */}
          {currentTab === 'reviews' && (
            <motion.div
              key="tab-reviews"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              {currentRole !== 'admin' && currentRole !== 'super_admin' ? (
                <AccessDeniedPage
                  currentRole={currentRole}
                  requiredRole="Administrator"
                  onNavigateHome={() => navigate('#/home')}
                  onNavigateSessions={() => navigate('#/sessions')}
                />
              ) : (
                <PaymentReviewPage
                  currentRole={currentRole}
                  registrants={registrants}
                  currentUserEmail={user?.primaryEmail || user?.email}
                  currentUserName={user?.name}
                  onReloadRegistrants={reloadRegistrants}
                  onBack={() => navigate('#/home')}
                  onNotify={showNotification}
                  onNavigateToSession={handleNavigateToSession}
                />
              )}
            </motion.div>
          )}

          {/* TAB 5: CERTIFICATES & VERIFICATION (All Roles, Monospace SEMS-XXXXXX) */}
          {currentTab === 'certificates' && (
            <motion.div
              key="tab-certificates"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <CertificatesPage
                currentRole={currentRole}
                currentUser={user}
                certificates={certificates}
                registrants={registrants}
                targetCertificateId={targetCertificateId}
                isVerifyMode={isVerifyMode}
                onIssueNewCertificates={(newCerts) => {
                  setCertificates((prev) => [...newCerts, ...prev]);
                  showNotification(`Issued ${newCerts.length} verified SEMS credentials.`);
                }}
                onUpdateCertificates={(updated) => setCertificates(updated)}
                onUpdateRegistrants={(updated) => setRegistrants(updated)}
                onBack={() => navigate('#/home')}
                onNotify={showNotification}
              />
            </motion.div>
          )}

          {/* TAB: MANAGE CATEGORIES & TYPES (Admin & Super Admin Only) */}
          {currentTab === 'categories' && (
            <motion.div
              key="tab-categories"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              {currentRole !== 'admin' && currentRole !== 'super_admin' ? (
                <AccessDeniedPage
                  requiredRole="Administrator"
                  currentRole={currentRole}
                  onNavigateHome={() => navigate('/home')}
                  onNavigateSessions={() => navigate('/sessions')}
                />
              ) : (
                <CategoriesTypesPage
                  onBack={() => navigate('/home')}
                  onNotify={showNotification}
                />
              )}
            </motion.div>
          )}

          {/* TAB 6: ABOUT PAGE (System & Society Information) */}
          {currentTab === 'about' && (
            <motion.div
              key="tab-about"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <AboutAppPage
                isLoggedIn={Boolean(user?.isLoggedIn)}
                onNavigateToLogin={() => handleOpenAuth('login')}
                onNavigateToSignup={() => handleOpenAuth('signup')}
                onExploreAsGuest={() => navigate('/home')}
                onGoToDashboard={() => navigate('/home')}
              />
            </motion.div>
          )}

          {/* TAB 7: PROFILE & APPEARANCE */}
          {currentTab === 'profile' && (
            <motion.div
              key="tab-profile"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              <ProfilePage
                currentRole={currentRole}
                user={user}
                activeTheme={activeTheme}
                onSelectTheme={(th) => setTheme(th)}
                onBack={() => navigate('#/home')}
                onOpenAuthModal={() => handleOpenAuth('login')}
                onUpdateUser={handleUpdateUser}
                onLogout={handleLogout}
                onNotify={showNotification}
              />
            </motion.div>
          )}

          {/* TAB 8: USERS & ROLES GOVERNANCE (Super Admin Only - Protected) */}
          {currentTab === 'users' && (
            <motion.div
              key="tab-users"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.15 }}
            >
              {currentRole !== 'super_admin' ? (
                <AccessDeniedPage
                  currentRole={currentRole}
                  requiredRole="Super Administrator"
                  onNavigateHome={() => navigate('#/home')}
                  onNavigateSessions={() => navigate('#/sessions')}
                />
              ) : (
                <UsersPage
                  currentRole={currentRole}
                  currentUserEmail={user?.primaryEmail || user?.email || 'dean.taylor@university.edu.pk'}
                  onNotify={showNotification}
                  onBack={() => navigate('#/home')}
                />
              )}
            </motion.div>
          )}
        </AnimatePresence>
              </div>
            </main>
          </div>
        </div>
      )}

      {/* Global Status Toasts */}
      <StatusToast toasts={toasts} onClose={dismissNotification} />
    </div>
  );
}
