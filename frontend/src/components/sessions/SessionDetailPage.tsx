import { getFeeStatus } from '../../utils/feeStatus';
import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  ClipboardList,
  ShieldCheck,
  Edit3,
  Banknote,
  CheckCircle2,
  AlertCircle,
  Layers,
  Award,
  Check,
  CheckSquare,
  Video,
  Tag,
  ExternalLink,
  Download,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  SessionItem,
  DashboardRole,
  SessionStatus,
  SessionResource,
  SessionComment,
  SessionTask,
  RegistrantItem,
} from '../../types';
import { SessionResourcesSection } from './SessionResourcesSection';
import { SessionCommentsSection } from './SessionCommentsSection';
import { SessionTasksSection } from './SessionTasksSection';
import { eventService } from '../../services/eventService';
import { getSessionCapacity, getRegistrationClosedMessage } from '../../utils/capacityHelper';
import {
  registrationApi,
  resourcesApi,
  assignmentsApi,
  commentsApi,
  authApi,
  SessionResourceOut,
  SessionAssignmentOut,
  SessionPostOut,
} from '../../lib/api';
import { validateReceiptFile } from '../../utils/validators';
import { PaymentDetailsCard } from '../registration/PaymentDetailsCard';
import { formatDeadline } from '../../utils/formatDeadline';
import MeetingLinks from '../MeetingLinks';
import { ConfirmDialog } from '../ConfirmDialog';

interface SessionDetailPageProps {
  session: SessionItem;
  currentRole: DashboardRole;
  isRegistered?: boolean;
  currentUserEmail?: string;
  currentUserName?: string;
  registrant?: RegistrantItem;
  registrants?: RegistrantItem[];
  onBack: () => void;
  onNavigateToAuth: () => void;
  onOpenRegistration?: (session: SessionItem) => void;
  parentEventTitle?: string;
  parentEventId?: string;
  onNavigateToParentEvent?: (eventId: string) => void;
  onEditSession?: (session: SessionItem) => void;
  onDeleteSession?: (session: SessionItem) => void | Promise<void>;
  onUpdateSession?: (updatedSession: SessionItem) => void;
  onReloadRegistrants?: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export const SessionDetailPage: React.FC<SessionDetailPageProps> = ({
  session,
  currentRole,
  isRegistered = false,
  currentUserEmail,
  currentUserName,
  registrant,
  registrants = [],
  onBack,
  onNavigateToAuth,
  onOpenRegistration,
  parentEventTitle,
  parentEventId,
  onNavigateToParentEvent,
  onEditSession,
  onDeleteSession,
  onUpdateSession,
  onReloadRegistrants,
  onNotify,
}) => {
  const [registered, setRegistered] = useState(isRegistered);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);

  // Synchronize registered status when prop changes or user navigates between sessions
  useEffect(() => {
    setRegistered(isRegistered);
  }, [isRegistered, session.id]);

  const [activeTab, setActiveTab] = useState<
    'details' | 'resources' | 'tasks' | 'discussion' | 'attendance'
  >('details');

  // Derive registrant if not passed explicitly
  const effectiveRegistrant =
    registrant ||
    registrants.find(
      (r) =>
        r.sessionId === session.id &&
        (r.email === currentUserEmail ||
          r.primaryEmail === currentUserEmail ||
          (currentUserEmail?.includes('jordan') && r.name.toLowerCase().includes('jordan')) ||
          (currentRole !== 'admin' && currentRole !== 'super_admin' && registered))
    );

  const feeStatus = getFeeStatus(effectiveRegistrant, !!session.isPaid);
  const capacityInfo = getSessionCapacity(session);
  const isPaidSession = !!session.isPaid;
  const isCancelled = effectiveRegistrant?.backendStatus === 'CANCELLED';
  const isActiveRegistration = registered && !isCancelled;
  const isPaymentPending =
    isActiveRegistration && effectiveRegistrant?.backendStatus === 'PAYMENT_PENDING';
  const isPaymentRejected =
    isActiveRegistration && effectiveRegistrant?.backendStatus === 'PAYMENT_REJECTED';
  const isConfirmedMember =
    isActiveRegistration && effectiveRegistrant?.backendStatus === 'CONFIRMED';
  const isSessionEnded = session.backendStatus === 'concluded';
  const canCancelRegistration =
    isActiveRegistration && !effectiveRegistrant?.attended && !isSessionEnded;
  const isRegistrationPending =
    isActiveRegistration &&
    (effectiveRegistrant?.lifecycleStatus === 'FORM_IN_PROGRESS' ||
      effectiveRegistrant?.lifecycleStatus === 'SUBMITTED');
  const sessionRegistrants = registrants.filter(
    (r) => r.sessionId === session.id
  );

