import { useEffect, useState, type FormEvent } from 'react';
import { ConfirmDialog, Modal } from './Dialogs';
import { CloseIcon, OpenIcon, TrashIcon } from './icons';
import {
  deleteServerProject,
  fetchServerProject,
  listServerProjects,
  serverErrorMessage,
  type ServerProjectMeta,
} from './serverApi';
import type { NettopoProject } from './types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatUpdated(timestamp: number): string {
  return new Date(timestamp).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}

type ServerProjectsDialogProps = {
  activeId?: string | null;
  onClose: () => void;
  onOpen: (project: NettopoProject, id: string) => void;
  onDeleted?: (id: string) => void;
};

export function ServerProjectsDialog({ activeId, onClose, onOpen, onDeleted }: ServerProjectsDialogProps) {
  const [items, setItems] = useState<ServerProjectMeta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ServerProjectMeta | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setItems(null);
    setError(null);
    listServerProjects()
      .then((list) => {
        if (!cancelled) setItems(list);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(serverErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const handleOpen = async (id: string) => {
    if (openingId || deletingId) return;
    setOpeningId(id);
    setError(null);
    try {
      const project = await fetchServerProject(id);
      onOpen(project, id);
    } catch (err) {
      setError(serverErrorMessage(err));
      setOpeningId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setDeletingId(target.id);
    try {
      await deleteServerProject(target.id);
      setItems((current) => current?.filter((item) => item.id !== target.id) ?? current);
      setPendingDelete(null);
      onDeleted?.(target.id);
    } catch (err) {
      setPendingDelete(null);
      setError(serverErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  };

  if (pendingDelete) {
    return (
      <ConfirmDialog
        title="Delete project?"
        message={`Delete "${pendingDelete.name}" from the server? This cannot be undone.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    );
  }

  const busy = Boolean(openingId) || Boolean(deletingId);

  return (
    <Modal titleId="server-open-title" onClose={onClose} className="server-dialog">
      <div className="modal-header">
        <div>
          <h2 id="server-open-title">Open from server</h2>
          <p className="modal-subtitle">Projects saved on the office server.</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close server projects">
          <CloseIcon />
        </button>
      </div>

      <div className="server-dialog-body">
        {error && (
          <div className="server-error" role="alert">
            <p>{error}</p>
            {!items && (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Try again
              </button>
            )}
          </div>
        )}

        {!items && !error && (
          <div className="preview-status server-loading">
            <span className="spinner" aria-hidden="true" />
            <span>Loading projects…</span>
          </div>
        )}

        {items && items.length === 0 && (
          <p className="server-empty">No saved projects yet. Use Save in the editor to store one here.</p>
        )}

        {items && items.length > 0 && (
          <ul className="server-list" aria-label="Projects on the server">
            {items.map((item) => (
              <li key={item.id} className="server-row">
                <div className="server-row-main">
                  <span className="server-row-name">
                    {item.name}
                    {activeId === item.id && <span className="server-current">Open</span>}
                  </span>
                  <span className="server-row-meta">
                    {formatBytes(item.size)} · Updated {formatUpdated(item.updatedAt)}
                  </span>
                  <span className="server-row-byline">
                    Created by {item.createdBy ?? 'Unknown'} · Edited by {item.updatedBy ?? 'Unknown'}
                  </span>
                </div>
                <div className="server-row-actions">
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={busy}
                    onClick={() => void handleOpen(item.id)}
                  >
                    <OpenIcon size={15} />
                    {openingId === item.id ? 'Opening…' : 'Open'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-small"
                    disabled={busy}
                    aria-label={`Delete ${item.name}`}
                    title="Delete from server"
                    onClick={() => setPendingDelete(item)}
                  >
                    <TrashIcon size={15} />
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="modal-footer">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}

type SaveAsDialogProps = {
  initialName: string;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
};

export function SaveAsDialog({ initialName, onClose, onSave }: SaveAsDialogProps) {
  const [name, setName] = useState(() => `${initialName.trim() || 'Untitled topology'} copy`.slice(0, 80));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleClose = () => {
    if (!saving) onClose();
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextName = name.trim();
    if (!nextName) {
      setError('Enter a project name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(nextName);
    } catch (err) {
      setError(serverErrorMessage(err));
      setSaving(false);
    }
  };

  return (
    <Modal titleId="save-as-title" onClose={handleClose} className="save-as-dialog">
      <form className="save-as-form" onSubmit={handleSubmit}>
        <div className="modal-header">
          <div>
            <h2 id="save-as-title">Save as</h2>
            <p className="modal-subtitle">Save a copy on the server.</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={handleClose}
            disabled={saving}
            aria-label="Close save as dialog"
          >
            <CloseIcon />
          </button>
        </div>
        <div className="save-as-body">
          <div className="field">
            <label htmlFor="save-as-name">Project name</label>
            <input
              id="save-as-name"
              type="text"
              value={name}
              maxLength={80}
              autoComplete="off"
              spellCheck={false}
              data-autofocus
              onChange={(event) => {
                setName(event.target.value);
                if (error) setError(null);
              }}
            />
          </div>
          <p className="field-hint">The current server project stays unchanged. You will keep editing the new copy.</p>
          {error && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save copy'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
