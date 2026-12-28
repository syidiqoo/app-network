import { useRef, useState } from 'react';
import { ConfirmDialog } from './Dialogs';
import { OpenIcon, PlusIcon, ServerIcon } from './icons';
import { ServerProjectsDialog } from './ServerProjectsDialog';
import type { AuthUser } from './serverApi';
import type { AutosaveEntry } from './storage';
import { TEMPLATES, type TemplateMeta } from './templates';
import { TemplatePreview } from './TemplatePreview';
import type { NettopoProject } from './types';
import { UserMenu } from './UserMenu';

type StartPageProps = {
  user: AuthUser;
  autosave: AutosaveEntry | null;
  onBlank: () => void;
  onOpenTemplate: (template: TemplateMeta) => void;
  onContinue: () => void;
  onOpenFile: (file: File) => void;
  onOpenServerProject: (project: NettopoProject, serverId: string) => void;
  onManageUsers: () => void;
  onLogout: () => void;
};

type Pending = { kind: 'blank' } | { kind: 'template'; template: TemplateMeta };

function savedTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function StartPage({
  user,
  autosave,
  onBlank,
  onOpenTemplate,
  onContinue,
  onOpenFile,
  onOpenServerProject,
  onManageUsers,
  onLogout,
}: StartPageProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [serverOpen, setServerOpen] = useState(false);

  const chooseBlank = () => {
    if (autosave) setPending({ kind: 'blank' });
    else onBlank();
  };

  const chooseTemplate = (template: TemplateMeta) => {
    if (autosave) setPending({ kind: 'template', template });
    else onOpenTemplate(template);
  };

  const confirmReplace = () => {
    if (!pending) return;
    const action = pending;
    setPending(null);
    if (action.kind === 'blank') onBlank();
    else onOpenTemplate(action.template);
  };

  return (
    <div className="start-page">
      <header className="start-header">
        <div className="start-header-inner">
          <div className="start-header-actions">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setServerOpen(true)}
              aria-label="Open from server"
            >
              <ServerIcon size={18} />
              <span className="btn-label">Open from server</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Open File"
            >
              <OpenIcon size={18} />
              <span className="btn-label">Open File</span>
            </button>
          </div>
          <UserMenu user={user} onManageUsers={onManageUsers} onLogout={onLogout} />
          <input
            ref={fileInputRef}
            type="file"
            accept=".nettopo"
            className="visually-hidden"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onOpenFile(file);
            }}
          />
        </div>
      </header>

      <main className="start-main">
        {autosave && (
          <div className="continue-bar">
            <button type="button" className="btn btn-primary continue-btn" onClick={onContinue}>
              <span className="continue-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M7 4.5 18.5 12 7 19.5v-15Z" />
                </svg>
              </span>
              Continue last project
            </button>
            <span className="continue-meta">
              {autosave.project.name} <span aria-hidden="true">·</span> autosaved at {savedTime(autosave.savedAt)}
            </span>
          </div>
        )}

        <section aria-labelledby="start-heading">
          <h1 id="start-heading" className="start-title">
            Start a new topology
          </h1>
          <p className="start-subtitle">Pick a ready-made example or begin with a blank canvas.</p>

          <div className="template-grid">
            <button type="button" className="template-card template-card-blank" onClick={chooseBlank}>
              <span className="template-preview template-preview-blank">
                <span className="blank-plus" aria-hidden="true">
                  <PlusIcon size={28} />
                </span>
              </span>
              <span className="template-copy">
                <span className="template-name">Blank Canvas</span>
                <span className="template-description">Start from scratch</span>
              </span>
            </button>

            {TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                className="template-card"
                onClick={() => chooseTemplate(template)}
                aria-label={`Open ${template.name} template. ${template.description}`}
              >
                <span className="template-preview">
                  <TemplatePreview project={template.project} />
                </span>
                <span className="template-copy">
                  <span className="template-name">{template.name}</span>
                  <span className="template-description">{template.description}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </main>

      {pending && (
        <ConfirmDialog
          title="Replace this project?"
          message="This project hasn't been saved. Replace it with the new one?"
          confirmLabel="Replace project"
          tone="danger"
          onConfirm={confirmReplace}
          onCancel={() => setPending(null)}
        />
      )}

      {serverOpen && (
        <ServerProjectsDialog
          onClose={() => setServerOpen(false)}
          onOpen={(project, serverId) => {
            setServerOpen(false);
            onOpenServerProject(project, serverId);
          }}
        />
      )}
    </div>
  );
}
