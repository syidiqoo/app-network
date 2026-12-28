import { useEffect, useState, type FormEvent } from 'react';
import { ConfirmDialog, Modal } from './Dialogs';
import { CloseIcon, PlusIcon } from './icons';
import {
  createUser,
  deleteUser,
  listUsers,
  serverErrorMessage,
  updateUser,
  type AuthUser,
  type UserRole,
} from './serverApi';

function sortUsers(list: AuthUser[]): AuthUser[] {
  return [...list].sort((a, b) => a.username.localeCompare(b.username));
}

type UsersDialogProps = {
  currentUsername: string;
  onClose: () => void;
};

export function UsersDialog({ currentUsername, onClose }: UsersDialogProps) {
  const [users, setUsers] = useState<AuthUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('user');
  const [adding, setAdding] = useState(false);
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [resetUser, setResetUser] = useState<string | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [pendingDelete, setPendingDelete] = useState<AuthUser | null>(null);

  useEffect(() => {
    let cancelled = false;
    setUsers(null);
    setError(null);
    listUsers()
      .then((list) => {
        if (!cancelled) setUsers(sortUsers(list));
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(serverErrorMessage(err));
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const replaceUser = (updated: AuthUser) => {
    setUsers((current) =>
      current ? sortUsers(current.map((item) => (item.username === updated.username ? updated : item))) : current,
    );
  };

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault();
    if (adding) return;
    if (!newUsername.trim() || !newPassword) {
      setError('Enter a username and password.');
      return;
    }
    setAdding(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createUser({ username: newUsername, password: newPassword, role: newRole });
      setUsers((current) => sortUsers([...(current ?? []), created]));
      setNewUsername('');
      setNewPassword('');
      setNewRole('user');
      setNotice(`User "${created.username}" added.`);
    } catch (err) {
      setError(serverErrorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  const handleRoleChange = async (user: AuthUser) => {
    if (busyUser) return;
    const nextRole: UserRole = user.role === 'admin' ? 'user' : 'admin';
    setBusyUser(user.username);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateUser(user.username, { role: nextRole });
      replaceUser(updated);
      setNotice(`"${updated.username}" is now ${updated.role === 'admin' ? 'an admin' : 'a user'}.`);
    } catch (err) {
      setError(serverErrorMessage(err));
    } finally {
      setBusyUser(null);
    }
  };

  const handleResetSubmit = async (event: FormEvent, username: string) => {
    event.preventDefault();
    if (busyUser) return;
    if (resetPassword.length < 8) {
      setError('Password must be between 8 and 200 characters.');
      return;
    }
    setBusyUser(username);
    setError(null);
    setNotice(null);
    try {
      await updateUser(username, { password: resetPassword });
      setResetUser(null);
      setResetPassword('');
      setNotice(`Password updated for "${username}".`);
    } catch (err) {
      setError(serverErrorMessage(err));
    } finally {
      setBusyUser(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || busyUser) return;
    const target = pendingDelete;
    setBusyUser(target.username);
    setError(null);
    setNotice(null);
    try {
      await deleteUser(target.username);
      setUsers((current) => current?.filter((item) => item.username !== target.username) ?? current);
      if (resetUser === target.username) setResetUser(null);
      setPendingDelete(null);
      setNotice(`User "${target.username}" deleted.`);
    } catch (err) {
      setPendingDelete(null);
      setError(serverErrorMessage(err));
    } finally {
      setBusyUser(null);
    }
  };

  if (pendingDelete) {
    return (
      <ConfirmDialog
        title="Delete user?"
        message={`Delete "${pendingDelete.username}"? They will be signed out and removed from the server.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    );
  }

  const busy = Boolean(busyUser) || adding;

  return (
    <Modal titleId="users-title" onClose={onClose} className="users-dialog">
      <div className="modal-header">
        <div>
          <h2 id="users-title">User management</h2>
          <p className="modal-subtitle">Create accounts and manage who can sign in.</p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close user management">
          <CloseIcon />
        </button>
      </div>

      <div className="users-dialog-body">
        {error && (
          <div className="server-error" role="alert">
            <p>{error}</p>
            {!users && (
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
        {notice && (
          <p className="dialog-notice" role="status">
            {notice}
          </p>
        )}

        <form className="user-add-form" onSubmit={handleAdd}>
          <div className="field">
            <label htmlFor="new-user-username">Username</label>
            <input
              id="new-user-username"
              type="text"
              value={newUsername}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="e.g. budi"
              onChange={(event) => {
                setNewUsername(event.target.value);
                if (error) setError(null);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="new-user-password">Password</label>
            <input
              id="new-user-password"
              type="password"
              value={newPassword}
              autoComplete="new-password"
              placeholder="Min 8 characters"
              onChange={(event) => {
                setNewPassword(event.target.value);
                if (error) setError(null);
              }}
            />
          </div>
          <div className="field">
            <label htmlFor="new-user-role">Role</label>
            <select id="new-user-role" value={newRole} onChange={(event) => setNewRole(event.target.value as UserRole)}>
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <button type="submit" className="btn btn-primary btn-small user-add-btn" disabled={busy}>
            <PlusIcon size={15} />
            {adding ? 'Adding…' : 'Add user'}
          </button>
        </form>

        {!users && !error && (
          <div className="preview-status server-loading">
            <span className="spinner" aria-hidden="true" />
            <span>Loading users…</span>
          </div>
        )}

        {users && (
          <ul className="user-list" aria-label="Users">
            {users.map((user) => {
              const isSelf = user.username === currentUsername;
              const rowBusy = busyUser === user.username || busy;
              return (
                <li key={user.username} className="user-row">
                  <div className="user-row-main">
                    <span className="user-row-name">
                      {user.username}
                      {isSelf && <span className="user-you">You</span>}
                    </span>
                    <span className={`user-role user-role-${user.role}`}>
                      {user.role === 'admin' ? 'Admin' : 'User'}
                    </span>
                  </div>
                  <div className="user-row-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={rowBusy || isSelf}
                      aria-label={`Change role for ${user.username}`}
                      title={isSelf ? 'You cannot change your own role.' : undefined}
                      onClick={() => void handleRoleChange(user)}
                    >
                      {user.role === 'admin' ? 'Make user' : 'Make admin'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={busy}
                      aria-label={`Reset password for ${user.username}`}
                      onClick={() => {
                        setResetUser(resetUser === user.username ? null : user.username);
                        setResetPassword('');
                        setError(null);
                      }}
                    >
                      Reset password
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-small"
                      disabled={rowBusy || isSelf}
                      aria-label={`Delete ${user.username}`}
                      title={isSelf ? 'You cannot delete your own account.' : undefined}
                      onClick={() => setPendingDelete(user)}
                    >
                      Delete
                    </button>
                  </div>
                  {resetUser === user.username && (
                    <form className="user-reset-form" onSubmit={(event) => void handleResetSubmit(event, user.username)}>
                      <input
                        type="password"
                        value={resetPassword}
                        aria-label={`New password for ${user.username}`}
                        placeholder="New password (min 8 characters)"
                        autoComplete="new-password"
                        onChange={(event) => {
                          setResetPassword(event.target.value);
                          if (error) setError(null);
                        }}
                      />
                      <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
                        Save password
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-small"
                        onClick={() => setResetUser(null)}
                      >
                        Cancel
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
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
