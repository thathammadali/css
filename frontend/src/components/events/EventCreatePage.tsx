'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  AlertCircle,
  Save,
  Image,
  UploadCloud,
  X,
  Plus,
  CheckCircle2,
} from 'lucide-react';
import { EventItem, DashboardRole, EventStatus } from '../../types';
import { lookupsApi, LookupOption } from '../../lib/api';

const DEFAULT_HOSTING_SOCIETY = 'Computer Science Society';
const PAYMENT_METHODS = ['Bank transfer', 'JazzCash', 'Easypaisa', 'Other'];

interface EventCreatePageProps {
  currentRole: DashboardRole;
  currentUserEmail?: string;
  initialEvent?: EventItem | null;
  eventMode?: 'standalone' | 'multi_session';
  onBack: () => void;
  onSave: (event: Omit<EventItem, 'id' | 'createdAt'>, eventId?: string) => void | Promise<void>;
  onSaveStandalone?: (payload: {
    event: Record<string, unknown>;
    session: Record<string, unknown>;
  }) => void | Promise<void>;
  onNotify: (msg: string) => void;
}

export const EventCreatePage: React.FC<EventCreatePageProps> = ({
  currentRole,
  currentUserEmail,
  initialEvent,
  eventMode = 'multi_session',
  onBack,
  onSave,
  onSaveStandalone,
  onNotify,
}) => {
  const isSuperAdmin = currentRole === 'super_admin';
  const isStandalone = !initialEvent && eventMode === 'standalone';

  const [title, setTitle] = useState(initialEvent?.title || '');
  const [description, setDescription] = useState(initialEvent?.description || '');

  // Categories loaded from GET /lookups/categories
  const [categories, setCategories] = useState<LookupOption[]>([]);
  const [categoryId, setCategoryId] = useState<number | ''>(initialEvent?.categoryId ?? '');
  const [addingCustomCategory, setAddingCustomCategory] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);

  const [organizer, setOrganizer] = useState(initialEvent?.organizer || DEFAULT_HOSTING_SOCIETY);

  // Banner state (optional)
  const [bannerUrl, setBannerUrl] = useState(initialEvent?.bannerUrl || '');
  const [bannerPreview, setBannerPreview] = useState<string | null>(initialEvent?.bannerUrl || null);
  const bannerFileInputRef = useRef<HTMLInputElement>(null);

  const [registrationDeadline, setRegistrationDeadline] = useState(
    initialEvent?.registrationDeadline
      ? initialEvent.registrationDeadline.split('T')[0]
      : ''
  );

  // Standalone session fields
  const [sessionTypes, setSessionTypes] = useState<LookupOption[]>([]);
  const [sessionTypeId, setSessionTypeId] = useState<number | ''>('');
  const [addingCustomType, setAddingCustomType] = useState(false);
  const [customTypeInput, setCustomTypeInput] = useState('');
  const [isCreatingType, setIsCreatingType] = useState(false);
  const [sessionDate, setSessionDate] = useState('');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('12:00');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState<string>('50');
  const [speaker, setSpeaker] = useState('');
  const [isPaid, setIsPaid] = useState(false);
  const [feeAmount, setFeeAmount] = useState('500');
  const [paymentMethod, setPaymentMethod] = useState(PAYMENT_METHODS[0]);
  const [accountTitle, setAccountTitle] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [paymentInstructions, setPaymentInstructions] = useState('');

  const [status, setStatus] = useState<EventStatus>(
    initialEvent?.status || (isSuperAdmin ? 'PUBLISHED' : 'PENDING_APPROVAL')
  );

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState('');

  useEffect(() => {
    let active = true;
    lookupsApi
      .listCategories()
      .then((list) => {
        if (!active) return;
        setCategories(list);
        if (initialEvent?.categoryId) {
          setCategoryId(initialEvent.categoryId);
        } else if (initialEvent?.category) {
          const match = list.find((c) => c.name.toLowerCase() === initialEvent.category.toLowerCase());
          if (match) setCategoryId(match.id);
        } else if (list.length > 0) {
          setCategoryId((prev) => (prev === '' ? list[0].id : prev));
        }
      })
      .catch(() => {
        if (active) onNotify('Failed to load event categories.');
      });

    if (isStandalone) {
      lookupsApi
        .listSessionTypes()
        .then((list) => {
          if (!active) return;
          setSessionTypes(list);
          if (list.length > 0) {
            setSessionTypeId((prev) => (prev === '' ? list[0].id : prev));
          }
        })
        .catch(() => {
          if (active) onNotify('Failed to load session types.');
        });
    }
    return () => {
      active = false;
    };
  }, [initialEvent?.category, initialEvent?.categoryId, isStandalone, onNotify]);

  const handleCreateCustomCategory = async () => {
    const trimmed = customCategoryInput.trim();
    if (!trimmed) return;
    setIsCreatingCategory(true);
    try {
      const created = await lookupsApi.createCategory(trimmed);
      setCategories((prev) => [...prev, created]);
      setCategoryId(created.id);
      setCustomCategoryInput('');
      setAddingCustomCategory(false);
      onNotify(`Added category "${created.name}".`);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to add custom category.');
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleCreateCustomType = async () => {
    const trimmed = customTypeInput.trim();
    if (!trimmed) return;
    setIsCreatingType(true);
    try {
      const created = await lookupsApi.createSessionType(trimmed);
      setSessionTypes((prev) => [...prev, created]);
      setSessionTypeId(created.id);
      setCustomTypeInput('');
      setAddingCustomType(false);
      onNotify(`Added session type "${created.name}".`);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to add custom session type.');
    } finally {
      setIsCreatingType(false);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Please upload a valid image file (PNG, JPG, WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      setBannerUrl(dataUrl);
      setBannerPreview(dataUrl);
      onNotify('Banner image uploaded successfully!');
    };
    reader.readAsDataURL(file);
  };

  const validate = () => {
    const newErrors: Record<string, string> = {};

    if (title.trim().length < 3 || title.trim().length > 200) {
      newErrors.title = 'Event title must be between 3 and 200 characters.';
    }
    if (!description.trim() || description.trim().length > 5000) {
      newErrors.description = 'Event description must be between 1 and 5,000 characters.';
    }
    if (!categoryId && !customCategoryInput.trim()) {
      newErrors.category = 'Please select or add an event category.';
    }
    if (!organizer.trim() || organizer.trim().length > 200) {
      newErrors.organizer = 'Hosting society is required (1 to 200 characters).';
    }
    if (registrationDeadline && Number.isNaN(new Date(`${registrationDeadline}T00:00:00`).getTime())) {
      newErrors.registrationDeadline = 'Registration deadline must be a valid date.';
    }

    if (isStandalone) {
      if (!sessionDate || Number.isNaN(new Date(`${sessionDate}T00:00:00`).getTime())) {
        newErrors.sessionDate = 'Session date is required.';
      }
      if (startTime && endTime && endTime <= startTime) {
        newErrors.sessionDate = 'End time must be after start time.';
      }
      if (!location.trim()) {
        newErrors.location = 'Location / venue is required.';
      }
      const capNum = Number(capacity);
      if (!Number.isInteger(capNum) || capNum < 1 || capNum > 100000) {
        newErrors.capacity = 'Capacity must be a whole number between 1 and 100,000.';
      }
      if (isPaid) {
        if (!Number.isFinite(Number(feeAmount)) || Number(feeAmount) <= 0) {
          newErrors.feeAmount = 'Fee must be greater than 0.';
        }
        if (!accountTitle.trim()) newErrors.accountTitle = 'Account title is required for paid sessions.';
        if (!accountNumber.trim()) newErrors.accountNumber = 'Account number is required for paid sessions.';
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);

    if (!validate()) {
      onNotify('Please complete all required fields.');
      return;
    }

    setIsSubmitting(true);
    try {
      let resolvedCategoryId = typeof categoryId === 'number' ? categoryId : undefined;
      let resolvedCategoryName =
        categories.find((c) => c.id === resolvedCategoryId)?.name || '';

      if (addingCustomCategory && customCategoryInput.trim()) {
        const created = await lookupsApi.createCategory(customCategoryInput.trim());
        resolvedCategoryId = created.id;
        resolvedCategoryName = created.name;
      }

      if (isStandalone && onSaveStandalone) {
        let resolvedTypeId = typeof sessionTypeId === 'number' ? sessionTypeId : undefined;
        if (addingCustomType && customTypeInput.trim()) {
          const created = await lookupsApi.createSessionType(customTypeInput.trim());
          resolvedTypeId = created.id;
        }

        const eventBody: Record<string, unknown> = {
          title: title.trim(),
          description: description.trim(),
          organizer: organizer.trim(),
          ...(resolvedCategoryId !== undefined ? { category_id: resolvedCategoryId } : {}),
          ...(registrationDeadline ? { registration_deadline: `${registrationDeadline}T23:59:59+05:00` } : {}),
          location_type: 'on_campus',
        };

        const sessionBody: Record<string, unknown> = {
          title: title.trim(),
          starts_at: `${sessionDate}T${startTime}:00+05:00`,
          ends_at: `${sessionDate}T${endTime}:00+05:00`,
          timezone: 'Asia/Karachi',
          location: location.trim(),
          capacity: Number(capacity),
          ...(resolvedTypeId !== undefined ? { session_type_id: resolvedTypeId } : {}),
          ...(speaker.trim() ? { speaker: speaker.trim() } : {}),
          fee_amount: isPaid ? String(feeAmount) : '0',
          ...(isPaid
            ? {
                payment_method: paymentMethod,
                account_title: accountTitle.trim(),
                account_number: accountNumber.trim(),
                payment_instructions: paymentInstructions.trim() || null,
              }
            : {}),
        };

        await Promise.resolve(onSaveStandalone({ event: eventBody, session: sessionBody }));
        setSubmitSuccess(
          isSuperAdmin
            ? 'Standalone event created! Redirecting...'
            : 'Standalone event submitted — awaiting super admin approval...'
        );
        return;
      }

      const effectiveStatus: EventStatus = isSuperAdmin ? status : 'PENDING_APPROVAL';
      const eventPayload: Omit<EventItem, 'id' | 'createdAt'> = {
        title: title.trim(),
        description: description.trim(),
        category: resolvedCategoryName,
        categoryId: resolvedCategoryId ?? null,
        organizer: organizer.trim(),
        status: effectiveStatus,
        bannerUrl: bannerUrl.trim() || undefined,
        registrationDeadline: registrationDeadline ? `${registrationDeadline}T23:59:59+05:00` : '',
        locationType: 'on_campus',
        capacity: null,
        createdBy: initialEvent?.createdBy || currentUserEmail || '',
        sessions: initialEvent?.sessions || [],
        publishedAt: effectiveStatus === 'PUBLISHED' ? new Date().toISOString() : undefined,
        approvedBy: effectiveStatus === 'PUBLISHED' ? currentUserEmail : undefined,
      };

      await Promise.resolve(onSave(eventPayload, initialEvent?.id));
      setSubmitSuccess(
        isSuperAdmin
          ? 'Event saved successfully! Redirecting...'
          : 'Awaiting super admin approval. Redirecting...'
      );
    } catch (err: any) {
      setSubmitError(err?.message || 'Failed to save event. Form inputs preserved. Please try again.');
      onNotify('Error saving event: ' + (err?.message || 'Please retry.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div id="event-create-page" className="w-full space-y-6 animate-fadeIn pb-16">
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.10]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-xl text-[var(--text-secondary)] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="font-poppins font-medium text-[22px] sm:text-[24px] text-white leading-tight">
              {initialEvent
                ? 'Edit Campus Event'
                : isStandalone
                ? 'Create Standalone Event'
                : 'Create Multi-Session Event'}
            </h2>
            <p className="text-xs font-inter text-[var(--text-sec-70)]">
              {initialEvent
                ? 'Update event details, registration rules, and category'
                : isStandalone
                ? 'Single event with its session details created together'
                : 'Create the event first, then add sessions on its page'}
            </p>
          </div>
        </div>

        <span className="text-xs px-3 py-1 rounded-full bg-[var(--accent-15)] border border-[var(--accent-30)] text-[var(--primary-accent)]">
          {isSuperAdmin ? 'Super Admin Console' : 'Admin Console'}
        </span>
      </div>

      {!isSuperAdmin && (
        <div className="glass-panel p-4 rounded-2xl border border-[var(--panel-border)] flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-[var(--text-primary)] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
              Awaiting Super Admin Approval
            </h4>
            <p className="text-[11px] sm:text-xs text-[var(--text-primary)]/85 leading-relaxed">
              Events created by Administrators are saved as drafts awaiting Super Admin approval before publication.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-6 w-full max-w-4xl xl:max-w-5xl mx-auto">
        {submitError && (
          <div className="p-4 rounded-2xl bg-rose-950/80 border border-rose-500/40 text-rose-300 text-xs sm:text-sm flex items-center gap-2.5 shadow-lg animate-fadeIn">
            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            <span className="font-medium">{submitError}</span>
          </div>
        )}

        {submitSuccess && (
          <div className="p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 text-xs sm:text-sm flex items-center gap-2.5 shadow-lg animate-fadeIn">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="font-medium">{submitSuccess}</span>
          </div>
        )}

        <div className="glass-panel p-6 sm:p-7 rounded-2xl space-y-5 border border-white/[0.10]">
          <div>
            <label className="block text-xs font-medium text-white mb-1.5">
              Event Title <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              minLength={3}
              maxLength={200}
              placeholder="e.g. Python Workshop"
              className="w-full h-11 px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
            />
            {errors.title && <p className="text-[11px] text-red-400 mt-1">{errors.title}</p>}
          </div>

          {/* Category (from GET /lookups/categories) & Hosting Society */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-white">
                  Category <span className="text-red-400">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setAddingCustomCategory((prev) => !prev)}
                  className="text-[11px] text-[var(--primary-accent)] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                >
                  <Plus className="w-3 h-3" />
                  <span>{addingCustomCategory ? 'Choose from list' : '+ Add custom category'}</span>
                </button>
              </div>

              {addingCustomCategory ? (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customCategoryInput}
                    onChange={(e) => setCustomCategoryInput(e.target.value)}
                    placeholder="New category name"
                    className="flex-1 h-11 px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                  />
                  <button
                    type="button"
                    disabled={isCreatingCategory || !customCategoryInput.trim()}
                    onClick={handleCreateCustomCategory}
                    className="h-11 px-3.5 rounded-xl bg-[var(--primary-accent)] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {isCreatingCategory ? 'Adding...' : 'Add'}
                  </button>
                </div>
              ) : (
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')}
                  className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-white/[0.12] text-xs sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                >
                  <option value="">-- Select Category --</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              )}
              {errors.category && <p className="text-[11px] text-red-400 mt-1">{errors.category}</p>}
            </div>

            <div>
              <label className="block text-xs font-medium text-white mb-1.5">
                Hosting Society <span className="text-red-400">*</span>
              </label>
              <input
                type="text"
                value={organizer}
                onChange={(e) => setOrganizer(e.target.value)}
                maxLength={200}
                placeholder={DEFAULT_HOSTING_SOCIETY}
                className="w-full h-11 px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
              />
              {errors.organizer && <p className="text-[11px] text-red-400 mt-1">{errors.organizer}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-white mb-1.5">
              Event Description <span className="text-red-400">*</span>
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={5000}
              placeholder="Describe the event scope, speakers, and who should attend..."
              rows={4}
              className="w-full p-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)] leading-relaxed"
            />
            {errors.description && <p className="text-[11px] text-red-400 mt-1">{errors.description}</p>}
          </div>

          {/* Standalone Session Details */}
          {isStandalone && (
            <div className="space-y-4 pt-4 border-t border-white/[0.10]">
              <h3 className="font-poppins font-medium text-sm text-[var(--primary-accent)]">
                Session Details (Standalone Event)
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-white">Session Type</label>
                    <button
                      type="button"
                      onClick={() => setAddingCustomType((prev) => !prev)}
                      className="text-[11px] text-[var(--primary-accent)] hover:underline flex items-center gap-1 cursor-pointer font-medium"
                    >
                      <Plus className="w-3 h-3" />
                      <span>{addingCustomType ? 'Choose from list' : '+ Add custom type'}</span>
                    </button>
                  </div>
                  {addingCustomType ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={customTypeInput}
                        onChange={(e) => setCustomTypeInput(e.target.value)}
                        placeholder="New session type (e.g. Bootcamp)"
                        className="flex-1 h-11 px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                      />
                      <button
                        type="button"
                        disabled={isCreatingType || !customTypeInput.trim()}
                        onClick={handleCreateCustomType}
                        className="h-11 px-3.5 rounded-xl bg-[var(--primary-accent)] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                      >
                        {isCreatingType ? 'Adding...' : 'Add'}
                      </button>
                    </div>
                  ) : (
                    <select
                      value={sessionTypeId}
                      onChange={(e) => setSessionTypeId(e.target.value ? Number(e.target.value) : '')}
                      className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-white/[0.12] text-xs sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                    >
                      <option value="">-- Select Type --</option>
                      {sessionTypes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-white mb-1.5">
                    Location / Venue <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Room 5 / Main Auditorium"
                    className="w-full h-11 px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                  />
                  {errors.location && <p className="text-[11px] text-red-400 mt-1">{errors.location}</p>}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-white mb-1.5">
                    Date <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="date"
                    value={sessionDate}
                    onChange={(e) => setSessionDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white mb-1.5">Start Time</label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white mb-1.5">End Time</label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-white mb-1.5">
                    Capacity <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                  />
                </div>
              </div>
              {errors.sessionDate && <p className="text-[11px] text-red-400">{errors.sessionDate}</p>}
              {errors.capacity && <p className="text-[11px] text-red-400">{errors.capacity}</p>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-white mb-1.5">Speaker (Optional)</label>
                  <input
                    type="text"
                    value={speaker}
                    onChange={(e) => setSpeaker(e.target.value)}
                    placeholder="e.g. Dr. Ayesha Khan"
                    className="w-full h-11 px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPaid}
                      onChange={(e) => setIsPaid(e.target.checked)}
                      className="rounded accent-[var(--primary-accent)]"
                    />
                    <span>Paid session (requires payment details)</span>
                  </label>
                </div>
              </div>

              {isPaid && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-white/[0.03] border border-white/[0.08]">
                  <div>
                    <label className="block text-xs font-medium text-white mb-1">Fee (PKR) *</label>
                    <input
                      type="number"
                      min={1}
                      value={feeAmount}
                      onChange={(e) => setFeeAmount(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white"
                    />
                    {errors.feeAmount && <p className="text-[11px] text-red-400 mt-1">{errors.feeAmount}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-white mb-1">Payment Method *</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-slate-900 border border-white/[0.12] text-xs text-white"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-white mb-1">Account Title *</label>
                    <input
                      type="text"
                      value={accountTitle}
                      onChange={(e) => setAccountTitle(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white"
                    />
                    {errors.accountTitle && <p className="text-[11px] text-red-400 mt-1">{errors.accountTitle}</p>}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-white mb-1">Account Number *</label>
                    <input
                      type="text"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white"
                    />
                    {errors.accountNumber && <p className="text-[11px] text-red-400 mt-1">{errors.accountNumber}</p>}
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-white mb-1">Payment Instructions</label>
                    <input
                      type="text"
                      value={paymentInstructions}
                      onChange={(e) => setPaymentInstructions(e.target.value)}
                      placeholder="e.g. Upload transfer screenshot after sending fee"
                      className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Banner URL / PNG Upload (Optional) */}
          <div className="space-y-2 p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.08]">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-white flex items-center gap-1.5">
                <Image className="w-3.5 h-3.5 text-[var(--primary-accent)]" />
                <span>Event Banner Image (Optional)</span>
              </label>
              <span className="text-[10px] text-emerald-400/90 font-mono">PNG, JPG or Web URL</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={bannerUrl.startsWith('data:') ? 'Image uploaded from file (PNG/JPG)' : bannerUrl}
                onChange={(e) => {
                  setBannerUrl(e.target.value);
                  setBannerPreview(e.target.value);
                }}
                disabled={bannerUrl.startsWith('data:')}
                placeholder="Paste Image URL (https://...)"
                className="flex-1 h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)] disabled:opacity-75"
              />
              <input
                ref={bannerFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => bannerFileInputRef.current?.click()}
                className="h-10 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-xs text-white flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors"
              >
                <UploadCloud className="w-3.5 h-3.5 text-[var(--primary-accent)]" />
                <span>Upload PNG / File</span>
              </button>
              {bannerPreview && (
                <button
                  type="button"
                  onClick={() => {
                    setBannerUrl('');
                    setBannerPreview(null);
                    if (bannerFileInputRef.current) bannerFileInputRef.current.value = '';
                  }}
                  className="h-10 px-2.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs flex items-center justify-center cursor-pointer shrink-0"
                  title="Remove banner"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {bannerPreview && (
              <div className="mt-2 relative rounded-lg overflow-hidden border border-white/10 max-h-36">
                <img src={bannerPreview} alt="Event Banner Preview" className="w-full h-32 object-cover" />
              </div>
            )}
          </div>

          {/* Registration Deadline */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/[0.08]">
            <div>
              <label className="block text-xs font-medium text-white mb-1.5">
                Registration Deadline (Optional)
              </label>
              <input
                type="date"
                value={registrationDeadline}
                onChange={(e) => setRegistrationDeadline(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
              />
              {errors.registrationDeadline && (
                <p className="text-[11px] text-red-400 mt-1">{errors.registrationDeadline}</p>
              )}
            </div>
          </div>

          {isSuperAdmin && !isStandalone && (
            <div className="pt-2 border-t border-white/[0.08]">
              <label className="block text-xs font-medium text-white mb-1.5">
                Super Admin Lifecycle Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as EventStatus)}
                className="w-full h-11 px-3 rounded-xl bg-slate-900 border border-white/[0.12] text-xs sm:text-sm text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
              >
                <option value="PUBLISHED">Published (Immediately live for campus)</option>
                <option value="UPCOMING">Upcoming (Scheduled future event)</option>
                <option value="DRAFT">Draft (Internal planning)</option>
              </select>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onBack}
            className="px-5 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs sm:text-sm text-white font-medium cursor-pointer transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-6 py-2.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-xs sm:text-sm text-white font-semibold cursor-pointer shadow-lg shadow-[var(--primary-accent)]/20 transition-all flex items-center gap-2 disabled:opacity-60"
          >
            {isSubmitting ? (
              <>
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>
                  {initialEvent
                    ? 'Save Changes'
                    : isStandalone
                    ? 'Create Standalone Event'
                    : isSuperAdmin
                    ? 'Create Event'
                    : 'Submit for Approval'}
                </span>
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};
