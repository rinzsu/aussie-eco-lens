/**
 * ResultsPage.jsx
 *
 * Displays search results. Supports:
 *  ✓ Delete files with confirmation + toast feedback
 *  ✓ View full-size image in lightbox modal
 *  ✓ Empty state when no results
 *  ✓ Results passed via router state (from SearchPage)
 *  ✓ Bulk delete selected items
 */
import { useState } from 'react';
import { useLocation, Link } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import { useToast } from '../components/Toast';
import { tagService } from '../services/api';

// Fallback demo observations shown when navigating directly (no search state)
const DEMO_OBSERVATIONS = [
  { id: '1', name: 'Red Kangaroo',       sci: 'Macropus rufus',             tags: ['Marsupial', 'Outback'],   img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBlXuOSRj5TotWyzZ9Geqr11eCOgTxHy80vJmnYOrig4zOXEKDs37V7K0FPY6BD6TvvjeilGINoQ1tYNhtWvBD4EDjgKJnDDrJ-pgShf1U8jCTvLJcrbHz-lPpwzFUOaTXglQZiMsKamt1Dz1MQH7Y2usUvF5uQ1E2DSnWzDJjAJMXXsedk-5rEiAjyfyiuN-eAmVvhBYUE6dANB1LHf5BCuiWWvhK855W8TM4lx8Xjz9qw5idJg_IWLaQb-onlTI3l9RMnNzprjcc', thumbnailUrl: null, fileUrl: '#', priority: true },
  { id: '2', name: 'Koala',              sci: 'Phascolarctos cinereus',      tags: ['Vulnerable', 'Bushland'], img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuD1umBjyzt5_ra6ivq5TPPLVnrUqcyn4Ss8cf1vZle2F6KxhDpshMiGZkrFfLnPL2mi_5RfYtub1kDmSc0xB8yYrh9Hu7uJJk1x__vtG2ld6mtP1bNuaxMi5FEk7rFob08iMsG77Ajks9q2s4fhJuNVMlExB9ZTBKUkA01yLpg-JGjIEqVEeyTiPl04qmnZlKXlexS8by6hI02eVPnmzRYBeXZmpKWaY5lwd55neaeoOIj6GtkS8JkCj_5f9MiwAbKbU8AczH8OjJU', thumbnailUrl: null, fileUrl: '#' },
  { id: '3', name: 'Rainbow Lorikeet',   sci: 'Trichoglossus moluccanus',    tags: ['Psittaculid', 'Coastal'], img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDd1mwBp0S5Ss0uqlxBox1f6R70Vgf3wDFyx_cQzOd9AqbKLoAnhq1pMnERnLKDSJ8E07OenuZKqrrooDePIb8UGuXSRBw6L-KUv4vdzGCEG6VklUp588WswsaR9H0iTH10RJAqseL1UanEVyuR5CecNTe-a45w15H9-Amp2mx3Yr9Ou4womu509J1yPFuVnKWPJkp7ZulsAn2t-nmOx3LfWRWU21Of9E2rS89MGjHERwyrScu3Ifyo0XjPEk1KpD-lkm1JtUW6zTI', thumbnailUrl: null, fileUrl: '#' },
  { id: '4', name: 'Thorny Devil',       sci: 'Moloch horridus',             tags: ['Reptile', 'Desert'],      img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuBrzP7nCVbh5V6mvC3tznE96BDbPcn6xokVYfQT3BWL-z6bCVEYu3nuptvw1kJj2JVC-ONIi4l7TYbtWezNFjAzUZnFUdSRum_JgzMVgXburwGULAMrS-vYC1AbuMPlleMYC6UCCrDJO3IlrEEtkC4FICac09ZxRQ477ZkgvoXrByP8EPvNFSKTj0LQZVGRX7Q2Q0Fhqj_79UcQKgAxXyNTfho3uf4xOBuJkF7IcPHgj-TP5MhxjuNaY0nR4LcySuEOyBziFysRcUk', thumbnailUrl: null, fileUrl: '#' },
  { id: '5', name: 'Platypus',           sci: 'Ornithorhynchus anatinus',    tags: ['Monotreme', 'Aquatic'],   img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAOnQtjcGQ9nUHU_SgHjOV3RH-Yxn1jjM6auIMbe7-NPMw9HY_zyMYD3ZG3lmdpaEChJBBydm1uJ721jY1xBwahAsbPMJx39PW7S8DRHbPLWT5gFiCRhBpvt5tu4C5DzGSoI2-oTlDnOeRpUE1Dn1dT4VQWeVd6ELLVDG3ddYIQqsM52tq1KAgPlyrg70GOqjK-T6LtoKmimYjA7yw1q6gL9JmS-geTevRwnb2kPBqi3cnbm5aovZPKCH2Jw-Psz6ITxFoZS0ssEXI', thumbnailUrl: null, fileUrl: '#' },
];

export default function ResultsPage() {
  const location   = useLocation();
  const { toast }  = useToast();

  const { results: routeResults, query, mode } = location.state ?? {};

  // Build initial observation list from route state or demo
  const buildObs = () => {
    if (Array.isArray(routeResults)) {
      return routeResults.map((r, i) => ({
        id: String(i),
        name: r.name ?? r.filename ?? `Result ${i + 1}`,
        sci: r.sci ?? '',
        tags: r.tags
          ? (Array.isArray(r.tags) ? r.tags : Object.keys(r.tags))
          : [],
        img: r.thumbnailUrl ?? r.fileUrl,
        thumbnailUrl: r.thumbnailUrl ?? null,
        fileUrl: r.fileUrl ?? '#',
        isVideo: r.type === 'video' || (r.fileType ?? '').startsWith('video/'),
      }));
    }
    return DEMO_OBSERVATIONS;
  };

  const [observations, setObservations] = useState(buildObs);
  const [selected,   setSelected]       = useState({});
  const [lightbox,   setLightbox]       = useState(null);  // { img, name }
  const [deleting,   setDeleting]       = useState(false);

  const selectedIds   = Object.keys(selected).filter(k => selected[k]);
  const selectedCount = selectedIds.length;

  const toggleSelect = (id) => setSelected(p => ({ ...p, [id]: !p[id] }));
  const toggleAll    = (checked) => {
    const next = {};
    observations.forEach(o => { next[o.id] = checked; });
    setSelected(next);
  };

  // ── Delete single file ───────────────────────────────────────────────────
  const handleDelete = async (obs) => {
    if (!window.confirm(`Delete "${obs.name}"? This cannot be undone.`)) return;
    setDeleting(true);
    const tid = toast.loading(`Deleting "${obs.name}"…`);
    const result = await tagService.deleteFiles([obs.fileUrl]);
    setDeleting(false);
    if (result.success) {
      setObservations(prev => prev.filter(o => o.id !== obs.id));
      setSelected(p => { const n = { ...p }; delete n[obs.id]; return n; });
      toast.update(tid, 'success', `"${obs.name}" deleted successfully.`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Delete failed. Please try again.');
    }
  };

  // ── Bulk delete ──────────────────────────────────────────────────────────
  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${selectedCount} selected file${selectedCount > 1 ? 's' : ''}? This cannot be undone.`)) return;
    setDeleting(true);
    const tid = toast.loading(`Deleting ${selectedCount} files…`);
    const urls = observations.filter(o => selected[o.id]).map(o => o.fileUrl);
    const result = await tagService.deleteFiles(urls);
    setDeleting(false);
    if (result.success) {
      setObservations(prev => prev.filter(o => !selected[o.id]));
      setSelected({});
      toast.update(tid, 'success', `${selectedCount} file${selectedCount > 1 ? 's' : ''} deleted.`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Bulk delete failed.');
    }
  };

  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className="md:ml-64">
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '32px 16px' }} className="md:px-16">

          {/* Header */}
          <header style={{ marginBottom: 48 }}>
            <div className="flex justify-between items-end flex-wrap gap-4">
              <div>
                <nav style={{ display: 'flex', gap: 8, marginBottom: 8, opacity: 0.6 }}>
                  <Link to="/" style={{ fontSize: 12, fontWeight: 600, color: '#4f453f', textDecoration: 'none' }}>Search</Link>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#4f453f' }}>/</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#4f453f' }}>Results</span>
                </nav>
                <h2 style={{ fontFamily: 'Epilogue', fontSize: 32, fontWeight: 600, color: '#26170c', margin: '0 0 8px' }}>
                  Wildlife Observations
                </h2>
                <p style={{ fontSize: 16, color: '#4f453f', margin: 0, maxWidth: 600 }}>
                  {query ? `Showing results for: "${query}"${mode ? ` (${mode} search)` : ''}` : 'Showing all recent observations.'}
                  {' '}<span style={{ fontWeight: 600 }}>{observations.length} records.</span>
                </p>
              </div>
              <div className="flex gap-3 items-center">
                {observations.length > 0 && (
                  <label className="flex items-center gap-2" style={{ fontSize: 13, fontWeight: 500, color: '#4f453f', cursor: 'pointer' }}>
                    <input type="checkbox"
                      checked={selectedCount === observations.length && observations.length > 0}
                      onChange={e => toggleAll(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    Select all
                  </label>
                )}
                {selectedCount > 0 && (
                  <button onClick={handleBulkDelete} disabled={deleting}
                    className="flex items-center gap-2"
                    style={{ padding: '8px 16px', backgroundColor: '#ffdad6', color: '#93000a', borderRadius: 8, border: 'none', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>delete_sweep</span>
                    Delete {selectedCount}
                  </button>
                )}
              </div>
            </div>
          </header>

          {/* Results */}
          {observations.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '80px 0', color: '#81756e' }}>
              <span className="material-symbols-outlined" style={{ fontSize: 64, display: 'block', marginBottom: 16 }}>search_off</span>
              <h3 style={{ fontFamily: 'Epilogue', fontSize: 24, fontWeight: 600, color: '#26170c', margin: '0 0 8px' }}>No results found</h3>
              <p style={{ fontSize: 16, margin: '0 0 24px' }}>Try a different search query or upload new observations.</p>
              <Link to="/"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 24px', backgroundColor: '#26170c', color: '#ffffff', borderRadius: 8, textDecoration: 'none', fontSize: 14, fontWeight: 500 }}>
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>arrow_back</span>
                Back to Search
              </Link>
            </div>
          ) : (() => {
            const imageObs = observations.filter(o => !o.isVideo);
            const videoObs  = observations.filter(o => o.isVideo);
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 48 }}>

                {/* Image thumbnail grid */}
                {imageObs.length > 0 && (
                  <section>
                    <h3 style={{ fontFamily: 'Epilogue', fontSize: 20, fontWeight: 600, color: '#26170c', margin: '0 0 20px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 20, fontVariationSettings: "'FILL' 1" }}>image</span>
                      Images ({imageObs.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3" style={{ gap: 24 }}>
                      {imageObs.map(obs => (
                        <ObservationCard
                          key={obs.id}
                          obs={obs}
                          selected={!!selected[obs.id]}
                          onSelect={() => toggleSelect(obs.id)}
                          onDelete={() => handleDelete(obs)}
                          onViewFull={() => setLightbox({ img: obs.fileUrl ?? obs.img, name: obs.name })}
                          deleting={deleting}
                        />
                      ))}

                      {/* Upload CTA — only shown in image grid */}
                      <Link to="/upload"
                        className="flex flex-col items-center justify-center"
                        style={{ border: '2px dashed #d2c4bc', borderRadius: 12, minHeight: 380, padding: 32, color: '#4f453f', opacity: 0.65, textDecoration: 'none', transition: 'all 0.2s' }}
                        onMouseEnter={e => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.backgroundColor = '#efeeea'; }}
                        onMouseLeave={e => { e.currentTarget.style.opacity = '0.65'; e.currentTarget.style.backgroundColor = 'transparent'; }}
                      >
                        <span className="material-symbols-outlined" style={{ fontSize: 40, marginBottom: 12 }}>add_photo_alternate</span>
                        <span style={{ fontSize: 14, fontWeight: 600 }}>Upload New Observation</span>
                      </Link>
                    </div>
                  </section>
                )}

                {/* Video URL list */}
                {videoObs.length > 0 && (
                  <section>
                    <h3 style={{ fontFamily: 'Epilogue', fontSize: 20, fontWeight: 600, color: '#26170c', margin: '0 0 20px', display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 20, fontVariationSettings: "'FILL' 1" }}>movie</span>
                      Videos ({videoObs.length})
                    </h3>
                    <div style={{ backgroundColor: '#ffffff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)' }}>
                      {videoObs.map((obs, idx) => (
                        <VideoRow
                          key={obs.id}
                          obs={obs}
                          isLast={idx === videoObs.length - 1}
                          selected={!!selected[obs.id]}
                          onSelect={() => toggleSelect(obs.id)}
                          onDelete={() => handleDelete(obs)}
                          deleting={deleting}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* If only videos (no images), still show upload CTA */}
                {imageObs.length === 0 && videoObs.length > 0 && (
                  <Link to="/upload"
                    className="flex items-center justify-center gap-3"
                    style={{ border: '2px dashed #d2c4bc', borderRadius: 12, padding: '24px 32px', color: '#4f453f', opacity: 0.65, textDecoration: 'none', transition: 'all 0.2s' }}
                    onMouseEnter={e => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.backgroundColor = '#efeeea'; }}
                    onMouseLeave={e => { e.currentTarget.style.opacity = '0.65'; e.currentTarget.style.backgroundColor = 'transparent'; }}
                  >
                    <span className="material-symbols-outlined" style={{ fontSize: 28 }}>add_photo_alternate</span>
                    <span style={{ fontSize: 14, fontWeight: 600 }}>Upload New Observation</span>
                  </Link>
                )}
              </div>
            );
          })()}
        </div>
      </main>

      {/* Lightbox */}
      {lightbox && (
        <div onClick={() => setLightbox(null)}
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.85)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div onClick={e => e.stopPropagation()} style={{ position: 'relative', maxWidth: '90vw', maxHeight: '90vh' }}>
            <img src={lightbox.img} alt={lightbox.name} style={{ maxWidth: '100%', maxHeight: '85vh', borderRadius: 8, objectFit: 'contain' }} />
            <button onClick={() => setLightbox(null)}
              style={{ position: 'absolute', top: -14, right: -14, width: 32, height: 32, borderRadius: '50%', backgroundColor: '#ffffff', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
            </button>
          </div>
        </div>
      )}

      <Footer className="md:ml-64" />
    </div>
  );
}

function VideoRow({ obs, isLast, selected, onSelect, onDelete, deleting }) {
  return (
    <div style={{ borderBottom: isLast ? 'none' : '1px solid #f0ede9', padding: '16px 24px', backgroundColor: selected ? '#fdf9f5' : 'transparent', transition: 'background-color 0.1s' }}>
      <div className="flex items-center gap-4">
        {/* Checkbox */}
        <input type="checkbox" checked={selected} onChange={onSelect}
          style={{ width: 18, height: 18, accentColor: '#755a34', cursor: 'pointer', flexShrink: 0 }} />

        {/* Icon */}
        <span className="material-symbols-outlined" style={{ fontSize: 32, color: '#755a34', fontVariationSettings: "'FILL' 1", flexShrink: 0 }}>movie</span>

        {/* Info */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 600, color: '#26170c', margin: '0 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {obs.name}
          </p>
          {obs.tags.length > 0 && (
            <div className="flex flex-wrap" style={{ gap: 4, marginBottom: 6 }}>
              {obs.tags.map(tag => (
                <span key={tag} style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 9999, backgroundColor: '#efeeea', color: '#4f453f' }}>{tag}</span>
              ))}
            </div>
          )}
          <a href={obs.fileUrl} target="_blank" rel="noreferrer"
            style={{ fontSize: 12, color: '#755a34', fontWeight: 500, wordBreak: 'break-all', textDecoration: 'none' }}
            onMouseEnter={e => { e.currentTarget.style.textDecoration = 'underline'; }}
            onMouseLeave={e => { e.currentTarget.style.textDecoration = 'none'; }}>
            {obs.fileUrl}
          </a>
        </div>

        {/* Delete */}
        <button onClick={onDelete} disabled={deleting}
          className="flex items-center gap-1"
          style={{ padding: '8px 14px', backgroundColor: '#ffdad6', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 600, color: '#93000a', cursor: deleting ? 'not-allowed' : 'pointer', flexShrink: 0 }}>
          <span className="material-symbols-outlined" style={{ fontSize: 14 }}>delete</span>
          Delete
        </button>
      </div>
    </div>
  );
}

function ObservationCard({ obs, selected, onSelect, onDelete, onViewFull, deleting }) {
  return (
    <div style={{ backgroundColor: '#ffffff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)', position: 'relative', border: selected ? '2px solid #755a34' : '2px solid transparent', transition: 'border-color 0.15s' }}>
      {/* Select checkbox */}
      <label style={{ position: 'absolute', top: 12, left: 12, zIndex: 2, cursor: 'pointer' }}>
        <input type="checkbox" checked={selected} onChange={onSelect}
          style={{ width: 18, height: 18, accentColor: '#755a34', cursor: 'pointer' }} />
      </label>

      {/* Image */}
      <div style={{ height: 200, overflow: 'hidden', backgroundColor: '#efeeea', cursor: 'pointer' }} onClick={onViewFull}>
        {obs.img ? (
          <img src={obs.img} alt={obs.name} style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.3s' }}
            onMouseEnter={e => { e.target.style.transform = 'scale(1.04)'; }}
            onMouseLeave={e => { e.target.style.transform = 'scale(1)'; }} />
        ) : (
          <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span className="material-symbols-outlined" style={{ fontSize: 48, color: '#d2c4bc' }}>image</span>
          </div>
        )}
      </div>

      {/* Info */}
      <div style={{ padding: '16px 20px 20px' }}>
        <h3 style={{ fontFamily: 'Epilogue', fontSize: 18, fontWeight: 600, color: '#26170c', margin: '0 0 2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{obs.name}</h3>
        {obs.sci && <p style={{ fontSize: 13, fontStyle: 'italic', color: '#81756e', margin: '0 0 10px' }}>{obs.sci}</p>}

        <div className="flex flex-wrap" style={{ gap: 6, marginBottom: 16 }}>
          {obs.tags.map(tag => (
            <span key={tag} style={{ fontSize: 11, fontWeight: 600, padding: '3px 8px', borderRadius: 9999, backgroundColor: '#efeeea', color: '#4f453f' }}>{tag}</span>
          ))}
        </div>

        <div className="flex gap-2">
          <button onClick={onViewFull}
            className="flex items-center gap-1"
            style={{ flex: 1, padding: '8px 0', backgroundColor: '#f5f3ef', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 600, color: '#4f453f', cursor: 'pointer' }}>
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>open_in_full</span>
            View
          </button>
          <button onClick={onDelete} disabled={deleting}
            className="flex items-center gap-1"
            style={{ flex: 1, padding: '8px 0', backgroundColor: '#ffdad6', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 600, color: '#93000a', cursor: deleting ? 'not-allowed' : 'pointer' }}>
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>delete</span>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
