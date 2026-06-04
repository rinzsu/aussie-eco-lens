/**
 * ManageTagsPage.jsx
 *
 * Covers assignment requirements:
 *  ✓ Add tags to individual files
 *  ✓ Remove tags from individual files
 *  ✓ Bulk tagging: select multiple files → enter tag → Add or Remove
 *  ✓ API call with { urls, tags, operation: 1|0 }
 *  ✓ Full feedback: loading, success, error toasts
 */
import { useState, useEffect } from 'react';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import { useToast } from '../components/Toast';
import { tagService } from '../services/api';

const TAG_COLORS = [
  { backgroundColor: '#fdd7a7', color: '#785c36' },
  { backgroundColor: '#e0e5cc', color: '#191d0e' },
  { backgroundColor: '#ffdad6', color: '#93000a' },
  { backgroundColor: '#efeeea', color: '#4f453f' },
];

function randomTagColor() {
  return TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)];
}

function apiFileToRecord(f) {
  return {
    id: f.checksum,
    url: f.fileUrl,
    thumbnailUrl: f.thumbnailUrl ?? '',
    name: f.filename,
    tags: Object.keys(f.tags ?? {}).map(n => ({ n, c: randomTagColor() })),
  };
}

export default function ManageTagsPage() {
  const { toast }    = useToast();
  const [records,    setRecords]    = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [loadError,  setLoadError]  = useState('');
  const [selected,   setSelected]   = useState({});
  const [tagInput,   setTagInput]   = useState('');
  const [operation,  setOperation]  = useState(1);  // 1=add, 0=remove
  const [applying,   setApplying]   = useState(false);
  const [deleting,   setDeleting]   = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    tagService.listFiles().then(result => {
      if (result.success && result.data.length > 0) {
        const loaded = result.data.map(f => ({
          id:   f.id,
          url:  f.fileUrl,
          name: f.filename || f.id,
          tags: Object.entries(f.tags || {}).map(([n]) => ({ n, c: randomTagColor() })),
        }));
        setRecords(loaded);
      }
    });
  }, []);

  // Per-record inline add tag state
  const [inlineInputs, setInlineInputs] = useState({});

  useEffect(() => {
    let cancelled = false;
    tagService.listFiles().then(result => {
      if (cancelled) return;
      setLoading(false);
      if (result.success) {
        setRecords(result.data.map(apiFileToRecord));
      } else {
        setLoadError(result.error ?? 'Failed to load files.');
      }
    });
    return () => { cancelled = true; };
  }, []);

  const selectedCount = Object.values(selected).filter(Boolean).length;

  const toggleSelect = (id)  => setSelected(p => ({ ...p, [id]: !p[id] }));
  const toggleAll    = (checked) => {
    const next = {};
    records.forEach(r => { next[r.id] = checked; });
    setSelected(next);
  };

  // ── Inline: remove single tag from a record ─────────────────────────────
  const removeTag = async (recordId, tagName) => {
    if (!window.confirm(`Remove tag "${tagName}"? This will update the database record.`)) return;
    const record = records.find(r => r.id === recordId);
    if (!record) return;
    const tid = toast.loading(`Removing "${tagName}"…`);
    const result = await tagService.bulkUpdateTags([record.url], [tagName], 0);
    if (result.success) {
      setRecords(prev => prev.map(r =>
        r.id === recordId ? { ...r, tags: r.tags.filter(t => t.n !== tagName) } : r
      ));
      toast.update(tid, 'success', `Tag "${tagName}" removed.`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Failed to remove tag.');
    }
  };

  // ── Inline: add a tag to a single record ────────────────────────────────
  const addInlineTag = async (recordId) => {
    const val = (inlineInputs[recordId] ?? '').trim();
    if (!val) { toast.error('Enter a tag name.'); return; }

    const record = records.find(r => r.id === recordId);
    if (!record) return;

    if (record.tags.some(t => t.n.toLowerCase() === val.toLowerCase())) {
      toast.info(`"${val}" is already on this record.`);
      return;
    }

    const tid = toast.loading(`Adding "${val}"…`);
    const result = await tagService.bulkUpdateTags([record.url], [val], 1);
    if (result.success) {
      setRecords(prev => prev.map(r =>
        r.id === recordId ? { ...r, tags: [...r.tags, { n: val, c: randomTagColor() }] } : r
      ));
      setInlineInputs(p => ({ ...p, [recordId]: '' }));
      toast.update(tid, 'success', `Tag "${val}" added.`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Failed to add tag.');
    }
  };

  // ── Single record delete ────────────────────────────────────────────────
  const deleteSingle = async (record) => {
    if (!window.confirm(`Delete "${record.name}"? This cannot be undone.`)) return;
    setDeletingId(record.id);
    const tid = toast.loading(`Deleting "${record.name}"…`);
    const result = await tagService.deleteFiles([record.url]);
    setDeletingId(null);
    if (result.success) {
      setRecords(prev => prev.filter(r => r.id !== record.id));
      toast.update(tid, 'success', `"${record.name}" deleted.`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Delete failed.');
    }
  };

  // ── Bulk delete ─────────────────────────────────────────────────────────
  const deleteSelected = async () => {
    if (!window.confirm(`Permanently delete ${selectedCount} file${selectedCount > 1 ? 's' : ''} and their thumbnails? This cannot be undone.`)) return;
    setDeleting(true);
    const urls = records.filter(r => selected[r.id]).map(r => r.url);
    const tid = toast.loading(`Deleting ${selectedCount} file${selectedCount > 1 ? 's' : ''}…`);
    const result = await tagService.deleteFiles(urls);
    setDeleting(false);
    if (result.success) {
      setRecords(prev => prev.filter(r => !selected[r.id]));
      setSelected({});
      const count = result.data?.deleted ?? selectedCount;
      toast.update(tid, 'success', `${count} file${count !== 1 ? 's' : ''} deleted.`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Delete failed.');
    }
  };

  // ── Bulk apply ───────────────────────────────────────────────────────────
  const applyBulk = async () => {
    const tags = tagInput.split(',').map(t => t.trim()).filter(Boolean);
    if (tags.length === 0) { toast.error('Enter at least one tag name.'); return; }
    if (selectedCount === 0) { toast.error('Select at least one file first.'); return; }

    setApplying(true);
    const selectedRecords = records.filter(r => selected[r.id]);
    const urls = selectedRecords.map(r => r.url);
    const label = operation === 1 ? 'Adding' : 'Removing';
    const tid = toast.loading(`${label} tag${tags.length > 1 ? 's' : ''} on ${selectedCount} file${selectedCount > 1 ? 's' : ''}…`);

    const result = await tagService.bulkUpdateTags(urls, tags, operation);
    setApplying(false);

    if (result.success) {
      // Update UI
      if (operation === 1) {
        setRecords(prev => prev.map(r => {
          if (!selected[r.id]) return r;
          const newTags = [...r.tags];
          tags.forEach(tag => {
            if (!newTags.some(t => t.n.toLowerCase() === tag.toLowerCase())) {
              newTags.push({ n: tag, c: randomTagColor() });
            }
          });
          return { ...r, tags: newTags };
        }));
      } else {
        setRecords(prev => prev.map(r => {
          if (!selected[r.id]) return r;
          return { ...r, tags: r.tags.filter(t => !tags.some(tag => tag.toLowerCase() === t.n.toLowerCase())) };
        }));
      }
      setTagInput('');
      setSelected({});
      toast.update(tid, 'success',
        `${operation === 1 ? 'Added' : 'Removed'} "${tags.join(', ')}" on ${selectedCount} file${selectedCount > 1 ? 's' : ''}.`
      );
    } else {
      toast.update(tid, 'error', result.error ?? 'Bulk update failed.');
    }
  };

  return (
    <div className="min-h-screen" style={{ paddingBottom: selectedCount > 0 ? 140 : 0 }}>
      <Sidebar />
      <main className="md:ml-64">
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '32px 16px' }} className="md:px-16">

          <header style={{ marginBottom: 48 }}>
            <h2 style={{ fontFamily: 'Epilogue', fontSize: 48, fontWeight: 700, color: '#26170c', margin: '0 0 16px', letterSpacing: '-0.02em' }}>
              Manage Taxonomy Tags
            </h2>
            <p style={{ fontSize: 18, lineHeight: '28px', color: '#4f453f', maxWidth: 600, margin: 0 }}>
              Add or remove tags on individual records, or select multiple files for bulk operations.
            </p>
          </header>

          <section className="grid grid-cols-1 lg:grid-cols-12" style={{ gap: 24, alignItems: 'flex-start' }}>

            {/* File list */}
            <div className="lg:col-span-8" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <div style={{ backgroundColor: '#ffffff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)' }}>

                {/* Table header */}
                <div className="flex justify-between items-center"
                  style={{ padding: '14px 24px', borderBottom: '1px solid #d2c4bc', backgroundColor: '#f5f3ef' }}>
                  <div className="flex items-center gap-4">
                    <input type="checkbox" id="sel-all"
                      checked={selectedCount === records.length && records.length > 0}
                      onChange={e => toggleAll(e.target.checked)}
                      style={{ width: 18, height: 18, cursor: 'pointer' }} />
                    <label htmlFor="sel-all" style={{ fontSize: 14, fontWeight: 500, color: '#26170c', cursor: 'pointer' }}>
                      {selectedCount > 0 ? `${selectedCount} selected` : 'Select All Records'}
                    </label>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#81756e' }}>
                    {records.length} observation{records.length !== 1 ? 's' : ''}
                  </span>
                </div>

                {/* Loading / error states */}
                {loading && (
                  <div style={{ padding: '48px 24px', textAlign: 'center', color: '#81756e' }}>
                    <span className="material-symbols-outlined loading-spinner" style={{ fontSize: 32, display: 'block', marginBottom: 12 }}>progress_activity</span>
                    Loading files…
                  </div>
                )}
                {!loading && loadError && (
                  <div style={{ padding: '48px 24px', textAlign: 'center', color: '#93000a' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 32, display: 'block', marginBottom: 12 }}>error</span>
                    {loadError}
                  </div>
                )}
                {!loading && !loadError && records.length === 0 && (
                  <div style={{ padding: '48px 24px', textAlign: 'center', color: '#81756e' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 32, display: 'block', marginBottom: 12 }}>folder_open</span>
                    No files found. Upload some images first.
                  </div>
                )}

                {/* Records */}
                {records.map((rec, i) => (
                  <div key={rec.id}
                    className="flex items-start"
                    style={{ padding: 22, gap: 20, borderBottom: i < records.length - 1 ? '1px solid #f0ede9' : 'none', backgroundColor: selected[rec.id] ? '#fdf9f5' : 'transparent', transition: 'background-color 0.1s' }}>
                    <input type="checkbox" checked={!!selected[rec.id]} onChange={() => toggleSelect(rec.id)}
                      style={{ marginTop: 4, width: 18, height: 18, cursor: 'pointer', flexShrink: 0, accentColor: '#755a34' }} />

                    {rec.thumbnailUrl ? (
                      <img
                        src={rec.thumbnailUrl}
                        alt={rec.name}
                        style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flexShrink: 0, backgroundColor: '#f0ede9' }}
                        onError={e => {
                          e.currentTarget.style.display = 'none';
                          e.currentTarget.nextSibling.style.display = 'flex';
                        }}
                      />
                    ) : null}
                    <div style={{ width: 56, height: 56, borderRadius: 8, flexShrink: 0, backgroundColor: '#f0ede9', display: rec.thumbnailUrl ? 'none' : 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 24, color: '#d2c4bc' }}>image</span>
                    </div>

                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div className="flex justify-between items-center flex-wrap gap-2">
                        <span style={{ fontSize: 14, fontWeight: 700, color: '#1b1c1a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 260 }}>
                          {rec.name}
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 600, color: '#81756e' }}>ID: {rec.id}</span>
                      </div>

                      {/* Tags */}
                      <div className="flex flex-wrap" style={{ gap: 6 }}>
                        {rec.tags.map(tag => (
                          <span key={tag.n} className="inline-flex items-center gap-1"
                            style={{ padding: '3px 8px', borderRadius: 9999, fontSize: 12, fontWeight: 500, ...tag.c }}>
                            {tag.n}
                            <button
                              onClick={() => removeTag(rec.id, tag.n)}
                              style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, color: 'inherit', display: 'flex', alignItems: 'center' }}
                              title={`Remove "${tag.n}"`}
                              onMouseEnter={e => { e.currentTarget.style.color = '#ba1a1a'; }}
                              onMouseLeave={e => { e.currentTarget.style.color = 'inherit'; }}
                            >
                              <span className="material-symbols-outlined" style={{ fontSize: 13 }}>close</span>
                            </button>
                          </span>
                        ))}
                      </div>

                      {/* Inline add tag */}
                      <div className="flex items-center gap-2">
                        <input
                          value={inlineInputs[rec.id] ?? ''}
                          onChange={e => setInlineInputs(p => ({ ...p, [rec.id]: e.target.value }))}
                          onKeyDown={e => { if (e.key === 'Enter') addInlineTag(rec.id); }}
                          placeholder="Add a tag…"
                          style={{
                            fontSize: 12, padding: '5px 10px', borderRadius: 9999, border: '1px solid #d2c4bc',
                            backgroundColor: '#f5f3ef', outline: 'none', width: 160,
                          }}
                          onFocus={e => { e.target.style.borderColor = '#26170c'; }}
                          onBlur={e => { e.target.style.borderColor = '#d2c4bc'; }}
                        />
                        <button onClick={() => addInlineTag(rec.id)}
                          style={{ fontSize: 12, fontWeight: 600, color: '#755a34', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                          onMouseEnter={e => { e.currentTarget.style.textDecoration = 'underline'; }}
                          onMouseLeave={e => { e.currentTarget.style.textDecoration = 'none'; }}>
                          + Add
                        </button>
                        <button onClick={() => deleteSingle(rec)}
                          disabled={deletingId === rec.id}
                          style={{ fontSize: 12, fontWeight: 600, color: deletingId === rec.id ? '#d2c4bc' : '#ba1a1a', background: 'none', border: 'none', cursor: deletingId === rec.id ? 'not-allowed' : 'pointer', padding: 0, marginLeft: 8 }}
                          onMouseEnter={e => { if (deletingId !== rec.id) e.currentTarget.style.textDecoration = 'underline'; }}
                          onMouseLeave={e => { e.currentTarget.style.textDecoration = 'none'; }}>
                          {deletingId === rec.id ? 'Deleting…' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Right sidebar */}
            <aside className="lg:col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* How to use */}
              <div style={{ backgroundColor: '#ffffff', borderRadius: 12, padding: 28, boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)' }}>
                <h4 style={{ fontSize: 13, fontWeight: 600, color: '#26170c', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 16px' }}>
                  How to Bulk Tag
                </h4>
                <ol style={{ margin: 0, padding: '0 0 0 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {[
                    'Check one or more records.',
                    'Type tag name(s) in the bar below (comma-separated).',
                    'Choose Add or Remove.',
                    'Click Apply.',
                  ].map((step, i) => (
                    <li key={i} style={{ fontSize: 13, color: '#4f453f', lineHeight: '18px' }}>{step}</li>
                  ))}
                </ol>
              </div>

              {/* Scientific accuracy */}
              <div style={{ backgroundColor: '#3d2b1f', borderRadius: 12, padding: 28, position: 'relative', overflow: 'hidden' }}>
                <h3 style={{ fontFamily: 'Epilogue', fontSize: 20, fontWeight: 600, color: '#ffffff', margin: '0 0 12px', position: 'relative', zIndex: 1 }}>
                  Scientific Accuracy
                </h3>
                <p style={{ fontSize: 14, opacity: 0.8, color: '#ffffff', margin: 0, position: 'relative', zIndex: 1, lineHeight: '20px' }}>
                  Bulk updates allow rapid classification. Ensure taxonomy matches AFD standards before applying.
                </p>
                <div style={{ position: 'absolute', bottom: -32, right: -32, opacity: 0.1 }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 160 }}>eco</span>
                </div>
              </div>
            </aside>
          </section>
        </div>
      </main>

      {/* Bulk action bar */}
      {selectedCount > 0 && (
        <div style={{
          position: 'fixed', bottom: 24, left: '50%', transform: 'translateX(-50%)',
          backgroundColor: '#26170c', borderRadius: 16, padding: '14px 20px',
          boxShadow: '0 8px 32px rgba(38,23,12,0.24)', display: 'flex', alignItems: 'center', gap: 16,
          zIndex: 100, minWidth: 440, maxWidth: '90vw',
        }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: '#ffffff', whiteSpace: 'nowrap' }}>
            {selectedCount} file{selectedCount > 1 ? 's' : ''} selected
          </span>

          <input
            value={tagInput}
            onChange={e => setTagInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') applyBulk(); }}
            placeholder="Tag name(s), comma-separated"
            style={{ flex: 1, fontSize: 13, padding: '8px 12px', borderRadius: 9999, border: 'none', outline: 'none', backgroundColor: 'rgba(255,255,255,0.12)', color: '#ffffff', minWidth: 0 }}
          />

          <div className="flex gap-2" style={{ flexShrink: 0 }}>
            <button onClick={() => setOperation(1)}
              style={{ padding: '8px 14px', borderRadius: 9999, border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', backgroundColor: operation === 1 ? '#755a34' : 'rgba(255,255,255,0.12)', color: '#ffffff', transition: 'background-color 0.15s' }}>
              + Add
            </button>
            <button onClick={() => setOperation(0)}
              style={{ padding: '8px 14px', borderRadius: 9999, border: 'none', fontSize: 12, fontWeight: 700, cursor: 'pointer', backgroundColor: operation === 0 ? '#ba1a1a' : 'rgba(255,255,255,0.12)', color: '#ffffff', transition: 'background-color 0.15s' }}>
              − Remove
            </button>
          </div>

          <button onClick={applyBulk} disabled={applying}
            style={{ padding: '8px 20px', borderRadius: 9999, backgroundColor: applying ? '#d2c4bc' : '#ffffff', color: '#26170c', border: 'none', fontSize: 13, fontWeight: 700, cursor: applying ? 'not-allowed' : 'pointer', flexShrink: 0, transition: 'background-color 0.15s' }}>
            {applying ? 'Applying…' : 'Apply'}
          </button>

          <button onClick={deleteSelected} disabled={deleting}
            style={{ padding: '8px 20px', borderRadius: 9999, backgroundColor: deleting ? '#d2c4bc' : '#ba1a1a', color: '#ffffff', border: 'none', fontSize: 13, fontWeight: 700, cursor: deleting ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
            {deleting ? 'Deleting…' : 'Delete'}
          </button>

          <button onClick={() => setSelected({})}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(255,255,255,0.5)', padding: 0, display: 'flex', alignItems: 'center', flexShrink: 0 }}>
            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
          </button>
        </div>
      )}

      <Footer className="md:ml-64" />
    </div>
  );
}
