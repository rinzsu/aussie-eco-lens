/**
 * SearchPage.jsx
 *
 * Supports all 4 query modes from assignment spec:
 *  1. Tag search with counts  {"koala": 3, "wombat": 2}
 *  2. Species search  {"dingo"}
 *  3. Thumbnail URL lookup
 *  4. Upload a file for query-only identification (not stored in DB)
 */
import { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import { useToast } from '../components/Toast';
import { queryService } from '../services/api';

const SEARCH_MODES = [
  { id: 'tags',      icon: 'sell',         label: 'Tags + Counts',   placeholder: 'e.g. koala:3, wombat:2' },
  { id: 'species',   icon: 'pets',         label: 'Species Name',    placeholder: 'e.g. dingo' },
  { id: 'thumbnail', icon: 'link',         label: 'Thumbnail URL',   placeholder: 'https://…/thumbnails/photo.jpg' },
  { id: 'file',      icon: 'file_upload',  label: 'Upload to Search', placeholder: '' },
];

const speciesShortcuts = [
  { name: 'Macropus',       sub: 'Eastern Grey Kangaroo', img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAU9g9SyqDIl_Ft_N6rFCCOz3O7POjDx8xAZ5DflxDJCexSGcNNFmjBB8xMd7sw2CB6u7YJhsOQqcwXviApnOBYJsVgYC1rhvVnY58anMM-Hm_m1BsYhJ9ED2P7tbyLv1ArhZ4bTHR7s3frR6CRiy8g3NzB4Q850ts8S6BdTqc4UaK_YS4w7Dfso6VtmLhDEsnolVDfYweoUcogmLWU6jy8aYIVdJvL0wEoCyad84aL8lXE8FU-mLhzMH99zcRPY6WuTkktbuyllnQ' },
  { name: 'Dromaius',       sub: 'Australian Emu',         img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDTvux8Km14NPNII1TB3Hv7JsAxk3laKUiUT4WMPTUQO6JOXC4KnGKggpI00FM47W6kOTbx5edeFSN0_-CLJu8K3UGFfo6kawIeFPYHyW7KxLbUoQ_qy_VS1-wwRJenoPRtiuqTQIECiqwcqSzvhC5QrQi__gTAaa-AGljl8ZHnugLbCiNfHOf30-I6eiWgKAI1cyPpxQGiHwzSDjNI1HgfoyfOzF3WmCpGnMNDvoFbiUbHedhsa6A1Ng5qVVzftPT8Wb_z17v-aEM' },
  { name: 'Ornithorhynchus', sub: 'Duck-billed Platypus', img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuB7x5O37KW3oWLPmN20JsP7BgIzybq6-K-01l5XqgLx3u6x8so7VYCehjPmwYnbpI5TcUVaLHzqSP_mFnOTsKb7b9sN6kRyOwDesp8C-5FK31Fi9bp1AKOuQWtfEG9dZl28UiOIDXFRm2dgAIKQRRFu2iwj0WYZA0UEDnPnj9eD2uu0LLH0YXO9siTSGo-q9W2r_uMAKmeZgXsPy5kAFK2w6lAYM_BvdBrzEFHrIqIoYid15RuHSBIgMVwV-mi_W-b6EE6erhitpg0' },
];

const recentFinds = [
  { name: 'Phascolarctos cinereus', loc: 'Blue Mountains, NSW', status: 'VALIDATED', img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDL3D4fHdwaX_qJLSvM9h1JryQMVNXBYyNKp7ML8uGdKwsmu1oDVzguIG1A2M5LgSJSCCn-PcFpV4vezy8hwGHMQ-7FuNl4RDKqMfWH8i9eEpvLEoVATgT2Itm0FmuQxjgToOEUz4nLNc5cjLE2U2qorT1r2-UD7V_9R_3cUbjQevEFE925CUJWEz93ewzr3D-Ho61TzjlJAon8yHEUIXFZq5XOzckoL2lXBzjTGFI8tMXNuA81X883jbsvXpT8qBBjzjmBm9EEINM' },
  { name: 'Setonix brachyurus',     loc: 'Rottnest Island, WA', status: 'VALIDATED', img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCOGtPx2aKkK8tJiYOIsKziBke1GQ69H6i5rBzjgOy8W3-3ZMq9LsuLRUScnw3A-JTYoeqkARiXDONMaXEup24gZdy20WAjmFVoJY1-2ANZiUpsKSeXkd1yWzJKjWvlDtjkgsTx980Avn0n0ELhZHmh_BtcaQ-Ik99SlPEwQFRVPHNR2zvQ4ueMYVLh_DSNVZ-yhAtnxzGw9MoRw7txDuTRFakAwzfLLb0_iJkBg52_rk3o0DGYzmrmVmpLkOvkD8S8JOCmTWSWxs4' },
  { name: 'Vombatus ursinus',        loc: 'Wilsons Promontory, VIC', status: 'PENDING', img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuA3ekgCeoyR-ZkU1Wdp8-oUslBZlySR9snIsFvyfTuZXNydkBevRhzeUt1AWILnUwmxy7M061FVEZ1pzj1hPhSSP-GNmp8Flq_zQHnsAwQ6-fIWOYNjronu169hi-ht1cqGbzPxaf-0MDTxW__Qm1stsDZQzWDCb-0C6MP6A4rExit228i-b9lWkxG0623NyOUjbmGCXNv5VwM7Su3bu0zcL_l3j-mMxKQ_yw1BWsCsUYHEqxR8jxx7ROP6khPZ4Z2n25YIUJxf3XY' },
];

/** Parse "koala:3, wombat:2" or "koala, wombat" into { koala:3, wombat:2 } */
function parseTagQuery(raw) {
  const parts = raw.split(',').map(s => s.trim()).filter(Boolean);
  const result = {};
  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx > -1) {
      const tag   = part.slice(0, colonIdx).trim();
      const count = parseInt(part.slice(colonIdx + 1).trim(), 10);
      if (tag) result[tag] = isNaN(count) ? 1 : count;
    } else {
      if (part) result[part] = 1;
    }
  }
  return result;
}

export default function SearchPage() {
  const navigate   = useNavigate();
  const { toast }  = useToast();
  const fileRef    = useRef(null);

  const [mode,       setMode]       = useState('tags');
  const [query,      setQuery]      = useState('');
  const [queryFile,  setQueryFile]  = useState(null);
  const [searching,  setSearching]  = useState(false);
  const [tagRows,    setTagRows]    = useState([{ id: crypto.randomUUID(), species: '', count: 1 }]);

  const addTagRow    = () => setTagRows(p => [...p, { id: crypto.randomUUID(), species: '', count: 1 }]);
  const removeTagRow = (id) => setTagRows(p => p.filter(r => r.id !== id));
  const updateTagRow = (id, field, val) => setTagRows(p => p.map(r => r.id === id ? { ...r, [field]: val } : r));
  const [results,    setResults]    = useState(null);  // null = not yet searched

  const selectedMode = SEARCH_MODES.find(m => m.id === mode);

  const handleSearch = async () => {
    if (mode === 'tags') {
      const hasSpecies = tagRows.some(r => r.species.trim());
      if (!hasSpecies) { toast.error('Enter at least one species name.'); return; }
    } else if (mode !== 'file' && !query.trim()) {
      toast.error('Please enter a search query.');
      return;
    }
    if (mode === 'file' && !queryFile) {
      toast.error('Please select a file to search with.');
      return;
    }

    setSearching(true);
    const tid = toast.loading(mode === 'file' ? 'Running ML identification…' : 'Searching…');

    let result;
    try {
      switch (mode) {
        case 'tags': {
          const tagCounts = {};
          tagRows.forEach(r => { if (r.species.trim()) tagCounts[r.species.trim()] = Math.max(1, r.count || 1); });
          if (Object.keys(tagCounts).length === 0) {
            toast.update(tid, 'error', 'Enter at least one species name.');
            setSearching(false);
            return;
          }
          result = await queryService.searchByTags(tagCounts);
          break;
        }
        case 'species':
          result = await queryService.searchBySpecies(query.trim());
          break;
        case 'thumbnail':
          result = await queryService.searchByThumbnailUrl(query.trim());
          if (result.success && result.data?.fileUrl) {
            toast.update(tid, 'success', 'Full-size image found!');
            setSearching(false);
            window.open(result.data.fileUrl, '_blank');
            return;
          } else if (result.success && !result.data?.fileUrl) {
            toast.update(tid, 'error', 'No matching file found for that thumbnail URL.');
            setSearching(false);
            return;
          }
          break;
        case 'file':
          result = await queryService.searchByFile(queryFile);
          break;
        default:
          result = { success: false, error: 'Unknown search mode.' };
      }

      if (result.success) {
        const count = Array.isArray(result.data) ? result.data.length : (result.data ? 1 : 0);
        toast.update(tid, 'success', `Search complete — ${count} result${count !== 1 ? 's' : ''} found.`);
        setResults(result.data);
        // Navigate to results page, passing data via state
        navigate('/results', {
          state: {
            results: result.data,
            query: mode === 'file' ? (queryFile?.name ?? 'uploaded file') : query,
            mode,
          },
        });
      } else {
        toast.update(tid, 'error', result.error ?? 'Search failed. Please try again.');
      }
    } catch (err) {
      toast.update(tid, 'error', 'An unexpected error occurred. Please try again.');
    } finally {
      setSearching(false);
    }
  };

  const handleKeyDown = (e) => { if (e.key === 'Enter') handleSearch(); };

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (f) {
      setQueryFile(f);
      toast.info(`"${f.name}" selected for visual search.`);
    }
    e.target.value = '';
  };

  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className="md:ml-64">
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '48px 16px' }} className="md:px-16">

          {/* Header */}
          <header style={{ marginBottom: 48, paddingBottom: 32 }}>
            <h2 style={{ fontFamily: 'Epilogue', fontSize: 48, fontWeight: 700, color: '#26170c', margin: '0 0 16px', letterSpacing: '-0.02em' }}>
              Biodiversity Portal
            </h2>
            <p style={{ fontSize: 18, lineHeight: '28px', color: '#4f453f', maxWidth: 672, margin: 0 }}>
              Search the repository by tags, species name, thumbnail URL, or by uploading a field photo for AI visual identification.
            </p>
          </header>

          <div className="grid grid-cols-1 lg:grid-cols-12" style={{ gap: 24 }}>

            {/* Search section */}
            <section className="lg:col-span-8 flex flex-col"
              style={{ backgroundColor: '#ffffff', borderRadius: 12, padding: 32, gap: 28, boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)' }}>

              {/* Mode tabs */}
              <div>
                <p style={{ fontSize: 12, fontWeight: 600, color: '#81756e', marginBottom: 10, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                  Search Mode
                </p>
                <div className="flex flex-wrap" style={{ gap: 8 }}>
                  {SEARCH_MODES.map(m => (
                    <button key={m.id} onClick={() => { setMode(m.id); setQuery(''); setQueryFile(null); }}
                      className="flex items-center gap-2"
                      style={{
                        padding: '8px 16px', borderRadius: 9999, fontSize: 13, fontWeight: 600,
                        border: `1.5px solid ${mode === m.id ? '#26170c' : '#d2c4bc'}`,
                        backgroundColor: mode === m.id ? '#26170c' : 'transparent',
                        color: mode === m.id ? '#ffffff' : '#4f453f',
                        cursor: 'pointer', transition: 'all 0.15s',
                      }}
                    >
                      <span className="material-symbols-outlined" style={{ fontSize: 16 }}>{m.icon}</span>
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search input area */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="flex justify-between items-center">
                  <label style={{ fontSize: 14, fontWeight: 600, color: '#26170c' }}>{selectedMode.label}</label>
                  {searching && (
                    <div className="flex items-center gap-2" style={{ color: '#26170c' }}>
                      <span className="material-symbols-outlined loading-spinner" style={{ fontSize: 18 }}>progress_activity</span>
                      <span style={{ fontSize: 12, fontWeight: 600 }}>Searching…</span>
                    </div>
                  )}
                </div>

                {mode === 'file' ? (
                  <div>
                    <input ref={fileRef} type="file" style={{ display: 'none' }}
                      accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime"
                      onChange={handleFileChange} />
                    <div
                      onClick={() => fileRef.current?.click()}
                      style={{
                        padding: '24px', border: '2px dashed #d2c4bc', borderRadius: 12,
                        backgroundColor: '#f5f3ef', cursor: 'pointer', textAlign: 'center',
                        transition: 'all 0.2s',
                      }}
                      onMouseEnter={e => { e.currentTarget.style.borderColor = '#26170c'; }}
                      onMouseLeave={e => { e.currentTarget.style.borderColor = '#d2c4bc'; }}
                    >
                      {queryFile ? (
                        <div className="flex items-center justify-center gap-3">
                          <span className="material-symbols-outlined" style={{ fontSize: 24, color: '#755a34', fontVariationSettings: "'FILL' 1" }}>insert_drive_file</span>
                          <div style={{ textAlign: 'left' }}>
                            <p style={{ fontSize: 14, fontWeight: 600, color: '#26170c', margin: 0 }}>{queryFile.name}</p>
                            <p style={{ fontSize: 12, color: '#81756e', margin: 0 }}>Click to change file</p>
                          </div>
                          <button onClick={e => { e.stopPropagation(); setQueryFile(null); }}
                            style={{ marginLeft: 8, background: 'none', border: 'none', cursor: 'pointer', color: '#ba1a1a' }}>
                            <span className="material-symbols-outlined" style={{ fontSize: 18 }}>close</span>
                          </button>
                        </div>
                      ) : (
                        <>
                          <span className="material-symbols-outlined" style={{ fontSize: 36, color: '#81756e', fontVariationSettings: "'FILL' 1" }}>file_upload</span>
                          <p style={{ fontSize: 14, fontWeight: 600, color: '#26170c', margin: '8px 0 4px' }}>Click to select a file for visual search</p>
                          <p style={{ fontSize: 12, color: '#81756e', margin: 0 }}>File is used for query only — not stored in database</p>
                        </>
                      )}
                    </div>
                  </div>
                ) : mode === 'tags' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {tagRows.map((row) => (
                      <div key={row.id} className="flex gap-2 items-center">
                        <input type="text" placeholder="Species name (e.g. koala)"
                          value={row.species}
                          onChange={e => updateTagRow(row.id, 'species', e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter') handleSearch(); }}
                          style={{ flex: 2, padding: '12px 14px', fontSize: 14, borderRadius: 8, border: '2px solid #d2c4bc', outline: 'none', boxSizing: 'border-box' }}
                          onFocus={e => { e.target.style.borderColor = '#26170c'; }}
                          onBlur={e => { e.target.style.borderColor = '#d2c4bc'; }}
                        />
                        <input type="number" min={1} placeholder="Min count"
                          value={row.count}
                          onChange={e => updateTagRow(row.id, 'count', parseInt(e.target.value) || 1)}
                          style={{ width: 100, padding: '12px 14px', fontSize: 14, borderRadius: 8, border: '2px solid #d2c4bc', outline: 'none', boxSizing: 'border-box' }}
                          onFocus={e => { e.target.style.borderColor = '#26170c'; }}
                          onBlur={e => { e.target.style.borderColor = '#d2c4bc'; }}
                        />
                        {tagRows.length > 1 && (
                          <button onClick={() => removeTagRow(row.id)}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ba1a1a', padding: 4, flexShrink: 0 }}>
                            <span className="material-symbols-outlined" style={{ fontSize: 20 }}>remove_circle</span>
                          </button>
                        )}
                      </div>
                    ))}
                    <div className="flex justify-between items-center" style={{ marginTop: 4 }}>
                      <button onClick={addTagRow}
                        className="flex items-center gap-1"
                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#755a34', fontSize: 13, fontWeight: 600, padding: 0 }}>
                        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>add_circle</span>
                        Add another tag
                      </button>
                      <button onClick={handleSearch} disabled={searching}
                        className="flex items-center gap-2"
                        style={{ padding: '12px 24px', backgroundColor: searching ? '#574335' : '#26170c', color: '#ffffff', borderRadius: 8, border: 'none', fontSize: 14, fontWeight: 500, cursor: searching ? 'not-allowed' : 'pointer' }}>
                        {searching
                          ? <span className="material-symbols-outlined loading-spinner" style={{ fontSize: 18 }}>progress_activity</span>
                          : <span className="material-symbols-outlined" style={{ fontSize: 18 }}>search</span>}
                        {searching ? 'Searching…' : 'Search'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col md:flex-row" style={{ gap: 12 }}>
                    <div style={{ position: 'relative', flex: 1 }}>
                      <input
                        type="text"
                        placeholder={selectedMode.placeholder}
                        value={query}
                        onChange={e => setQuery(e.target.value)}
                        onKeyDown={handleKeyDown}
                        style={{
                          width: '100%', padding: '16px 48px 16px 16px', fontSize: 16,
                          borderRadius: 8, border: '2px solid #d2c4bc', outline: 'none', boxSizing: 'border-box',
                        }}
                        onFocus={e => { e.target.style.borderColor = '#26170c'; }}
                        onBlur={e => { e.target.style.borderColor = '#d2c4bc'; }}
                      />
                      <span className="material-symbols-outlined"
                        style={{ position: 'absolute', right: 16, top: '50%', transform: 'translateY(-50%)', color: '#81756e', fontSize: 20 }}>
                        search
                      </span>
                    </div>
                    <button onClick={handleSearch} disabled={searching}
                      className="flex items-center justify-center gap-2"
                      style={{
                        padding: '16px 32px', backgroundColor: searching ? '#574335' : '#26170c',
                        color: '#ffffff', borderRadius: 8, border: 'none', fontSize: 14, fontWeight: 500,
                        cursor: searching ? 'not-allowed' : 'pointer', transition: 'opacity 0.2s', whiteSpace: 'nowrap',
                      }}>
                      {searching
                        ? <span className="material-symbols-outlined loading-spinner" style={{ fontSize: 18 }}>progress_activity</span>
                        : <span className="material-symbols-outlined" style={{ fontSize: 18 }}>search</span>}
                      {searching ? 'Searching…' : 'Search'}
                    </button>
                  </div>
                )}

                {/* Mode-specific helper text */}
                <div style={{ padding: '10px 14px', backgroundColor: '#f5f3ef', borderRadius: 8, borderLeft: '3px solid #d2c4bc' }}>
                  {mode === 'tags' && <p style={{ fontSize: 12, color: '#4f453f', margin: 0 }}>Enter tags with optional minimum counts. Example: <code style={{ backgroundColor: '#e4e2de', padding: '1px 4px', borderRadius: 3 }}>koala:3, wombat:2</code> — finds files with ≥3 koalas AND ≥2 wombats.</p>}
                  {mode === 'species' && <p style={{ fontSize: 12, color: '#4f453f', margin: 0 }}>Enter a species name (common or scientific). Returns all files containing at least one match.</p>}
                  {mode === 'thumbnail' && <p style={{ fontSize: 12, color: '#4f453f', margin: 0 }}>Paste a thumbnail URL to retrieve the corresponding full-size image URL.</p>}
                  {mode === 'file' && <p style={{ fontSize: 12, color: '#4f453f', margin: 0 }}>Upload a field photo or video. Small files are sent directly; larger files are temporarily uploaded to S3 for search only (not stored in DB).</p>}
                </div>

                {/* Shortcut suggestions for tags/species */}
                {(mode === 'tags' || mode === 'species') && (
                  <div className="flex flex-wrap items-center" style={{ gap: 8 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#4f453f', marginRight: 4 }}>Quick search:</span>
                    {['koala:2', 'dingo', 'wombat:1, echidna:1'].map(tag => (
                      <button key={tag} onClick={() => setQuery(tag)}
                        style={{ padding: '4px 12px', backgroundColor: '#e4e2de', color: '#4f453f', borderRadius: 9999, fontSize: 12, fontWeight: 600, border: 'none', cursor: 'pointer', transition: 'background-color 0.2s' }}
                        onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#d2c4bc'; }}
                        onMouseLeave={e => { e.currentTarget.style.backgroundColor = '#e4e2de'; }}>
                        {tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* File-mode search button */}
              {mode === 'file' && queryFile && (
                <button onClick={handleSearch} disabled={searching}
                  className="flex items-center justify-center gap-2 w-full"
                  style={{
                    padding: '16px', backgroundColor: searching ? '#574335' : '#26170c',
                    color: '#ffffff', borderRadius: 8, border: 'none', fontSize: 14, fontWeight: 500,
                    cursor: searching ? 'not-allowed' : 'pointer',
                  }}>
                  {searching
                    ? <><span className="material-symbols-outlined loading-spinner" style={{ fontSize: 18 }}>progress_activity</span> Identifying species…</>
                    : <><span className="material-symbols-outlined" style={{ fontSize: 18 }}>image_search</span> Search by this file</>}
                </button>
              )}
            </section>

            {/* Right sidebar */}
            <aside className="lg:col-span-4 flex flex-col" style={{ gap: 24 }}>
              <div style={{ backgroundColor: '#f5f3ef', borderRadius: 12, padding: 28 }}>
                <h3 style={{ fontFamily: 'Epilogue', fontSize: 20, fontWeight: 600, color: '#26170c', margin: '0 0 16px' }}>Species Shortcuts</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {speciesShortcuts.map((s, i) => (
                    <button key={i} onClick={() => { setMode('species'); setQuery(s.name); }}
                      className="flex items-center gap-4"
                      style={{ padding: '10px 12px', borderRadius: 12, border: 'none', backgroundColor: 'transparent', cursor: 'pointer', textAlign: 'left', transition: 'background-color 0.15s' }}
                      onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#eae8e4'; }}
                      onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; }}>
                      <img alt={s.name} src={s.img} style={{ width: 44, height: 44, borderRadius: 9999, objectFit: 'cover', flexShrink: 0 }} />
                      <div style={{ flex: 1 }}>
                        <p style={{ fontSize: 14, fontWeight: 700, color: '#26170c', margin: 0 }}>{s.name}</p>
                        <p style={{ fontSize: 12, fontWeight: 600, color: '#4f453f', margin: 0 }}>{s.sub}</p>
                      </div>
                      <span className="material-symbols-outlined" style={{ color: '#81756e', fontSize: 16 }}>arrow_forward_ios</span>
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ backgroundColor: '#26170c', color: '#ffffff', borderRadius: 12, padding: 28, position: 'relative', overflow: 'hidden' }}>
                <h4 style={{ fontFamily: 'Epilogue', fontSize: 20, fontWeight: 600, margin: '0 0 8px', position: 'relative', zIndex: 1 }}>Metadata Engine</h4>
                <p style={{ fontSize: 14, opacity: 0.8, margin: 0, lineHeight: '20px', position: 'relative', zIndex: 1 }}>
                  GPS, EXIF, and visual data are extracted automatically to maintain scientific rigor.
                </p>
                <div style={{ position: 'absolute', bottom: -16, right: -16, opacity: 0.1 }}>
                  <span className="material-symbols-outlined" style={{ fontSize: 120 }}>database</span>
                </div>
              </div>
            </aside>
          </div>

          {/* Recent Finds */}
          <section style={{ marginTop: 64, paddingTop: 48 }}>
            <div className="flex justify-between items-end" style={{ marginBottom: 32 }}>
              <div>
                <h3 style={{ fontFamily: 'Epilogue', fontSize: 32, fontWeight: 600, color: '#26170c', margin: '0 0 4px' }}>Recent Field Finds</h3>
                <p style={{ fontSize: 16, color: '#4f453f', margin: 0 }}>Validated observations from the last 24 hours.</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3" style={{ gap: 24 }}>
              {recentFinds.map((find, i) => (
                <div key={i} style={{ backgroundColor: '#ffffff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)' }}>
                  <div style={{ height: 180, overflow: 'hidden' }}>
                    <img src={find.img} alt={find.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                  <div style={{ padding: '16px 20px 20px' }}>
                    <h4 style={{ fontFamily: 'Epilogue', fontSize: 16, fontWeight: 600, color: '#26170c', margin: '0 0 2px', fontStyle: 'italic' }}>{find.name}</h4>
                    <p style={{ fontSize: 12, color: '#81756e', margin: '0 0 12px' }}>{find.loc}</p>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 9999, backgroundColor: find.status === 'VALIDATED' ? '#e0e5cc' : '#fdd7a7', color: find.status === 'VALIDATED' ? '#191d0e' : '#785c36', letterSpacing: '0.04em' }}>{find.status}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>
      <Footer className="md:ml-64" />
    </div>
  );
}
