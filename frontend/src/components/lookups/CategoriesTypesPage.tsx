'use client';

import React, { useEffect, useState } from 'react';
import { ArrowLeft, Plus, Pencil, Trash2, Check, X, Tag, Layers, AlertCircle } from 'lucide-react';
import { lookupsApi, LookupOption } from '../../lib/api';
import { ConfirmDialog } from '../ConfirmDialog';

interface CategoriesTypesPageProps {
  onBack: () => void;
  onNotify: (msg: string) => void;
}

interface LookupPanelProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  placeholder: string;
  items: LookupOption[];
  isLoading: boolean;
  onAdd: (name: string) => Promise<void>;
  onRename: (id: number, name: string) => Promise<void>;
  onDelete: (item: LookupOption) => Promise<void>;
}

const LookupPanel: React.FC<LookupPanelProps> = ({
  title,
  subtitle,
  icon,
  placeholder,
  items,
  isLoading,
  onAdd,
  onRename,
  onDelete,
}) => {
  const [newName, setNewName] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<LookupOption | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || isAdding) return;
    setPanelError(null);
    setIsAdding(true);
    try {
      await onAdd(trimmed);
      setNewName('');
    } catch (err: any) {
      setPanelError(err?.message || 'Could not add item.');
    } finally {
      setIsAdding(false);
    }
  };

  const handleSaveRename = async (id: number) => {
    const trimmed = editingName.trim();
    if (!trimmed || isSavingEdit) return;
    setPanelError(null);
    setIsSavingEdit(true);
    try {
      await onRename(id, trimmed);
      setEditingId(null);
      setEditingName('');
    } catch (err: any) {
      setPanelError(err?.message || 'Could not rename item.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  return (
    <section className="glass-panel p-6 rounded-2xl border border-white/[0.10] space-y-4">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent-15)] border border-[var(--accent-30)] flex items-center justify-center text-[var(--primary-accent)]">
            {icon}
          </div>
          <div>
            <h3 className="font-poppins font-medium text-base text-white">{title}</h3>
            <p className="text-xs text-[var(--text-secondary)]">{subtitle}</p>
          </div>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-full bg-white/[0.08] text-white/80 font-mono">
          {items.length}
        </span>
      </div>

      {panelError && (
        <div
          role="alert"
          className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{panelError}</span>
          </span>
          <button
            type="button"
            onClick={() => setPanelError(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={placeholder}
          maxLength={100}
          className="flex-1 h-10 px-3.5 rounded-xl bg-white/[0.06] border border-white/[0.12] text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:ring-1 focus:ring-[var(--primary-accent)]"
        />
        <button
          type="submit"
          disabled={isAdding || !newName.trim()}
          className="h-10 px-4 rounded-xl bg-[var(--primary-accent)] hover:brightness-110 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          <span>{isAdding ? 'Adding...' : 'Add'}</span>
        </button>
      </form>

      {isLoading ? (
        <p className="text-xs text-[var(--text-secondary)] py-6 text-center">Loading options...</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-[var(--text-secondary)] py-6 text-center">No options configured yet.</p>
      ) : (
        <ul className="divide-y divide-white/[0.06]">
          {items.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <li key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                {isEditing ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      maxLength={100}
                      className="flex-1 h-9 px-3 rounded-lg bg-white/[0.08] border border-[var(--primary-accent)] text-xs sm:text-sm text-white focus:outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      disabled={isSavingEdit || !editingName.trim()}
                      onClick={() => handleSaveRename(item.id)}
                      className="p-2 rounded-lg bg-emerald-600/80 hover:bg-emerald-500 text-white cursor-pointer disabled:opacity-50"
                      aria-label="Save rename"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setEditingName('');
                      }}
                      className="p-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white cursor-pointer"
                      aria-label="Cancel rename"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="text-xs sm:text-sm text-white font-medium truncate">
                      {item.name}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setPanelError(null);
                          setEditingId(item.id);
                          setEditingName(item.name);
                        }}
                        className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[var(--text-secondary)] hover:text-white transition-colors cursor-pointer"
                        title="Rename"
                        aria-label={`Rename ${item.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPanelError(null);
                          setDeleteTarget(item);
                        }}
                        className="p-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 transition-colors cursor-pointer"
                        title="Delete"
                        aria-label={`Delete ${item.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.name || ''}"?`}
        message="This option will be permanently removed if no events or sessions are currently using it."
        confirmText="Delete"
        variant="danger"
        isProcessing={isDeleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setIsDeleting(true);
          setPanelError(null);
          try {
            await onDelete(deleteTarget);
          } catch (err: any) {
            setPanelError(err?.message || 'Could not delete item.');
          } finally {
            setIsDeleting(false);
            setDeleteTarget(null);
          }
        }}
      />
    </section>
  );
};

export const CategoriesTypesPage: React.FC<CategoriesTypesPageProps> = ({ onBack, onNotify }) => {
  const [categories, setCategories] = useState<LookupOption[]>([]);
  const [sessionTypes, setSessionTypes] = useState<LookupOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadAll = async () => {
    setIsLoading(true);
    try {
      const [cats, types] = await Promise.all([
        lookupsApi.listCategories(),
        lookupsApi.listSessionTypes(),
      ]);
      setCategories(cats);
      setSessionTypes(types);
    } catch (err: any) {
      onNotify(err?.message || 'Failed to load categories and session types.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  return (
    <div id="manage-categories-types-page" className="w-full space-y-6 animate-fadeIn pb-16">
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
              Manage Categories & Types
            </h2>
            <p className="text-xs font-inter text-[var(--text-sec-70)]">
              Add, rename, or remove event categories and session types used across the platform
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <LookupPanel
          title="Event Categories"
          subtitle="Used when creating or filtering campus events"
          icon={<Layers className="w-4 h-4" />}
          placeholder="Add category (e.g. Cybersecurity)"
          items={categories}
          isLoading={isLoading}
          onAdd={async (name) => {
            const created = await lookupsApi.createCategory(name);
            setCategories((prev) => [...prev, created]);
            onNotify(`Added category "${created.name}".`);
          }}
          onRename={async (id, name) => {
            const updated = await lookupsApi.updateCategory(id, name);
            setCategories((prev) => prev.map((c) => (c.id === id ? updated : c)));
            onNotify(`Renamed category to "${updated.name}".`);
          }}
          onDelete={async (item) => {
            await lookupsApi.deleteCategory(item.id);
            setCategories((prev) => prev.filter((c) => c.id !== item.id));
            onNotify(`Deleted category "${item.name}".`);
          }}
        />

        <LookupPanel
          title="Session Types"
          subtitle="Used when scheduling sessions (Workshop, Seminar, Webinar, etc.)"
          icon={<Tag className="w-4 h-4" />}
          placeholder="Add session type (e.g. Bootcamp)"
          items={sessionTypes}
          isLoading={isLoading}
          onAdd={async (name) => {
            const created = await lookupsApi.createSessionType(name);
            setSessionTypes((prev) => [...prev, created]);
            onNotify(`Added session type "${created.name}".`);
          }}
          onRename={async (id, name) => {
            const updated = await lookupsApi.updateSessionType(id, name);
            setSessionTypes((prev) => prev.map((t) => (t.id === id ? updated : t)));
            onNotify(`Renamed session type to "${updated.name}".`);
          }}
          onDelete={async (item) => {
            await lookupsApi.deleteSessionType(item.id);
            setSessionTypes((prev) => prev.filter((t) => t.id !== item.id));
            onNotify(`Deleted session type "${item.name}".`);
          }}
        />
      </div>
    </div>
  );
};
