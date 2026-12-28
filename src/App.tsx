import { useCallback, useEffect, useRef, useState } from 'react';
import { Toast, type ToastMessage } from './Dialogs';
import { Editor } from './Editor';
import { LoginPage } from './LoginPage';
import { INVALID_FILE_MESSAGE, readProjectFile } from './model';
import { StartPage } from './StartPage';
import { getSession, logoutUser, UNAUTHORIZED_EVENT, type AuthUser } from './serverApi';
import { clearAutosave, readAutosave, writeAutosave, type AutosaveEntry } from './storage';
import type { TemplateMeta } from './templates';
import type { NettopoProject } from './types';
import { UsersDialog } from './UsersDialog';

type Seed = { key: number; project: NettopoProject; serverId: string | null };

function blankProject(): NettopoProject {
  return { format: 'nettopo', version: 1, name: 'Untitled topology', nodes: [], edges: [] };
}

function cloneProject(project: NettopoProject): NettopoProject {
  return JSON.parse(JSON.stringify(project)) as NettopoProject;
}

function isEmptyProject(project: NettopoProject): boolean {
  return project.nodes.length === 0 && project.edges.length === 0;
}

export default function App() {
  const [session, setSession] = useState<AuthUser | null | undefined>(undefined);
  const [view, setView] = useState<'start' | 'editor'>('start');
  const [autosave, setAutosave] = useState<AutosaveEntry | null>(() => readAutosave());
  const [seed, setSeed] = useState<Seed | null>(null);
  const [usersOpen, setUsersOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const seedCounter = useRef(0);
  const toastCounter = useRef(0);

  useEffect(() => {
    let cancelled = false;
    getSession()
      .then((user) => {
        if (!cancelled) setSession(user);
      })
      .catch(() => {
        if (!cancelled) setSession(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setSession(null);
      setSeed(null);
      setView('start');
      setUsersOpen(false);
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const notify = useCallback((message: string, tone: 'info' | 'error' = 'info') => {
    toastCounter.current += 1;
    setToast({ id: toastCounter.current, message, tone });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  const handleLoggedIn = useCallback((user: AuthUser) => {
    setSession(user);
    setAutosave(readAutosave());
    setView('start');
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await logoutUser();
    } catch {
      // Local sign out should still work if the server is unreachable.
    }
    clearAutosave();
    setAutosave(null);
    setSeed(null);
    setView('start');
    setUsersOpen(false);
    setSession(null);
  }, []);

  const openProject = useCallback(
    (project: NettopoProject, keepAutosave: boolean, serverId: string | null = null) => {
      if (!keepAutosave) {
        if (isEmptyProject(project)) {
          clearAutosave();
          setAutosave(null);
        } else {
          writeAutosave(project, serverId);
          setAutosave(readAutosave());
        }
      }
      seedCounter.current += 1;
      setSeed({ key: seedCounter.current, project, serverId });
      setView('editor');
    },
    [],
  );

  const handleBlank = useCallback(() => {
    openProject(blankProject(), false);
  }, [openProject]);

  const handleOpenTemplate = useCallback(
    (template: TemplateMeta) => {
      openProject(cloneProject(template.project), false);
    },
    [openProject],
  );

  const handleContinue = useCallback(() => {
    if (!autosave) return;
    openProject(cloneProject(autosave.project), true, autosave.serverId);
  }, [autosave, openProject]);

  const handleOpenServerProject = useCallback(
    (project: NettopoProject, serverId: string) => {
      openProject(project, false, serverId);
    },
    [openProject],
  );

  const handleOpenFile = useCallback(
    async (file: File) => {
      try {
        const project = await readProjectFile(file);
        openProject(project, false);
      } catch {
        notify(INVALID_FILE_MESSAGE, 'error');
      }
    },
    [notify, openProject],
  );

  const handleHome = useCallback(() => {
    setAutosave(readAutosave());
    setSeed(null);
    setView('start');
  }, []);

  if (session === undefined) {
    return (
      <div className="auth-screen">
        <span className="spinner" aria-label="Loading" />
      </div>
    );
  }

  if (session === null) {
    return <LoginPage onLoggedIn={handleLoggedIn} />;
  }

  const openUsers = () => setUsersOpen(true);
  const logout = () => void handleLogout();

  return (
    <>
      {view === 'start' || !seed ? (
        <StartPage
          user={session}
          autosave={autosave}
          onBlank={handleBlank}
          onOpenTemplate={handleOpenTemplate}
          onContinue={handleContinue}
          onOpenFile={(file) => void handleOpenFile(file)}
          onOpenServerProject={handleOpenServerProject}
          onManageUsers={openUsers}
          onLogout={logout}
        />
      ) : (
        <Editor
          key={seed.key}
          initialProject={seed.project}
          initialServerId={seed.serverId}
          user={session}
          onHome={handleHome}
          notify={notify}
          onManageUsers={openUsers}
          onLogout={logout}
        />
      )}
      {usersOpen && session.role === 'admin' && (
        <UsersDialog currentUsername={session.username} onClose={() => setUsersOpen(false)} />
      )}
      <Toast toast={toast} onDismiss={dismissToast} />
    </>
  );
}
