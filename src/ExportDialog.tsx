import { useCallback, useEffect, useRef, useState } from 'react';
import { toJpeg } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { AlertIcon, CloseIcon, ImageIcon, PdfIcon } from './icons';
import { ExportStage, type Crop } from './ExportStage';
import { Modal } from './Dialogs';
import { downloadBlob } from './download';
import { slugify } from './model';
import type { ExportFormat, NettopoProject, PdfOrientation } from './types';

type ExportDialogProps = {
  project: NettopoProject;
  onClose: () => void;
  onExported: () => void;
};

const MAX_EXPORT_DIMENSION = 7200;

function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

async function renderStageJpeg(stage: HTMLDivElement, crop: Crop): Promise<string> {
  await document.fonts.ready;
  await nextFrame();
  await nextFrame();
  const longest = Math.max(crop.width, crop.height);
  const pixelRatio = Math.max(1, Math.min(3, MAX_EXPORT_DIMENSION / longest));
  const dataUrl = await toJpeg(stage, {
    quality: 0.95,
    pixelRatio,
    backgroundColor: '#FFFFFF',
    width: crop.width,
    height: crop.height,
    jpegDpi: 300,
    waitForFonts: true,
  });
  if (!dataUrl || dataUrl === 'data:,' || !dataUrl.startsWith('data:image/jpeg')) {
    throw new Error('Empty export');
  }
  return dataUrl;
}

export function ExportDialog({ project, onClose, onExported }: ExportDialogProps) {
  const [format, setFormat] = useState<ExportFormat>('jpg');
  const [orientation, setOrientation] = useState<PdfOrientation>('portrait');
  const [crop, setCrop] = useState<Crop | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [preparing, setPreparing] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);

  const handleCrop = useCallback((next: Crop) => {
    setCrop((prev) =>
      prev && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height
        ? prev
        : next,
    );
  }, []);

  useEffect(() => {
    if (!crop) return;
    let cancelled = false;
    setPreparing(true);
    setError(null);
    setPreviewUrl(null);
    const stage = stageRef.current;
    if (!stage) return;
    (async () => {
      try {
        const url = await renderStageJpeg(stage, crop);
        if (!cancelled) {
          setPreviewUrl(url);
          setPreparing(false);
        }
      } catch {
        if (!cancelled) {
          setError("The preview couldn't be prepared. Try again.");
          setPreparing(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [crop, attempt]);

  const busy = preparing || exporting;
  const name = slugify(project.name);
  const canDownload = Boolean(previewUrl) && Boolean(crop) && !busy;

  const handleClose = () => {
    if (!exporting) onClose();
  };

  const handleDownload = async () => {
    if (!previewUrl || !crop || busy) return;
    setExporting(true);
    setError(null);
    try {
      if (format === 'jpg') {
        const response = await fetch(previewUrl);
        const blob = await response.blob();
        downloadBlob(blob, `${name}.jpg`);
      } else {
        const pdf = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const margin = 12;
        const scale = Math.min((pageWidth - margin * 2) / crop.width, (pageHeight - margin * 2) / crop.height);
        const drawWidth = crop.width * scale;
        const drawHeight = crop.height * scale;
        const x = (pageWidth - drawWidth) / 2;
        const y = (pageHeight - drawHeight) / 2;
        pdf.addImage(previewUrl, 'JPEG', x, y, drawWidth, drawHeight, undefined, 'FAST');
        downloadBlob(pdf.output('blob'), `${name}.pdf`);
      }
      setExporting(false);
      onExported();
    } catch {
      setExporting(false);
      setError('The export could not be completed. Try again.');
    }
  };

  return (
    <Modal titleId="export-title" onClose={handleClose} className="export-modal">
      <div className="modal-header">
        <div>
          <h2 id="export-title">Export diagram</h2>
          <p className="modal-subtitle">Everything in the diagram is included, with nothing cut off.</p>
        </div>
        <button type="button" className="icon-btn" onClick={handleClose} aria-label="Close export dialog">
          <CloseIcon />
        </button>
      </div>

      <div className="export-body">
        <div className="export-preview" aria-live="polite">
          {preparing && (
            <div className="preview-status">
              <span className="spinner" aria-hidden="true" />
              <span>Preparing preview…</span>
            </div>
          )}
          {!preparing && error && !previewUrl && (
            <div className="preview-error" role="alert">
              <AlertIcon size={22} />
              <p>{error}</p>
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
            </div>
          )}
          {previewUrl && (
            <>
              {format === 'pdf' ? (
                <div className={`pdf-sheet pdf-${orientation}`}>
                  <img src={previewUrl} alt="Diagram preview fitted on an A4 page" />
                </div>
              ) : (
                <div className="jpg-preview">
                  <img src={previewUrl} alt="Diagram export preview" />
                </div>
              )}
            </>
          )}
        </div>

        <div className="export-controls">
          <fieldset className="choice-group">
            <legend>Format</legend>
            <div className="choice-grid">
              <label className={`choice-card${format === 'jpg' ? ' is-checked' : ''}`}>
                <input
                  type="radio"
                  name="export-format"
                  value="jpg"
                  checked={format === 'jpg'}
                  onChange={() => setFormat('jpg')}
                  data-autofocus
                />
                <ImageIcon size={22} />
                <span>
                  <strong>JPG</strong>
                  <small>Image file</small>
                </span>
              </label>
              <label className={`choice-card${format === 'pdf' ? ' is-checked' : ''}`}>
                <input
                  type="radio"
                  name="export-format"
                  value="pdf"
                  checked={format === 'pdf'}
                  onChange={() => setFormat('pdf')}
                />
                <PdfIcon size={22} />
                <span>
                  <strong>PDF</strong>
                  <small>A4 document</small>
                </span>
              </label>
            </div>
          </fieldset>

          <fieldset className="choice-group" disabled={format !== 'pdf'}>
            <legend>Page orientation</legend>
            <div className="choice-grid">
              <label className={`choice-card${orientation === 'portrait' ? ' is-checked' : ''}`}>
                <input
                  type="radio"
                  name="pdf-orientation"
                  value="portrait"
                  checked={orientation === 'portrait'}
                  onChange={() => setOrientation('portrait')}
                />
                <span className="page-shape page-portrait" aria-hidden="true" />
                <span>
                  <strong>Portrait</strong>
                  <small>Tall page</small>
                </span>
              </label>
              <label className={`choice-card${orientation === 'landscape' ? ' is-checked' : ''}`}>
                <input
                  type="radio"
                  name="pdf-orientation"
                  value="landscape"
                  checked={orientation === 'landscape'}
                  onChange={() => setOrientation('landscape')}
                />
                <span className="page-shape page-landscape" aria-hidden="true" />
                <span>
                  <strong>Landscape</strong>
                  <small>Wide page</small>
                </span>
              </label>
            </div>
            <p className="field-hint">
              {format === 'pdf' ? 'The diagram is scaled to fit on one A4 page.' : 'Page orientation applies to PDF only.'}
            </p>
          </fieldset>

          <p className="export-filename">
            File: <span>{name}.{format}</span>
          </p>
          {error && previewUrl && (
            <p className="inline-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>

      <div className="modal-footer">
        <button type="button" className="btn btn-secondary" onClick={handleClose} disabled={exporting}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={handleDownload} disabled={!canDownload}>
          {exporting ? 'Exporting…' : `Download ${format.toUpperCase()}`}
        </button>
      </div>

      <ExportStage project={project} crop={crop} onCrop={handleCrop} stageRef={stageRef} />
    </Modal>
  );
}