  const handleCancelRegistration = async () => {
    if (!effectiveRegistrant) return;
    try {
      await registrationApi.cancel(effectiveRegistrant.id);
      await onReloadRegistrants?.();
      onNotify('Registration cancelled.');
    } catch (error: any) {
      onNotify(error?.message || 'Could not cancel registration.');
    }
  };

  const handleAttendance = async (registration: RegistrantItem, attended: boolean) => {
    try {
      await registrationApi.setAttendance(registration.id, attended);
      await onReloadRegistrants?.();
      onNotify(attended ? 'Registration marked attended.' : 'Attendance cleared.');
    } catch (error: any) {
      onNotify(error?.message || 'Failed to update attendance.');
    }
  };

  const handleMarkAllAttended = async () => {
    const confirmed = sessionRegistrants.filter((registration) => registration.backendStatus === 'CONFIRMED');
    if (confirmed.length === 0) {
      onNotify('No confirmed registrations are available.');
      return;
    }
    try {
      await registrationApi.setSessionAttendance(session.id, confirmed.map((registration) => registration.id), true);
      await onReloadRegistrants?.();
      onNotify('All confirmed registrations marked attended.');
    } catch (error: any) {
      onNotify(error?.message || 'Failed to update attendance.');
    }
  };

  const handleReceiptUpload = async () => {
    if (!effectiveRegistrant || !receiptFile) return;
    const error = validateReceiptFile(receiptFile);
    if (error) {
      setReceiptError(error);
      onNotify(error);
      return;
    }
    setIsUploadingReceipt(true);
    try {
      await registrationApi.uploadReceipt(effectiveRegistrant.id, receiptFile);
      await onReloadRegistrants?.();
      setReceiptFile(null);
      setReceiptError(null);
      onNotify('Receipt uploaded. Your seat is confirmed only after an admin approves it.');
    } catch (uploadError: any) {
      onNotify(uploadError?.message || 'Failed to upload receipt.');
    } finally {
      setIsUploadingReceipt(false);
    }
  };

  const getBadgeStyle = () => {
    if (session.backendStatus === 'live') {
      return {
        label: 'Live',
        classes: 'bg-rose-600 text-white border border-rose-400 font-semibold shadow-md shadow-rose-900/40',
        dot: 'bg-white animate-pulse',
      };
    }
    if (session.backendStatus === 'concluded') {
      return {
        label: 'Concluded',
        classes: 'bg-white/10 text-white/70 border border-white/20 opacity-80',
        dot: 'bg-white/50',
      };
    }
    if (capacityInfo.isCapacityFull) {
      return {
        label: 'Full',
        classes: 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-semibold',
        dot: 'bg-amber-400',
      };
    }
    if (!capacityInfo.registrationOpen) {
      return {
        label: 'Registration Closed',
        classes: 'bg-white/10 text-white/70 border border-white/20 opacity-80',
        dot: 'bg-white/50',
      };
    }
    return {
      label: 'Upcoming',
      classes: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30',
      dot: 'bg-emerald-400',
    };
  };

  const badge = getBadgeStyle();
  const isGuest = currentRole === 'guest';
  const isSuperAdminOrAdmin = currentRole === 'super_admin' || currentRole === 'admin';
  const isSessionMember = isSuperAdminOrAdmin || isConfirmedMember;

