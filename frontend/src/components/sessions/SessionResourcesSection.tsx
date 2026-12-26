'use client';

import React, { useState } from 'react';
import {
  FileText,
  Link2,
  Download,
  ExternalLink,
  Trash2,
  Plus,
  UploadCloud,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { DashboardRole } from '../../types';
import { resourcesApi, SessionResourceOut } from '../../lib/api';
import { ConfirmDialog } from '../ConfirmDialog';

export interface SessionResourcesSectionProps {
  sessionId: string;
  resources: SessionResourceOut[];
  currentRole: DashboardRole;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const ACCEPTED_EXTENSIONS = '.pdf,.png,.jpg,.jpeg,.pptx,.docx,.zip';
const MAX_SIZE_BYTES = 10 * 1024 * 1024;

export const SessionResourcesSection: React.FC<SessionResourcesSectionProps> = ({
  sessionId,
  resources,
  currentRole,
  isLoading,
  error,
  onRefresh,
  onNotify,
}) => {
  const isAdmin = currentRole === 'admin' || currentRole === 'super_admin';
  const [addMode, setAddMode] = useState<'none' | 'link' | 'file'>('none');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SessionResourceOut | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const resetForm = () => {
    setTitle('');
    setUrl('');
    setFile(null);
    setFormError(null);
    setAddMode('none');
  };

  const handleAddLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedUrl = url.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      setFormError('Title must be between 3 and 120 characters.');
      return;
    }
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setFormError('URL must start with http:// or https://.');
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      await resourcesApi.createLink(sessionId, { title: trimmedTitle, url: trimmedUrl });
      onNotify(`Added link "${trimmedTitle}".`);
      resetForm();
      await onRefresh();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to add link.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUploadFile = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      setFormError('Title must be between 3 and 120 characters.');
      return;
    }
    if (!file) {
      setFormError('Please select a file to upload.');
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setFormError('File must be 10 MB or smaller.');
      return;
    }
    setFormError(null);
    setIsSubmitting(true);
    try {
      await resourcesApi.uploadFile(sessionId, trimmedTitle, file);
      onNotify(`Uploaded "${trimmedTitle}".`);
      resetForm();
      await onRefresh();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to upload file.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownload = async (resource: SessionResourceOut) => {
    setDownloadingId(resource.id);
    try {
      const blob = await resourcesApi.downloadFile(resource.id);
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = resource.original_filename || `${resource.title}.bin`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to download resource.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-poppins font-medium text-sm text-white">Session Resources</h4>
          <p className="text-xs text-[var(--text-secondary)]">
            Slides, handouts, and reference links for confirmed members.
          </p>
        </div>

        {isAdmin && addMode === 'none' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setAddMode('link');
              }}
              className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.14] text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Link</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setAddMode('file');
              }}
              className="px-3 py-1.5 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-white text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <UploadCloud className="w-3.5 h-3.5" />
              <span>Upload File</span>
            </button>
          </div>
        )}
      </div>

      {isAdmin && addMode !== 'none' && (
        <form
          onSubmit={addMode === 'link' ? handleAddLink : handleUploadFile}
          className="p-4 rounded-xl bg-white/[0.04] border border-white/[0.12] space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white">
              {addMode === 'link' ? 'Add Resource Link' : 'Upload Resource File'}
            </span>
            <button
              type="button"
              onClick={resetForm}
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
            placeholder="Title (3–120 characters)"
            maxLength={120}
            className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
          />

          {addMode === 'link' ? (
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/slides"
              className="w-full h-10 px-3 rounded-xl bg-white/[0.06] border border-white/[0.14] text-xs text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
            />
          ) : (
            <div className="space-y-1">
              <input
                type="file"
                accept={ACCEPTED_EXTENSIONS}
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="text-xs text-white/80"
              />
              <p className="text-[11px] text-[var(--text-secondary)]">
                Allowed: PDF, PNG, JPG, PPTX, DOCX, ZIP (max 10 MB).
              </p>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{addMode === 'link' ? 'Save Link' : 'Upload File'}</span>
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--text-secondary)]">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading resources...</span>
        </div>
      ) : error ? (
        <div role="alert" className="p-4 rounded-xl bg-rose-950/50 border border-rose-500/30 text-xs text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : resources.length === 0 ? (
        <div className="py-8 text-center rounded-xl bg-white/[0.02] border border-white/[0.08]">
          <FileText className="w-7 h-7 text-white/30 mx-auto mb-2" />
          <p className="text-xs text-[var(--text-secondary)]">No resources have been shared yet.</p>
        </div>
      ) : (
        <ul className="space-y-2.5">
          {resources.map((resource) => (
            <li
              key={resource.id}
              className="p-3.5 rounded-xl bg-white/[0.03] border border-white/[0.10] flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[var(--accent-15)] border border-[var(--accent-30)] flex items-center justify-center text-[var(--primary-accent)] shrink-0">
                  {resource.kind === 'link' ? (
                    <Link2 className="w-4 h-4" />
                  ) : (
                    <FileText className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-medium text-white truncate">
                    {resource.title}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate">
                    {resource.kind === 'link'
                      ? resource.url
                      : resource.original_filename || 'File resource'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {resource.kind === 'link' && resource.url ? (
                  <a
                    href={resource.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={downloadingId === resource.id}
                    onClick={() => handleDownload(resource)}
                    className="px-3 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {downloadingId === resource.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>Download</span>
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(resource)}
                    className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                    aria-label={`Delete ${resource.title}`}
                    title="Delete resource"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.title || ''}"?`}
        message="This resource will be permanently removed for all session members."
        confirmText="Delete"
        variant="danger"
        isProcessing={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setIsDeleting(true);
          try {
            await resourcesApi.remove(deleteTarget.id);
            onNotify(`Deleted resource "${deleteTarget.title}".`);
            await onRefresh();
          } catch (err: any) {
            onNotify(err?.message || 'Failed to delete resource.');
          } finally {
            setIsDeleting(false);
            setDeleteTarget(null);
          }
        }}
      />
    </div>
  );
};
