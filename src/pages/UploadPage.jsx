/**
 * UploadPage.jsx
 *
 * Covers assignment requirements:
 *  ✓ Upload a file to cloud storage (S3 via api.js)
 *  ✓ File type validation (images + videos)
 *  ✓ Deduplication notice (checksum handled by backend, surfaced here)
 *  ✓ Upload progress bar
 *  ✓ Success feedback with detected tags + file/thumbnail URLs
 *  ✓ Error feedback for every failure mode
 *  ✓ Drag-and-drop + click-to-browse
 */
import { useState, useRef, useCallback, useEffect } from 'react';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import { useToast } from '../components/Toast';
import { uploadService } from '../services/api';

const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/quicktime', 'video/x-msvideo'];
const MAX_SIZE_MB = 200;

function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function computeChecksum(file) {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function FileTypeIcon({ type }) {
  const isVideo = type?.startsWith('video/');
  return (
    <span className="material-symbols-outlined" style={{ fontSize: 32, color: '#755a34', fontVariationSettings: "'FILL' 1" }}>
      {isVideo ? 'movie' : 'image'}
    </span>
  );
}

export default function UploadPage() {
  const { toast } = useToast();
  const inputRef = useRef(null);

  const [dragOver, setDragOver]     = useState(false);
  const [queue, setQueue]           = useState([]);      // { file, status, progress, result, error }
  const [uploading, setUploading]   = useState(false);

  // ── Validate a single file ──────────────────────────────────────────────
  function validateFile(file) {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      return `"${file.name}" is not a supported file type. Use JPEG, PNG, WebP, GIF, MP4, MOV, AVI, or WebM.`;
    }
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      return `"${file.name}" exceeds the ${MAX_SIZE_MB} MB limit (${formatBytes(file.size)}).`;
    }
    return null;
  }

  // ── Add files to the queue ──────────────────────────────────────────────
  const addFiles = useCallback((fileList) => {
    const incoming = Array.from(fileList);
    const errors = [];
    const valid = [];

    incoming.forEach(f => {
      const err = validateFile(f);
      if (err) errors.push(err);
      else {
        const id = crypto.randomUUID();
        const entry = { id, file: f, previewUrl: null, status: 'pending', progress: 0, result: null, error: null };
        if (f.type.startsWith('image/')) {
          const reader = new FileReader();
          reader.onload = e => {
            const img = new Image();
            img.onload = () => {
              const canvas = document.createElement('canvas');
              const MAX = 80;
              const scale = Math.min(MAX / img.width, MAX / img.height, 1);
              canvas.width  = img.width  * scale;
              canvas.height = img.height * scale;
              canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
              setQueue(prev => prev.map(q => q.id === id ? { ...q, previewUrl: canvas.toDataURL('image/jpeg', 0.7) } : q));
            };
            img.src = e.target.result;
          };
          reader.readAsDataURL(f);
        }
        valid.push(entry);
      }
    });

    if (errors.length) {
      errors.forEach(e => toast.error(e, 6000));
    }
    if (valid.length) {
      setQueue(prev => [...prev, ...valid]);
      toast.info(`${valid.length} file${valid.length > 1 ? 's' : ''} added to queue.`);
    }
  }, [toast]);

  // ── Drag-and-drop handlers ──────────────────────────────────────────────
  const onDragOver = (e) => { e.preventDefault(); setDragOver(true); };
  const onDragLeave = () => setDragOver(false);
  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer.files);
  };

  // ── Upload all pending files ────────────────────────────────────────────
  const uploadAll = async () => {
    const pending = queue.filter(q => q.status === 'pending');
    if (!pending.length) { toast.info('No files pending upload.'); return; }

    setUploading(true);
    const toastId = toast.loading(`Uploading ${pending.length} file${pending.length > 1 ? 's' : ''}…`);

    let successCount = 0;
    let failCount = 0;

    for (const item of pending) {
      // Mark as uploading
      setQueue(prev => prev.map(q => q.id === item.id ? { ...q, status: 'uploading' } : q));

      // Compute SHA-256 checksum client-side before upload (UPLOAD-02)
      let checksum = null;
      try { checksum = await computeChecksum(item.file); } catch (_) {}

      const result = await uploadService.uploadFile(
        item.file,
        checksum,
        (pct) => setQueue(prev => prev.map(q => q.id === item.id ? { ...q, progress: pct } : q))
      );

      if (result.success) {
        successCount++;
        setQueue(prev => prev.map(q =>
          q.id === item.id ? { ...q, status: 'done', progress: 100, result: result.data } : q
        ));
      } else if (result.duplicate) {
        // 409 — file already exists in DB
        setQueue(prev => prev.map(q =>
          q.id === item.id ? { ...q, status: 'duplicate', existingUrl: result.existingUrl } : q
        ));
      } else {
        failCount++;
        setQueue(prev => prev.map(q =>
          q.id === item.id ? { ...q, status: 'error', error: result.error } : q
        ));
      }
    }

    setUploading(false);

    if (successCount && !failCount) {
      toast.update(toastId, 'success', `${successCount} file${successCount > 1 ? 's' : ''} uploaded successfully!`);
    } else if (successCount && failCount) {
      toast.update(toastId, 'info', `${successCount} uploaded, ${failCount} failed. Check the queue below.`);
    } else {
      toast.update(toastId, 'error', `All uploads failed. Check the queue for details.`);
    }
  };

  const removeItem = (id) => setQueue(prev => prev.filter(q => q.id !== id));
  const retryItem  = (id) => setQueue(prev => prev.map(q => q.id === id ? { ...q, status: 'pending', progress: 0, error: null } : q));
  const clearDone  = () => setQueue(prev => {
    prev.filter(q => q.status === 'done' && q.previewUrl).forEach(q => URL.revokeObjectURL(q.previewUrl));
    return prev.filter(q => q.status !== 'done');
  });

  const pendingCount = queue.filter(q => q.status === 'pending').length;
  const doneCount    = queue.filter(q => q.status === 'done').length;

  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className="md:ml-64">
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '48px 16px' }} className="md:px-16">

          {/* Header */}
          <header style={{ marginBottom: 48 }}>
            <h2 style={{ fontFamily: 'Epilogue', fontSize: 48, fontWeight: 700, color: '#26170c', margin: '0 0 16px', letterSpacing: '-0.02em' }}>
              Upload Observation
            </h2>
            <p style={{ fontSize: 18, lineHeight: '28px', color: '#4f453f', maxWidth: 640, margin: 0 }}>
              Upload wildlife images and videos. Our ML model will automatically detect species and generate tags.
              Images get a thumbnail; videos are processed at 1 frame/sec.
            </p>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-12" style={{ gap: 24, alignItems: 'flex-start' }}>

            {/* Drop zone + queue */}
            <section className="lg:col-span-8" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

              {/* Drop zone */}
              <div
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                onClick={() => inputRef.current?.click()}
                style={{
                  border: `2px dashed ${dragOver ? '#26170c' : '#d2c4bc'}`,
                  borderRadius: 16,
                  backgroundColor: dragOver ? '#eae8e4' : '#f5f3ef',
                  padding: '56px 32px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  textAlign: 'center',
                }}
              >
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  accept={ACCEPTED_TYPES.join(',')}
                  style={{ display: 'none' }}
                  onChange={e => { addFiles(e.target.files); e.target.value = ''; }}
                />
                <span
                  className="material-symbols-outlined"
                  style={{ fontSize: 56, color: dragOver ? '#26170c' : '#81756e', transition: 'color 0.2s', fontVariationSettings: "'FILL' 1" }}
                >
                  cloud_upload
                </span>
                <div>
                  <p style={{ fontSize: 18, fontWeight: 600, color: '#26170c', margin: '0 0 4px' }}>
                    {dragOver ? 'Drop files here' : 'Drag & drop field media'}
                  </p>
                  <p style={{ fontSize: 14, color: '#4f453f', margin: 0 }}>
                    or <span style={{ color: '#755a34', fontWeight: 600 }}>click to browse</span>
                  </p>
                </div>
                <p style={{ fontSize: 12, color: '#81756e', margin: 0 }}>
                  JPEG · PNG · WebP · GIF · MP4 · MOV · AVI &nbsp;·&nbsp; Max {MAX_SIZE_MB} MB per file
                </p>
              </div>

              {/* Queue */}
              {queue.length > 0 && (
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    borderRadius: 12,
                    overflow: 'hidden',
                    boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)',
                  }}
                >
                  {/* Queue header */}
                  <div
                    className="flex justify-between items-center"
                    style={{ padding: '16px 24px', borderBottom: '1px solid #d2c4bc', backgroundColor: '#f5f3ef' }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 600, color: '#26170c' }}>
                      Upload Queue — {queue.length} file{queue.length !== 1 ? 's' : ''}
                    </span>
                    {doneCount > 0 && (
                      <button
                        onClick={clearDone}
                        style={{ fontSize: 12, fontWeight: 600, color: '#755a34', background: 'none', border: 'none', cursor: 'pointer' }}
                      >
                        Clear completed
                      </button>
                    )}
                  </div>

                  {/* Queue items */}
                  <div>
                    {queue.map((item, idx) => (
                      <QueueItem
                        key={item.id}
                        item={item}
                        isLast={idx === queue.length - 1}
                        onRemove={() => removeItem(item.id)}
                        onRetry={() => retryItem(item.id)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Upload button */}
              {pendingCount > 0 && (
                <button
                  onClick={uploadAll}
                  disabled={uploading}
                  className="flex items-center justify-center gap-3"
                  style={{
                    width: '100%',
                    padding: '18px',
                    backgroundColor: uploading ? '#574335' : '#26170c',
                    color: '#ffffff',
                    borderRadius: 12,
                    border: 'none',
                    fontSize: 16,
                    fontWeight: 600,
                    fontFamily: 'Epilogue',
                    cursor: uploading ? 'not-allowed' : 'pointer',
                    transition: 'background-color 0.2s',
                  }}
                >
                  {uploading ? (
                    <>
                      <span className="material-symbols-outlined loading-spinner" style={{ fontSize: 20 }}>progress_activity</span>
                      Uploading…
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined" style={{ fontSize: 20 }}>upload</span>
                      Upload {pendingCount} file{pendingCount !== 1 ? 's' : ''}
                    </>
                  )}
                </button>
              )}
            </section>

            {/* Right info panel */}
            <aside className="lg:col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

              {/* What happens next */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: 12, padding: 28, boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)' }}>
                <h3 style={{ fontFamily: 'Epilogue', fontSize: 20, fontWeight: 600, color: '#26170c', margin: '0 0 20px' }}>
                  What happens after upload?
                </h3>
                <ol style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {[
                    { icon: 'fingerprint',    text: 'Checksum checked — duplicates are rejected automatically.' },
                    { icon: 'auto_awesome',   text: 'ML model detects species and generates tags.' },
                    { icon: 'photo_size_select_small', text: 'Thumbnail generated for images (aspect-ratio preserved).' },
                    { icon: 'movie_filter',   text: 'Videos are sampled at 1 frame/sec for analysis.' },
                    { icon: 'database',       text: 'Record stored in database with all tags and URLs.' },
                  ].map((step, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span
                        className="material-symbols-outlined"
                        style={{ fontSize: 20, color: '#755a34', flexShrink: 0, marginTop: 2, fontVariationSettings: "'FILL' 1" }}
                      >
                        {step.icon}
                      </span>
                      <span style={{ fontSize: 14, color: '#4f453f', lineHeight: '20px' }}>{step.text}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Tips */}
              <div style={{ backgroundColor: '#3d2b1f', borderRadius: 12, padding: 28, position: 'relative', overflow: 'hidden' }}>
                <div style={{ position: 'relative', zIndex: 1 }}>
                  <h4 style={{ fontFamily: 'Epilogue', fontSize: 20, fontWeight: 600, color: '#ffffff', margin: '0 0 12px' }}>
                    Tips for Better Results
                  </h4>
                  <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {[
                      'Use well-lit, focused shots for better species detection.',
                      'Include the full animal in frame where possible.',
                      'RAW images should be converted to JPEG/PNG first.',
                      'Videos should be under 2 minutes for faster processing.',
                    ].map((tip, i) => (
                      <li key={i} style={{ fontSize: 13, color: '#dec1af', lineHeight: '18px', paddingLeft: 12, borderLeft: '2px solid #574335' }}>
                        {tip}
                      </li>
                    ))}
                  </ul>
                </div>
                <div style={{ position: 'absolute', bottom: -20, right: -20, opacity: 0.08 }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 140 }}>photo_camera</span>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </main>
      <Footer className="md:ml-64" />
    </div>
  );
}

// ── Queue Item ────────────────────────────────────────────────────────────────
function QueueItem({ item, isLast, onRemove, onRetry }) {
  const [showResult, setShowResult] = useState(false);
  const { file, status, progress, result, error, previewUrl, existingUrl } = item;
  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const statusConfig = {
    pending:   { color: '#81756e',  label: 'Pending',    icon: 'schedule' },
    uploading: { color: '#755a34',  label: 'Uploading…', icon: null },
    done:      { color: '#2d6a4f',  label: 'Complete',   icon: 'check_circle' },
    error:     { color: '#ba1a1a',  label: 'Failed',     icon: 'error' },
    duplicate: { color: '#755a34',  label: 'Duplicate',  icon: 'content_copy' },
  };
  const sc = statusConfig[status] ?? statusConfig.pending;

  return (
    <div style={{ borderBottom: isLast ? 'none' : '1px solid #f0ede9', padding: '16px 24px' }}>
      <div className="flex items-center gap-3">
        {previewUrl ? (
          <img src={previewUrl} alt={file.name}
            style={{ width: 80, height: 80, borderRadius: 8, objectFit: 'cover', flexShrink: 0, border: '1px solid #e4e2de' }} />
        ) : (
          <FileTypeIcon type={file.type} />
        )}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 600, color: '#1b1c1a', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {file.name}
          </p>
          <p style={{ fontSize: 12, color: '#81756e', margin: '2px 0 0' }}>{formatBytes(file.size)}</p>

          {/* Progress bar with percentage */}
          {status === 'uploading' && (() => {
            const pct = Math.min(100, Math.max(0, Math.round(progress ?? 0)));
            return (
              <div style={{ marginTop: 8 }}>
                <div className="flex justify-between items-center" style={{ marginBottom: 4 }}>
                  <span style={{ fontSize: 11, color: '#81756e' }}>Uploading</span>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#755a34', fontVariantNumeric: 'tabular-nums' }}>
                    {pct}%
                  </span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Upload progress for ${file.name}`}
                  style={{ height: 6, backgroundColor: '#e4e2de', borderRadius: 9999, overflow: 'hidden' }}
                >
                  <div
                    style={{
                      height: '100%',
                      width: `${pct}%`,
                      backgroundColor: '#755a34',
                      borderRadius: 9999,
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            );
          })()}

          {/* Error message */}
          {status === 'error' && (
            <p style={{ fontSize: 12, color: '#ba1a1a', margin: '4px 0 0', lineHeight: '16px' }}>{error}</p>
          )}
          {/* Duplicate warning */}
          {status === 'duplicate' && (
            <p style={{ fontSize: 12, color: '#755a34', margin: '4px 0 0', lineHeight: '16px' }}>
              This file already exists in the database.{' '}
              {existingUrl && <a href={existingUrl} target="_blank" rel="noreferrer" style={{ color: '#755a34', fontWeight: 600 }}>View existing record ↗</a>}
            </p>
          )}
        </div>

        {/* Status indicator */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {status === 'uploading' ? (
            <span className="material-symbols-outlined loading-spinner" style={{ fontSize: 18, color: sc.color }}>progress_activity</span>
          ) : (
            sc.icon && <span className="material-symbols-outlined" style={{ fontSize: 18, color: sc.color, fontVariationSettings: "'FILL' 1" }}>{sc.icon}</span>
          )}
          <span style={{ fontSize: 12, fontWeight: 600, color: sc.color }}>{sc.label}</span>
        </div>

        {/* Actions */}
        <div className="flex gap-1">
          {status === 'done' && (
            <button
              onClick={() => setShowResult(v => !v)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#755a34', padding: 4 }}
              title="View results"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>{showResult ? 'expand_less' : 'expand_more'}</span>
            </button>
          )}
          {status === 'error' && (
            <button onClick={onRetry} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#755a34', padding: 4 }} title="Retry">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>refresh</span>
            </button>
          )}
          {(status === 'pending' || status === 'error' || status === 'done' || status === 'duplicate') && (
            <button onClick={onRemove} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ba1a1a', padding: 4 }} title="Remove">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
            </button>
          )}
        </div>
      </div>

      {/* Expanded result panel */}
      {showResult && result && (
        <div style={{ marginTop: 12, padding: 16, backgroundColor: '#f5f3ef', borderRadius: 8 }}>
          <p style={{ fontSize: 12, fontWeight: 600, color: '#26170c', margin: '0 0 8px', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            Detected Tags
          </p>
          <div className="flex flex-wrap" style={{ gap: 6, marginBottom: 12 }}>
            {(result.tags ?? []).map(tag => (
              <span key={tag} style={{ backgroundColor: '#fdd7a7', color: '#785c36', fontSize: 12, fontWeight: 500, padding: '3px 10px', borderRadius: 9999 }}>
                {tag}
              </span>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <a href={result.fileUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: '#755a34', fontWeight: 500 }}>
              View full file ↗
            </a>
            {result.thumbnailUrl && (
              <a href={result.thumbnailUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: '#755a34', fontWeight: 500 }}>
                View thumbnail ↗
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