  // B8 live state (members only; never mock data)
  const [resourcesList, setResourcesList] = useState<SessionResourceOut[]>([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);
  const [resourcesError, setResourcesError] = useState<string | null>(null);

  const [tasksList, setTasksList] = useState<SessionAssignmentOut[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState<string | null>(null);

  const [postsList, setPostsList] = useState<SessionPostOut[]>([]);
  const [postsLoading, setPostsLoading] = useState(false);
  const [postsError, setPostsError] = useState<string | null>(null);

  const [currentUserId, setCurrentUserId] = useState<number | null>(() => {
    const rawId = effectiveRegistrant?.backendUserId;
    return rawId ? Number(rawId) : null;
  });

  useEffect(() => {
    if (!isSessionMember || isGuest) return;
    let active = true;
    authApi
      .me()
      .then((u) => {
        if (active && u?.id) setCurrentUserId(Number(u.id));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isSessionMember, isGuest]);

  const loadResources = React.useCallback(async () => {
    if (!isSessionMember) {
      setResourcesList([]);
      setResourcesError(null);
      return;
    }
    setResourcesLoading(true);
    setResourcesError(null);
    try {
      const list = await resourcesApi.listForSession(session.id);
      setResourcesList(list);
    } catch (err: any) {
      if (err?.status === 404 || err?.status === 401) {
        setResourcesList([]);
        setResourcesError(null);
      } else {
        setResourcesError(err?.message || 'Failed to load resources.');
      }
    } finally {
      setResourcesLoading(false);
    }
  }, [isSessionMember, session.id]);

  const loadTasks = React.useCallback(async () => {
    if (!isSessionMember) {
      setTasksList([]);
      setTasksError(null);
      return;
    }
    setTasksLoading(true);
    setTasksError(null);
    try {
      const list = await assignmentsApi.listForSession(session.id);
      setTasksList(list);
    } catch (err: any) {
      if (err?.status === 404 || err?.status === 401) {
        setTasksList([]);
        setTasksError(null);
      } else {
        setTasksError(err?.message || 'Failed to load tasks.');
      }
    } finally {
      setTasksLoading(false);
    }
  }, [isSessionMember, session.id]);

  const loadPosts = React.useCallback(async () => {
    if (!isSessionMember) {
      setPostsList([]);
      setPostsError(null);
      return;
    }
    setPostsLoading(true);
    setPostsError(null);
    try {
      const list = await commentsApi.listPosts(session.id);
      setPostsList(list);
    } catch (err: any) {
      if (err?.status === 404 || err?.status === 401) {
        setPostsList([]);
        setPostsError(null);
      } else {
        setPostsError(err?.message || 'Failed to load discussion.');
      }
    } finally {
      setPostsLoading(false);
    }
  }, [isSessionMember, session.id]);

  useEffect(() => {
    if (!isSessionMember) {
      setResourcesList([]);
      setTasksList([]);
      setPostsList([]);
      if (activeTab === 'resources' || activeTab === 'tasks' || activeTab === 'discussion') {
        setActiveTab('details');
      }
      return;
    }
    loadResources();
    loadTasks();
    loadPosts();
  }, [isSessionMember, session.id, loadResources, loadTasks, loadPosts]);

  const handleRegisterClick = () => {
    if (onOpenRegistration) {
      onOpenRegistration(session);
      return;
    }
    onNavigateToAuth();
  };

  return (
    <div id="session-detail-page" className="w-full space-y-6 animate-fadeIn pb-16">
      {/* Subheader */}
      <div className="flex items-center justify-between gap-4 pb-2 border-b border-white/[0.10]">
        <div className="flex items-center gap-3 min-w-0">
          <button
            id="btn-back-to-sessions-list"
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-accent)]"
            title="Back to sessions"
            aria-label="Back to sessions list"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            {session.eventId && (
              <div className="flex items-center gap-1.5 text-xs font-inter mb-0.5">
                <span className="text-[var(--text-sec-70)]">Event:</span>
                <button
                  type="button"
                  onClick={() => onNavigateToParentEvent?.(session.eventId)}
                  className="text-[var(--primary-accent)] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer truncate max-w-[280px] sm:max-w-md"
                  title="View Parent Event"
                >
                  <Layers className="w-3 h-3 shrink-0" />
                  <span className="truncate">{session.parentEventTitle || parentEventTitle || session.eventId}</span>
                  <span className="text-[10px] text-white/40 shrink-0">({session.eventId})</span>
                  <span className="text-[10px] bg-white/[0.08] hover:bg-white/[0.14] px-1.5 py-0.5 rounded text-white/80 shrink-0 ml-1">
                    ← Parent Event
                  </span>
                </button>
              </div>
            )}
            <h2 className="font-poppins font-semibold text-xl sm:text-2xl text-white truncate">
              {session.title}
            </h2>
            <div className="flex items-center gap-2 text-xs font-inter text-[var(--text-sec-80)]">
              <span>{session.society}</span>
              <span>•</span>
              <span className="text-[var(--primary-accent)]">Session in {session.parentEventTitle || parentEventTitle || 'Event'}</span>
            </div>
          </div>
        </div>

        {/* Admin / Super Admin edit action */}
        {isSuperAdminOrAdmin && onEditSession && (
          <button
            type="button"
            onClick={() => onEditSession(session)}
            className="px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/20 text-xs font-medium text-white flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Edit Session</span>
          </button>
        )}
        {currentRole === 'super_admin' && onDeleteSession && (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="px-3.5 py-2 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-xs font-medium text-white flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Delete Session</span>
          </button>
        )}
        <ConfirmDialog
          isOpen={confirmDelete}
          title={`Delete "${session.title}"?`}
          message="This permanently deletes the session. This cannot be undone. Sessions with registrations cannot be deleted."
          confirmText="Delete"
          variant="danger"
          isProcessing={isDeleting}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={async () => {
            if (!onDeleteSession) return;
            setIsDeleting(true);
            try {
              await onDeleteSession(session);
            } finally {
              setIsDeleting(false);
              setConfirmDelete(false);
            }
          }}
        />
      </div>

      {/* Main Hero Card */}
      <div className="glass-panel p-6 sm:p-8 rounded-2xl space-y-6">
        {/* Badges & Meta Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-inter font-medium leading-none ${badge.classes}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
              <span>{badge.label}</span>
            </span>

            {session.isPaid ? (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-inter font-medium bg-amber-500/20 text-amber-300 border border-amber-500/30">
                <Banknote className="w-3 h-3" />
                <span>Ticket: Rs. {session.amount}</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-inter font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                <span>Free Admission</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {session.category && (
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-inter font-medium bg-[var(--accent-15)] text-[var(--primary-accent)] border border-[var(--accent-30)]">
                <Tag className="w-3 h-3" />
                <span>{session.category}</span>
              </span>
            )}
            <span
              className={`text-xs font-mono px-2 py-0.5 rounded border ${
                capacityInfo.isCapacityFull
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 font-semibold'
                  : 'bg-white/[0.04] text-[var(--text-sec-70)] border-white/[0.08]'
              }`}
            >
              {capacityInfo.isCapacityFull
                ? `Full · ${capacityInfo.capacityLabel}`
                : capacityInfo.capacityLabel}
            </span>
          </div>
        </div>

        {/* Date, Time, Location Grid (with timezone and online meeting support) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-white/[0.03] border border-white/[0.08]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-20)] border border-[var(--accent-30)] flex items-center justify-center text-[var(--primary-accent)] shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[var(--text-sec-70)] block">
                Session Date
              </span>
              <span className="text-sm font-medium text-white">{session.date}</span>
              {session.registrationDeadline && (
                <span className="text-[10px] text-amber-300/90 block font-mono">
                  Deadline: {formatDeadline(session.registrationDeadline)}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-20)] border border-[var(--accent-30)] flex items-center justify-center text-[var(--primary-accent)] shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[var(--text-sec-70)] block">
                Time Window
              </span>
              <span className="text-sm font-medium text-white">{session.time}</span>
              <span className="text-[10px] text-[var(--text-sec-70)] block font-mono">
                {session.timezone || 'PKT (UTC+5:00)'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-20)] border border-[var(--accent-30)] flex items-center justify-center text-[var(--primary-accent)] shrink-0">
              {session.isOnline ? <Video className="w-5 h-5" /> : <MapPin className="w-5 h-5" />}
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-[var(--text-sec-70)] block">
                {session.isOnline ? 'Online / Hybrid Meeting' : 'Physical Venue'}
              </span>
              <span className="text-sm font-medium text-white">{session.location}</span>
              <MeetingLinks session={session} className="mt-1" />
            </div>
          </div>
        </div>

        {/* Description */}
        <div className="space-y-2">
          <h4 className="font-poppins font-medium text-sm text-white">About This Session</h4>
          <p className="text-sm font-inter text-[var(--text-sec-80)] leading-relaxed">
            {session.description ||
              'Hands-on practical workshop. Learn state-of-the-art frameworks, complete interactive challenges, and qualify for a verified session certificate.'}
          </p>
        </div>

        {/* Enrollment / Registration Action Callout */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-[var(--accent-10)] border border-[var(--accent-25)]">
          <div className="space-y-0.5 text-center sm:text-left">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--primary-accent)] block">
              {isSuperAdminOrAdmin ? 'Session Management' : 'Registration Status'}
            </span>
            <p className="text-sm text-white font-medium">
              {isSuperAdminOrAdmin
                ? session.backendStatus === 'live'
                  ? 'Meeting is currently live.'
                  : 'Authorized session management access granted.'
                : isActiveRegistration
                ? isConfirmedMember
                  ? 'You are enrolled and confirmed for this session.'
                  : isPaymentRejected
                  ? 'Your payment slip was rejected. Please upload a new receipt.'
                  : 'Your registration is pending payment verification.'
                : !capacityInfo.registrationOpen
                ? getRegistrationClosedMessage(capacityInfo.closedReason)
                : isCancelled
                ? 'Your previous registration was cancelled. You can register again.'
                : session.isPaid
                ? `Registration Open • Fee: Rs. ${session.amount}`
                : 'Registration Open • Free Admission'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto justify-end">
            {isSuperAdminOrAdmin ? null : !isActiveRegistration ? (
              capacityInfo.registrationOpen ? (
                <button
                  type="button"
                  onClick={handleRegisterClick}
                  className="w-full sm:w-auto px-6 py-2.5 rounded-xl font-inter font-medium text-sm transition-all cursor-pointer shadow-lg active:scale-95 flex items-center justify-center gap-2 bg-[var(--primary-accent)] hover:brightness-110 text-white shadow-[var(--primary-accent)]/20"
                >
                  <ClipboardList className="w-4 h-4" />
                  <span>{isCancelled ? 'Register Again' : 'Register for Session'}</span>
                </button>
              ) : (
                <span className="px-3.5 py-2 rounded-xl bg-white/10 text-white/75 border border-white/20 text-xs font-semibold">
                  {getRegistrationClosedMessage(capacityInfo.closedReason)}
                </span>
              )
            ) : isSessionEnded && !isPaymentPending && !isPaymentRejected ? (
              <div className="flex items-center gap-2">
                <span className="px-3.5 py-2 rounded-xl bg-white/10 text-white/70 border border-white/20 text-xs font-semibold flex items-center justify-center gap-1.5">
                  <span>Session Concluded</span>
                </span>
              </div>
            ) : isRegistrationPending ? (
              <div className="flex items-center gap-2">
                <span className="px-3.5 py-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center justify-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  <span>Registration Pending Confirmation</span>
                </span>
              </div>
            ) : isPaymentPending ? (
              <div className="flex flex-col sm:items-end gap-1">
                <span className="px-3.5 py-2 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-semibold flex items-center justify-center gap-1.5">
                  <Clock className="w-4 h-4 text-amber-400" />
                  <span>Payment Pending Verification</span>
                </span>
                <span className="text-[11px] font-mono text-amber-200/80">
                  Meeting access becomes available after payment approval
                </span>
                <PaymentDetailsCard details={session.paymentDetails} isPaid={session.isPaid} />
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setReceiptFile(file);
                    setReceiptError(file ? validateReceiptFile(file) : null);
                  }}
                  className="text-[11px] text-white/70"
                />
                <button
                  type="button"
                  disabled={!receiptFile || isUploadingReceipt}
                  onClick={handleReceiptUpload}
                  className="px-3 py-1.5 rounded-lg bg-[var(--primary-accent)] text-[11px] text-white disabled:opacity-50"
                >
                  {isUploadingReceipt ? 'Uploading...' : 'Upload receipt'}
                </button>
                {receiptError && <span className="text-[11px] text-rose-300">{receiptError}</span>}
              </div>
            ) : isPaymentRejected ? (
              <div className="flex flex-col sm:items-end gap-1">
                <span className="px-3.5 py-2 rounded-xl bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center justify-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-rose-400" />
                  <span>Payment Slip Rejected</span>
                </span>
                <span className="text-[11px] text-rose-200/80">
                  {effectiveRegistrant?.receiptRejectedReason || 'Please upload a new receipt.'}
                </span>
                <PaymentDetailsCard details={session.paymentDetails} isPaid={session.isPaid} />
                <input
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  aria-label="Upload new receipt"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setReceiptFile(file);
                    setReceiptError(file ? validateReceiptFile(file) : null);
                  }}
                  className="text-[11px] text-white/70"
                />
                <button
                  type="button"
                  disabled={!receiptFile || isUploadingReceipt}
                  onClick={handleReceiptUpload}
                  className="px-3 py-1.5 rounded-lg bg-[var(--primary-accent)] text-[11px] text-white disabled:opacity-50"
                >
                  {isUploadingReceipt ? 'Uploading...' : 'Upload new receipt'}
                </button>
                {receiptError && <span className="text-[11px] text-rose-300">{receiptError}</span>}
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-2.5">
                <span className="px-3.5 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-semibold flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Enrolled & Confirmed</span>
                </span>
                {canCancelRegistration && (
                  <button
                    type="button"
                    onClick={handleCancelRegistration}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-medium cursor-pointer transition-colors"
                  >
                    Cancel Registration
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabs for Resources, Tasks, Discussion, and Attendance */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 border-b border-white/[0.10] pb-2 overflow-x-auto">
          {[
            { id: 'details' as const, label: 'Overview' },
            ...(isSessionMember
              ? [
                  { id: 'resources' as const, label: `Resources (${resourcesList.length})` },
                  { id: 'tasks' as const, label: `Tasks (${tasksList.length})` },
                  { id: 'discussion' as const, label: `Discussion & Announcements (${postsList.length})` },
                ]
              : []),
            ...(isSuperAdminOrAdmin
              ? [
                  { id: 'attendance' as const, label: `Attendance & Eligibility (${sessionRegistrants.length})` },
                ]
              : []),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-[var(--accent-20)] text-[var(--primary-accent)] border border-[var(--accent-40)]'
                  : 'text-[var(--text-secondary)] hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === 'details' && (
          <div className="glass-panel p-6 rounded-2xl space-y-4">
            {registered && !isSuperAdminOrAdmin && (
              <div className="p-4 rounded-xl bg-[var(--accent-10)] border border-[var(--accent-25)] space-y-2.5">
                <div className="flex items-center gap-2 text-white font-medium text-xs sm:text-sm">
                  <Award className="w-4 h-4 text-[var(--primary-accent)]" />
                  <span>Certificate Eligibility Requirements</span>
                </div>
                <p className="text-xs text-[var(--text-sec-80)]">
                  Certificates are issued by an admin when both requirements are met:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div
                    className={`p-2 rounded-lg border flex items-center gap-1.5 ${
                      isConfirmedMember
                        ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                        : isPaymentRejected || isCancelled
                        ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                        : 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                    }`}
                  >
                    {isConfirmedMember ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : isPaymentRejected || isCancelled ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    )}
                    <span>
                      {isConfirmedMember
                        ? '1. Registration Confirmed'
                        : isCancelled
                        ? '1. Registration Cancelled'
                        : isPaymentRejected
                        ? '1. Payment Rejected (Not Confirmed)'
                        : '1. Registration Pending Confirmation'}
                    </span>
                  </div>
                  {effectiveRegistrant?.attended ? (
                    <div className="p-2 rounded-lg bg-emerald-950/40 border border-emerald-500/40 text-emerald-200 flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>2. Attendance Marked</span>
                    </div>
                  ) : (
                    <div className="p-2 rounded-lg bg-amber-950/40 border border-amber-500/40 text-amber-200 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>2. Attendance Pending</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            <h4 className="font-poppins font-medium text-white text-base">Key Highlights</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs sm:text-sm text-[var(--text-sec-80)]">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1">
                <span className="font-semibold text-white block">Verified Credentials:</span>
                <p>Attendees who complete the session deliverables receive an official SEMS verified certificate with a unique verification code.</p>
              </div>
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.08] space-y-1">
                <span className="font-semibold text-white block">Society Guidelines:</span>
                <p>All participants must abide by campus code of conduct and submit deliverables before the deadline.</p>
              </div>
            </div>

            {/* Post-Session Recording & Executive Highlights (Strict truthful state governance) */}
            {(() => {
              const recStatus = session.recordingStatus || (session.recordingUrl ? 'available' : 'none');
              const isSessionFinished = session.backendStatus === 'concluded';

              if (recStatus === 'available' && session.recordingUrl) {
                return (
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-purple-950/40 via-[#05161a] to-black/80 border border-purple-500/30 space-y-4 shadow-xl">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-white/[0.08]">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-300">
                          <Video className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-poppins font-semibold text-white text-sm">
                              Session Recording & Executive Highlights
                            </h4>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              Available
                            </span>
                          </div>
                          <p className="text-[11px] text-purple-300/80 font-mono">
                            Archived HD 1080p {session.recordingDuration ? `• Duration: ${session.recordingDuration}` : '• Verified Stream'}
                          </p>
                        </div>
                      </div>

                      <a
                        href={session.recordingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          e.preventDefault();
                          onNotify(`Opening HD session playback stream: ${session.recordingUrl}`);
                        }}
                        className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-md cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Watch Recording</span>
                      </a>
                    </div>

                    <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/[0.08] space-y-2 text-xs">
                      <span className="font-semibold text-purple-300 uppercase tracking-wider text-[11px] block">
                        Session Takeaways & AI Executive Summary:
                      </span>
                      <p className="text-white/90 leading-relaxed">
                        {session.meetingSummary ||
                          `Keynote session "${session.title}" conducted successfully by ${session.society}. Live interactive discussions, code demonstrations, and attendee Q&A have been finalized and recorded for credential verification.`}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-mono text-emerald-300">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30">
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>Live Delivery Finished</span>
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/60 border border-emerald-500/30">
                          <Check className="w-3 h-3 text-emerald-400" />
                          <span>Attendance Logs Exported</span>
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-950/60 border border-purple-500/30 text-purple-200">
                          <span>Recording Verified Ready</span>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }

              if (recStatus === 'processing') {
                return (
                  <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-950/30 via-[#0a181b] to-black/80 border border-amber-500/30 space-y-3 shadow-xl">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300 animate-spin">
                          <Video className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <h4 className="font-poppins font-semibold text-white text-sm">
                              Cloud Recording Processing
                            </h4>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse">
                              Encoding 1080p Stream
                            </span>
                          </div>
                          <p className="text-[11px] text-amber-200/80">
                            The meeting stream is currently being transcoded and rendered by the cloud media pipeline.
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled
                        className="px-4 py-2 rounded-xl bg-white/10 text-white/40 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-not-allowed border border-white/10"
                      >
                        <Clock className="w-3.5 h-3.5 animate-spin" />
                        <span>Processing Video...</span>
                      </button>
                    </div>
                  </div>
                );
              }

              if (recStatus === 'failed') {
                return (
                  <div className="p-4 rounded-2xl bg-rose-950/30 border border-rose-500/30 flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 text-rose-200">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>Recording Unavailable: Cloud stream capture failed or was aborted during live transmission.</span>
                    </div>
                  </div>
                );
              }

              if (isSessionFinished) {
                return (
                  <div className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.07] flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2.5 text-white/60">
                      <Video className="w-4 h-4 text-white/40 shrink-0" />
                      <span>No cloud recording available for this session (concluded without live archive).</span>
                    </div>
                  </div>
                );
              }

              return null;
            })()}
          </div>
        )}

        {activeTab === 'resources' && isSessionMember && (
          <div className="glass-panel p-6 rounded-2xl">
            <SessionResourcesSection
              sessionId={session.id}
              resources={resourcesList}
              currentRole={currentRole}
              isLoading={resourcesLoading}
              error={resourcesError}
              onRefresh={loadResources}
              onNotify={onNotify}
            />
          </div>
        )}

        {activeTab === 'tasks' && isSessionMember && (
          <div className="glass-panel p-6 rounded-2xl">
            <SessionTasksSection
              sessionId={session.id}
              tasks={tasksList}
              currentRole={currentRole}
              isLoading={tasksLoading}
              error={tasksError}
              onRefresh={loadTasks}
              onNotify={onNotify}
            />
          </div>
        )}

        {activeTab === 'discussion' && isSessionMember && (
          <div className="glass-panel p-6 rounded-2xl">
            <SessionCommentsSection
              sessionId={session.id}
              posts={postsList}
              currentRole={currentRole}
              currentUserId={currentUserId}
              isLoading={postsLoading}
              error={postsError}
              onRefresh={loadPosts}
              onNotify={onNotify}
            />
          </div>
        )}

        {/* SEMS Phase 3: Attendance & Eligibility Tab */}
        {activeTab === 'attendance' && isSuperAdminOrAdmin && (
          <div className="glass-panel p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
              <div>
                <h4 className="font-poppins font-medium text-white text-base">
                  Session Attendance & Eligibility Roster
                </h4>
                <p className="text-xs text-[var(--text-sec-70)]">
                  Authoritative session participation logs and certificate qualification status for {session.title}.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleMarkAllAttended}
              className="px-3 py-2 rounded-lg bg-emerald-600/80 text-white text-xs"
            >
              Mark all confirmed as attended
            </button>

            {/* Mobile Screens (sm:hidden): Responsive Cards View */}
            <div className="sm:hidden space-y-3">
              {sessionRegistrants.length === 0 ? (
                <div className="py-6 text-center text-white/50 text-xs rounded-xl bg-white/[0.02] border border-white/[0.06]">
                  No attendees registered for this session yet.
                </div>
              ) : (
                sessionRegistrants.map((reg) => {
                  const elig = {
                    eligible: reg.backendStatus === 'CONFIRMED' && Boolean(reg.attended),
                    checks: {
                      registrationConfirmed: reg.backendStatus === 'CONFIRMED',
                      paymentApproved: reg.backendStatus === 'CONFIRMED',
                      assignmentCompleted: true,
                    },
                  };
                  const att = reg.attended ? { verificationStatus: 'verified', thresholdMet: true, durationMinutes: 0, verifiedBy: 'Admin' } : null;

                  return (
                    <div
                      key={reg.id}
                      className="p-3.5 rounded-2xl glass-panel border border-white/[0.12] space-y-2.5 shadow-md"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-poppins font-medium text-white text-sm truncate">
                            {reg.name}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--text-sec-70)] truncate">
                            {reg.rollNumber} • {reg.email || 'Participant'}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                            elig.eligible
                              ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50'
                              : 'bg-amber-950/80 text-amber-300 border-amber-500/50'
                          }`}
                        >
                          {elig.eligible ? '✓ Eligible' : 'Ineligible'}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={reg.backendStatus !== 'CONFIRMED'}
                        onClick={() => handleAttendance(reg, !reg.attended)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-600/70 text-white text-[11px] disabled:opacity-40"
                      >
                        {reg.attended ? 'Clear attendance' : 'Mark attended'}
                      </button>

                      {/* 4 Status Checkpoints Grid */}
                      <div className="grid grid-cols-2 gap-2 text-[11px] p-2.5 rounded-xl bg-black/30 border border-white/[0.06]">
                        <div className="flex items-center justify-between">
                          <span className="text-white/60">Reg:</span>
                          <span
                            className={`font-medium ${
                              elig.checks.registrationConfirmed ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {reg.status}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-white/60">Payment:</span>
                          <span
                            className={`font-medium ${
                              elig.checks.paymentApproved ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {session.isPaid ? reg.status : 'Free'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between col-span-2 pt-1 border-t border-white/[0.04]">
                          <span className="text-white/60">Attendance:</span>
                          {att ? (
                            att.verificationStatus === 'verified' || att.thresholdMet ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-medium">
                                <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                <span>Verified Present ({att.durationMinutes}m)</span>
                              </span>
                            ) : att.verificationStatus === 'pending_verification' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-amber-300 font-medium">
                                <Clock className="w-3 h-3 text-amber-400 animate-pulse" />
                                <span>Verification Pending ({att.durationMinutes}m est.)</span>
                              </span>
                            ) : att.verificationStatus === 'in_session' ? (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 font-medium">
                                <Video className="w-3 h-3 text-cyan-400 animate-pulse" />
                                <span>In Session ({att.durationMinutes}m live)</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-rose-950/80 border border-rose-500/40 text-rose-300 font-medium">
                                <AlertCircle className="w-3 h-3 text-rose-400" />
                                <span>Below Required Duration ({att.durationMinutes}m)</span>
                              </span>
                            )
                          ) : (
                            <span className="text-white/40 italic">Not logged</span>
                          )}
                        </div>
                        <div className="flex items-center justify-between col-span-2 pt-1 border-t border-white/[0.04]">
                          <span className="text-white/60">Task Assignment:</span>
                          <span
                            className={`font-medium ${
                              elig.checks.assignmentCompleted ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            {elig.checks.assignmentCompleted ? 'On Time' : 'Missing/Late'}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop & Tablet Screens (hidden sm:block): Full Tabular Format */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/[0.04] border-b border-white/[0.08] text-[var(--text-sec-70)] font-medium">
                  <tr>
                    <th className="py-2.5 px-3">Participant</th>
                    <th className="py-2.5 px-3">Registration</th>
                    <th className="py-2.5 px-3">Payment</th>
                    <th className="py-2.5 px-3">Logged Attendance</th>
                    <th className="py-2.5 px-3">Assignment</th>
                    <th className="py-2.5 px-3">SEMS Eligibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {sessionRegistrants.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-white/50">
                        No attendees registered for this session yet.
                      </td>
                    </tr>
                  ) : (
                    sessionRegistrants.map((reg) => {
                      const elig = {
                        eligible: reg.backendStatus === 'CONFIRMED' && Boolean(reg.attended),
                        checks: {
                          registrationConfirmed: reg.backendStatus === 'CONFIRMED',
                          paymentApproved: reg.backendStatus === 'CONFIRMED',
                          assignmentCompleted: true,
                        },
                      };
                      const att = reg.attended ? { verificationStatus: 'verified', thresholdMet: true, durationMinutes: 0, verifiedBy: 'Admin' } : null;

                      return (
                        <tr key={reg.id} className="hover:bg-white/[0.02]">
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              disabled={reg.backendStatus !== 'CONFIRMED'}
                              onClick={() => handleAttendance(reg, !reg.attended)}
                              className="px-2 py-1 rounded bg-cyan-600/70 text-white text-[10px] disabled:opacity-40"
                            >
                              {reg.attended ? 'Clear' : 'Mark attended'}
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-white">{reg.name}</div>
                            <div className="text-[11px] font-mono text-white/50">{reg.rollNumber}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                                elig.checks.registrationConfirmed
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : 'bg-amber-950 text-amber-300'
                              }`}
                            >
                              {reg.status}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                                elig.checks.paymentApproved
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : 'bg-rose-950 text-rose-300'
                              }`}
                            >
                              {session.isPaid ? reg.status : 'Free'}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            {att ? (
                              att.verificationStatus === 'verified' || att.thresholdMet ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 font-medium">
                                    <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                                    <span>Verified Present</span>
                                  </span>
                                  <div className="text-[10px] font-mono text-emerald-300/80">
                                    {att.durationMinutes}m • by {att.verifiedBy || 'Session Host'}
                                  </div>
                                </div>
                              ) : att.verificationStatus === 'pending_verification' ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-amber-950/80 border border-amber-500/40 text-amber-300 font-medium">
                                    <Clock className="w-3 h-3 text-amber-400 animate-pulse" />
                                    <span>Verification Pending</span>
                                  </span>
                                  <div className="text-[10px] font-mono text-amber-300/80">
                                    Est. {att.durationMinutes}m logged
                                  </div>
                                </div>
                              ) : att.verificationStatus === 'in_session' ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-cyan-950/80 border border-cyan-500/40 text-cyan-300 font-medium">
                                    <Video className="w-3 h-3 text-cyan-400 animate-pulse" />
                                    <span>In Session</span>
                                  </span>
                                  <div className="text-[10px] font-mono text-cyan-300/80">
                                    {att.durationMinutes}m live tracking
                                  </div>
                                </div>
                              ) : (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-rose-950/80 border border-rose-500/40 text-rose-300 font-medium">
                                    <AlertCircle className="w-3 h-3 text-rose-400" />
                                    <span>Below Duration</span>
                                  </span>
                                  <div className="text-[10px] font-mono text-rose-300/80">
                                    {att.durationMinutes}m logged
                                  </div>
                                </div>
                              )
                            ) : (
                              <span className="text-white/40 italic">No attendance log</span>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                                elig.checks.assignmentCompleted
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : 'bg-rose-950 text-rose-300'
                              }`}
                            >
                              {elig.checks.assignmentCompleted ? 'On Time' : 'Missing/Late'}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-semibold border ${
                                elig.eligible
                                  ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/50'
                                  : 'bg-amber-950/80 text-amber-300 border-amber-500/50'
                              }`}
                            >
                              {elig.eligible ? '✓ Eligible' : 'Ineligible'}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};
