'use client';

import React, { useState } from 'react';
import {
  ClipboardList,
  Plus,
  Pencil,
  Trash2,
  UploadCloud,
  Download,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Calendar,
} from 'lucide-react';
import { DashboardRole } from '../../types';
import {
  assignmentsApi,
  AssignmentSubmissionOut,
  SessionAssignmentOut,
} from '../../lib/api';
import { ConfirmDialog } from '../ConfirmDialog';
import { formatDeadline } from '../../utils/formatDeadline';

export interface SessionTasksSectionProps {
  sessionId: string;
  tasks: SessionAssignmentOut[];
  currentRole: DashboardRole;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

function toDatetimeLocalValue(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SessionTasksSection: React.FC<SessionTasksSectionProps> = ({
  sessionId,
  tasks,
  currentRole,
  isLoading,
  error,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentRole === 'admin' || currentRole === 'super_admin';

  // Admin create/edit form state
  const [showForm, setShowForm] = useState(false);
  const [editingTask, setEditingTask] = useState<SessionAssignmentOut | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Delete state
  const [deleteTarget, setDeleteTarget] = useState<SessionAssignmentOut | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Student submit state
  const [submittingTaskId, setSubmittingTaskId] = useState<number | null>(null);
  const [submissionFile, setSubmissionFile] = useState<File | null>(null);
  const [submissionNote, setSubmissionNote] = useState('');
  const [isUploadingSubmission, setIsUploadingSubmission] = useState(false);

  // Admin submissions viewer state
  const [viewingTaskId, setViewingTaskId] = useState<number | null>(null);
  const [submissions, setSubmissions] = useState<AssignmentSubmissionOut[]>([]);
  const [loadingSubs, setLoadingSubs] = useState(false);

  const openCreate = () => {
    setEditingTask(null);
    setTitle('');
    setDescription('');
    setDeadline('');
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (task: SessionAssignmentOut) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description || '');
    setDeadline(toDatetimeLocalValue(task.deadline));
    setFormError(null);
    setShowForm(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Task title is required.');
      return;
    }
    if (!deadline) {
      setFormError('Deadline is required.');
      return;
    }
    setFormError(null);
    setIsSaving(true);
    const isoDeadline = deadline.length === 16 ? `${deadline}:00+05:00` : deadline;
    try {
      if (editingTask) {
        await assignmentsApi.update(editingTask.id, {
          title: trimmedTitle,
          description: description.trim() || null,
          deadline: isoDeadline,
        });
        onNotify(`Updated task "${trimmedTitle}".`);
      } else {
        await assignmentsApi.create(sessionId, {
          title: trimmedTitle,
          description: description.trim() || null,
          deadline: isoDeadline,
        });
        onNotify(`Created task "${trimmedTitle}".`);
      }
      setShowForm(false);
      setEditingTask(null);
      await onRefresh();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to save task.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleStudentSubmit = async (taskId: number) => {
    if (!submissionFile && !submissionNote.trim()) {
      onNotify('Please attach a file or enter a submission note.');
      return;
    }
    setIsUploadingSubmission(true);
    try {
      const formData = new FormData();
      if (submissionFile) formData.append('file', submissionFile);
      if (submissionNote.trim()) formData.append('text', submissionNote.trim());
      await assignmentsApi.submit(taskId, formData);
      onNotify('Task submitted successfully.');
      setSubmittingTaskId(null);
      setSubmissionFile(null);
      setSubmissionNote('');
      await onRefresh();
    } catch (err: any) {
      onNotify(err?.message || 'Failed to submit task.');
    } finally {
      setIsUploadingSubmission(false);
    }
  };

  const toggleViewSubmissions = async (taskId: number) => {
    if (viewingTaskId === taskId) {
      setViewingTaskId(null);
      setSubmissions([]);
      return;
    }
    setViewingTaskId(taskId);
    setLoadingSubs(true);
    try {
      const list = await assignmentsApi.listSubmissions(taskId);
      setSubmissions(list);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load submissions.');
      setSubmissions([]);
    } finally {
      setLoadingSubs(false);
    }
  };

  const handleDownloadSubmission = async (sub: AssignmentSubmissionOut) => {
    try {
      const blob = await assignmentsApi.downloadSubmissionFile(sub.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = sub.file_name || `submission-${sub.id}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to download submission.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-poppins font-medium text-sm text-white">Tasks & Assignments</h4>
          <p className="text-xs text-[var(--text-secondary)]">
            {isAdmin
              ? 'Create, edit, delete tasks and review student submissions.'
              : 'Complete and submit assigned tasks before their deadline.'}
          </p>
        </div>

        {isAdmin && !showForm && (
          <button
            type="button"
            onClick={openCreate}
            className="px-3 py-1.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Task</span>
          </button>
        )}
      </div>

      {deleteError && (
        <div role="alert" className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{deleteError}</span>
          </span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {isAdmin && showForm && (
        <form
          onSubmit={handleSaveTask}
          className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.12] space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">
              {editingTask ? 'Edit Task' : 'New Task'}
            </span>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingTask(null);
              }}
              className="text-xs text-[var(--text-secondary)] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>

          {formError && (
            <div role="alert" className="p-2.5 rounded-lg bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Task title"
            className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
          />

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Task instructions (optional)"
            rows={3}
            className="w-full p-3 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
          />

          <div>
            <label className="block text-[11px] text-[var(--text-secondary)] mb-1">Deadline *</label>
            <input
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs text-white focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingTask ? 'Save Changes' : 'Create Task'}</span>
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading tasks...</span>
        </div>
      ) : error ? (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : tasks.length === 0 ? (
        <div className="py-8 text-center rounded-xl bg-white/[0.02] border border-white/[0.08]">
          <ClipboardList className="w-7 h-7 text-white/30 mx-auto mb-2" />
          <p className="text-xs text-[var(--text-secondary)]">No tasks assigned for this session yet.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="p-4 rounded-xl bg-white/[0.03] border border-white/[0.10] space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <h5 className="text-sm font-medium text-white">{task.title}</h5>
                  {task.description && (
                    <p className="text-xs text-[var(--text-sec-80)] whitespace-pre-wrap">
                      {task.description}
                    </p>
                  )}
                  <p className="text-[11px] text-[var(--text-secondary)] inline-flex items-center gap-1 font-mono">
                    <Calendar className="w-3 h-3" />
                    <span>Due: {formatDeadline(task.deadline)}</span>
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isAdmin ? (
                    <>
                      <button
                        type="button"
                        onClick={() => toggleViewSubmissions(task.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs cursor-pointer"
                      >
                        {viewingTaskId === task.id ? 'Hide Submissions' : 'Submissions'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(task)}
                        className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white cursor-pointer"
                        aria-label={`Edit ${task.title}`}
                        title="Edit task"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget(task);
                        }}
                        className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                        aria-label={`Delete ${task.title}`}
                        title="Delete task"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setSubmittingTaskId((prev) => (prev === task.id ? null : task.id))
                      }
                      className="px-3 py-1.5 rounded-lg bg-[var(--primary-accent)] hover:brightness-110 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>Submit Task</span>
                    </button>
                  )}
                </div>
              </div>

              {!isAdmin && submittingTaskId === task.id && (
                <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
                  <textarea
                    value={submissionNote}
                    onChange={(e) => setSubmissionNote(e.target.value)}
                    placeholder="Submission notes or link (optional)"
                    rows={2}
                    className="w-full p-2.5 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs text-white placeholder-white/40"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => setSubmissionFile(e.target.files?.[0] || null)}
                      className="text-xs text-white/80"
                    />
                    <button
                      type="button"
                      disabled={isUploadingSubmission}
                      onClick={() => handleStudentSubmit(task.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingSubmission ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      <span>Upload Submission</span>
                    </button>
                  </div>
                </div>
              )}

              {isAdmin && viewingTaskId === task.id && (
                <div className="pt-3 border-t border-white/[0.08] space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary-accent)]">
                    Submissions ({submissions.length})
                  </span>
                  {loadingSubs ? (
                    <p className="text-xs text-[var(--text-secondary)]">Loading submissions...</p>
                  ) : submissions.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)]">No submissions yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {submissions.map((sub) => (
                        <li
                          key={sub.id}
                          className="p-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="text-white font-medium truncate">
                              {sub.student_name || sub.user_full_name || `User #${sub.user_id ?? sub.id}`}
                            </p>
                            {sub.file_name && (
                              <p className="text-[11px] text-[var(--text-secondary)] truncate">
                                {sub.file_name}
                              </p>
                            )}
                          </div>
                          {sub.file_name && (
                            <button
                              type="button"
                              onClick={() => handleDownloadSubmission(sub)}
                              className="px-2.5 py-1 rounded bg-white/[0.08] hover:bg-white/[0.14] text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>File</span>
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.title || ''}"?`}
        message="Tasks that already have student submissions cannot be deleted."
        confirmText="Delete"
        variant="danger"
        isProcessing={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setIsDeleting(true);
          setDeleteError(null);
          try {
            await assignmentsApi.remove(deleteTarget.id);
            onNotify(`Deleted task "${deleteTarget.title}".`);
            await onRefresh();
          } catch (err: any) {
            const msg = err?.message || 'Failed to delete task.';
            setDeleteError(msg);
            onNotify(msg);
          } finally {
            setIsDeleting(false);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
