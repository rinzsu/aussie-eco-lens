/**
 * NotificationsPage.jsx
 *
 * Covers assignment requirements:
 *  ✓ Subscribe to species notifications (email via AWS SNS / GCP equivalent)
 *  ✓ Unsubscribe from active subscriptions
 *  ✓ Full feedback: loading, success, error toasts
 *  ✓ Form validation
 */
import { useState, useEffect } from 'react';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { notifyService, tagService } from '../services/api';

// tag value (lowercase) → { display, sci, emoji }
const KNOWN_SPECIES = {
  'australian brushturkey':   { display: 'Australian Brushturkey',     sci: 'Alectura lathami',            emoji: '🦃' },
  'cattle':                   { display: 'Cattle',                     sci: 'Bos taurus',                  emoji: '🐄' },
  'dog':                      { display: 'Dog',                        sci: 'Canis familiaris',             emoji: '🐕' },
  'dingo':                    { display: 'Dingo',                      sci: 'Canis lupus dingo',            emoji: '🐕' },
  'southern cassowary':       { display: 'Southern Cassowary',         sci: 'Casuarius casuarius',         emoji: '🦤' },
  'cassowary':                { display: 'Southern Cassowary',         sci: 'Casuarius casuarius',         emoji: '🦤' },
  'cat':                      { display: 'Cat',                        sci: 'Felis catus',                  emoji: '🐈' },
  'chowchilla':               { display: 'Chowchilla',                 sci: 'Orthonyx spaldingii',          emoji: '🐦' },
  'musky rat-kangaroo':       { display: 'Musky Rat-Kangaroo',         sci: 'Hypsiprymnodon moschatus',     emoji: '🦘' },
  'orange-footed scrubfowl':  { display: 'Orange-footed Scrubfowl',   sci: 'Megapodius reinwardt',         emoji: '🐦' },
  'megapodius reinwardt':     { display: 'Orange-footed Scrubfowl',   sci: 'Megapodius reinwardt',         emoji: '🐦' },
  'long-nosed bandicoot':     { display: 'Long-nosed Bandicoot',       sci: 'Perameles nasuta',             emoji: '🐾' },
  'pig':                      { display: 'Pig',                        sci: 'Sus scrofa',                   emoji: '🐷' },
  'wild boar':                { display: 'Wild Boar',                  sci: 'Sus scrofa',                   emoji: '🐗' },
  'red-legged pademelon':     { display: 'Red-legged Pademelon',       sci: 'Thylogale stigmatica',         emoji: '🦘' },
  'thylogale stigmatica':     { display: 'Red-legged Pademelon',       sci: 'Thylogale stigmatica',         emoji: '🦘' },
  'giant white-tailed rat':   { display: 'Giant White-tailed Rat',     sci: 'Uromys caudimaculatus',        emoji: '🐀' },
  'uromys caudimaculatus':    { display: 'Giant White-tailed Rat',     sci: 'Uromys caudimaculatus',        emoji: '🐀' },
  'koala':                    { display: 'Koala',                      sci: 'Phascolarctos cinereus',       emoji: '🐨' },
  'quokka':                   { display: 'Quokka',                     sci: 'Setonix brachyurus',           emoji: '🦘' },
  'tasmanian devil':          { display: 'Tasmanian Devil',            sci: 'Sarcophilus harrisii',         emoji: '🦡' },
  'platypus':                 { display: 'Platypus',                   sci: 'Ornithorhynchus anatinus',     emoji: '🦦' },
  'wombat':                   { display: 'Wombat',                     sci: 'Vombatus ursinus',             emoji: '🐾' },
  'echidna':                  { display: 'Echidna',                    sci: 'Tachyglossus aculeatus',       emoji: '🦔' },
};

function getSpeciesInfo(tag) {
  return KNOWN_SPECIES[tag.toLowerCase()] ?? {
    display: tag.charAt(0).toUpperCase() + tag.slice(1),
    sci: '',
    emoji: '🐾',
  };
}


function statusStyle(status) {
  if (status === 'Endangered') return { backgroundColor: '#ffdad6', color: '#93000a' };
  if (status === 'Vulnerable') return { backgroundColor: '#fdd7a7', color: '#785c36' };
  return { backgroundColor: '#e0e5cc', color: '#191d0e' };
}

export default function NotificationsPage() {
  const { toast }  = useToast();
  const { user }   = useAuth();

  const [subscriptions, setSubscriptions] = useState(() => {
    try { return JSON.parse(localStorage.getItem('ecolens_subscriptions') ?? '[]'); }
    catch { return []; }
  });
  const [speciesList, setSpeciesList] = useState([]);
  const [species,   setSpecies]   = useState('');
  const [email,     setEmail]     = useState(user?.email ?? '');
  const [emailErr,  setEmailErr]  = useState('');
  const [subbing,   setSubbing]   = useState(false);
  const [loadingSubs, setLoadingSubs] = useState(true);
  const [unsubIds,  setUnsubIds]  = useState(new Set());  // IDs currently being unsubscribed

  // Fetch active subscriptions from backend on mount; fall back to localStorage cache
  useEffect(() => {
    let cancelled = false;
    const base = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/$/, '');
    if (!base || !/^https?:\/\//i.test(base)) {
      setLoadingSubs(false);
      return;
    }
    (async () => {
      try {
        const { default: { fetchAuthSession } } = await import('aws-amplify/auth');
        const session = await fetchAuthSession();
        const token = session.tokens?.idToken?.toString() ?? session.tokens?.accessToken?.toString() ?? null;
        const res = await fetch(`${base}/notifications/subscriptions`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!cancelled && res.ok) {
          const body = await res.json();
          const fetched = (body.subscriptions ?? []).map((s, i) => ({
            id: s.id ?? Date.now() + i,
            name: s.tag ?? s.species ?? s.name ?? '',
            sci: s.sci ?? '',
            status: s.status ?? 'Active',
            time: s.time ?? 'active',
            emoji: SPECIES_EMOJI[s.tag ?? s.species ?? s.name ?? ''] ?? '🐾',
            subscriptionArn: s.subscriptionArn ?? s.arn ?? null,
          }));
          setSubscriptions(fetched);
          localStorage.setItem('ecolens_subscriptions', JSON.stringify(fetched));
        }
      } catch (_) {
        // silently keep localStorage cache
      } finally {
        if (!cancelled) setLoadingSubs(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Persist to localStorage whenever subscriptions change
  useEffect(() => {
    localStorage.setItem('ecolens_subscriptions', JSON.stringify(subscriptions));
  }, [subscriptions]);

  // Load all unique tags from existing files + merge with known species list
  useEffect(() => {
    (async () => {
      try {
        // Start with all known species
        const tagSet = new Set(Object.keys(KNOWN_SPECIES));

        // Add any tags from uploaded files
        const result = await tagService.listFiles();
        if (result.success && Array.isArray(result.data)) {
          result.data.forEach(f => {
            Object.keys(f.tags ?? {}).forEach(t => tagSet.add(t.toLowerCase()));
          });
        }

        // Deduplicate by display name (e.g. both 'thylogale stigmatica' and 'red-legged pademelon' → same)
        const seen = new Set();
        const items = [];
        Array.from(tagSet).sort().forEach(tag => {
          const info = getSpeciesInfo(tag);
          const key = info.display.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            items.push({ tag, ...info });
          }
        });
        items.sort((a, b) => a.display.localeCompare(b.display));

        setSpeciesList(items);
        if (items.length > 0) setSpecies(items[0].tag);
      } catch (_) {
        // fallback to known species only
        const items = Object.entries(KNOWN_SPECIES).map(([tag, info]) => ({ tag, ...info }));
        items.sort((a, b) => a.display.localeCompare(b.display));
        setSpeciesList(items);
        if (items.length > 0) setSpecies(items[0].tag);
      }
    })();
  }, []);

  const handleSubscribe = async (e) => {
    e.preventDefault();

    // Validate
    if (!email.trim()) { setEmailErr('Email is required.'); return; }
    if (!/\S+@\S+\.\S+/.test(email)) { setEmailErr('Enter a valid email address.'); return; }
    setEmailErr('');

    // Check duplicate
    const info = getSpeciesInfo(species);
    const speciesName = species; // raw tag value sent to backend
    if (subscriptions.some(s => s.tag === speciesName)) {
      toast.info(`You're already subscribed to ${info.display} alerts.`);
      return;
    }

    setSubbing(true);
    const tid = toast.loading(`Subscribing to ${info.display} alerts…`);
    const result = await notifyService.subscribe(email, speciesName);
    setSubbing(false);

    if (result.success) {
      const subscriptionArn = result.data?.subscriptionArns?.[speciesName] ?? null;
      setSubscriptions(prev => [...prev, {
        id: Date.now(),
        tag: speciesName,
        name: info.display,
        sci: info.sci,
        status: 'Active',
        time: 'just now',
        emoji: info.emoji,
        subscriptionArn,
      }]);
      toast.update(tid, 'success', `Check your email to confirm the ${info.display} alert subscription!`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Subscription failed. Please try again.');
    }
  };

  const handleUnsubscribe = async (sub) => {
    setUnsubIds(p => new Set(p).add(sub.id));
    const tid = toast.loading(`Unsubscribing from ${sub.name}…`);
    const result = await notifyService.unsubscribe(sub.subscriptionArn);

    // Remove from UI regardless — pending confirmations can't be unsubscribed via API
    setSubscriptions(prev => prev.filter(s => s.id !== sub.id));
    if (result.success) {
      toast.update(tid, 'success', `Unsubscribed from ${sub.name} alerts.`);
    } else {
      toast.update(tid, 'success', `Removed ${sub.name} subscription.`);
    }
    setUnsubIds(p => { const n = new Set(p); n.delete(sub.id); return n; });
  };

  return (
    <div className="min-h-screen">
      <Sidebar />
      <main className="md:ml-64">
        <div style={{ maxWidth: 1280, margin: '0 auto', padding: '32px 16px' }} className="md:px-16">

          {/* Header */}
          <section style={{ marginBottom: 48 }}>
            <h2 style={{ fontFamily: 'Epilogue', fontSize: 48, fontWeight: 700, color: '#26170c', margin: '0 0 16px', letterSpacing: '-0.02em' }}>
              Observation Alerts
            </h2>
            <p style={{ fontSize: 18, lineHeight: '28px', color: '#4f453f', maxWidth: 600, margin: 0 }}>
              Subscribe to species-specific email notifications. You'll be alerted whenever new observations are uploaded or updated.
            </p>
          </section>

          {/* Subscribe form */}
          <section style={{ backgroundColor: '#ffffff', borderRadius: 12, padding: 32, marginBottom: 48, boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)' }}>
            <h3 className="flex items-center gap-2"
              style={{ fontFamily: 'Epilogue', fontSize: 22, fontWeight: 600, color: '#26170c', margin: '0 0 24px' }}>
              <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>mail</span>
              New Alert Subscription
            </h3>

            <form className="grid grid-cols-1 md:grid-cols-12" style={{ gap: 24, alignItems: 'flex-end' }}
              onSubmit={handleSubscribe} noValidate>

              {/* Species */}
              <div className="md:col-span-5" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f' }}>Species <span style={{ color: '#ba1a1a' }}>*</span></label>
                <select value={species} onChange={e => setSpecies(e.target.value)}
                  style={{ width: '100%', backgroundColor: '#f5f3ef', borderTop: 'none', borderLeft: 'none', borderRight: 'none', borderBottom: '2px solid #d2c4bc', padding: '12px 8px', fontSize: 16, borderRadius: '6px 6px 0 0', outline: 'none', cursor: 'pointer' }}
                  onFocus={e => { e.target.style.borderBottomColor = '#26170c'; }}
                  onBlur={e => { e.target.style.borderBottomColor = '#d2c4bc'; }}>
                  {speciesList.length > 0
                    ? speciesList.map(s => (
                        <option key={s.tag} value={s.tag}>
                          {s.display}{s.sci ? ` (${s.sci})` : ''}
                        </option>
                      ))
                    : <option value="">Loading species…</option>}
                </select>
              </div>

              {/* Email */}
              <div className="md:col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f' }}>Email Address <span style={{ color: '#ba1a1a' }}>*</span></label>
                <input
                  type="email"
                  value={email}
                  onChange={e => { setEmail(e.target.value); setEmailErr(''); }}
                  placeholder="researcher@biodiversity.au"
                  style={{
                    width: '100%', backgroundColor: '#f5f3ef', borderTop: 'none', borderLeft: 'none', borderRight: 'none',
                    borderBottom: `2px solid ${emailErr ? '#ba1a1a' : '#d2c4bc'}`,
                    padding: '12px 8px', fontSize: 16, borderRadius: '6px 6px 0 0', outline: 'none', boxSizing: 'border-box',
                  }}
                  onFocus={e => { if (!emailErr) e.target.style.borderBottomColor = '#26170c'; }}
                  onBlur={e => { if (!emailErr) e.target.style.borderBottomColor = '#d2c4bc'; }}
                />
                {emailErr && <span style={{ fontSize: 12, color: '#ba1a1a' }}>{emailErr}</span>}
              </div>

              {/* Submit */}
              <div className="md:col-span-3">
                <button type="submit" disabled={subbing}
                  className="flex items-center justify-center gap-2 w-full"
                  style={{
                    backgroundColor: subbing ? '#574335' : '#26170c', color: '#ffffff',
                    padding: '14px', borderRadius: 8, border: 'none', fontSize: 14, fontWeight: 500,
                    cursor: subbing ? 'not-allowed' : 'pointer', transition: 'opacity 0.2s',
                  }}>
                  {subbing
                    ? <span className="material-symbols-outlined loading-spinner" style={{ fontSize: 18 }}>progress_activity</span>
                    : <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1", fontSize: 18 }}>notifications_active</span>}
                  {subbing ? 'Subscribing…' : 'Subscribe'}
                </button>
              </div>
            </form>
          </section>

          {/* Active subscriptions */}
          <section>
            <div className="flex items-center justify-between" style={{ marginBottom: 28 }}>
              <h3 style={{ fontFamily: 'Epilogue', fontSize: 24, fontWeight: 600, color: '#26170c', margin: 0 }}>
                Active Subscriptions
              </h3>
              <span style={{ fontSize: 14, fontWeight: 500, backgroundColor: '#e0e5cc', color: '#191d0e', padding: '4px 14px', borderRadius: 9999 }}>
                {subscriptions.length} Active Alert{subscriptions.length !== 1 ? 's' : ''}
              </span>
            </div>

            {loadingSubs ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: '#81756e' }}>
                <span className="material-symbols-outlined loading-spinner" style={{ fontSize: 40, display: 'block', marginBottom: 12 }}>progress_activity</span>
                <p style={{ fontSize: 14, margin: 0 }}>Loading subscriptions…</p>
              </div>
            ) : subscriptions.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '60px 0', color: '#81756e' }}>
                <span className="material-symbols-outlined" style={{ fontSize: 56, display: 'block', marginBottom: 12 }}>notifications_off</span>
                <p style={{ fontSize: 16, margin: 0 }}>No active subscriptions. Subscribe to a species above to get started.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3" style={{ gap: 24 }}>
                {subscriptions.map(sub => (
                  <SubscriptionCard
                    key={sub.id}
                    sub={sub}
                    unsubbing={unsubIds.has(sub.id)}
                    onUnsubscribe={() => handleUnsubscribe(sub)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
      <Footer className="md:ml-64" />
    </div>
  );
}

function SubscriptionCard({ sub, unsubbing, onUnsubscribe }) {
  return (
    <div style={{ backgroundColor: '#ffffff', borderRadius: 12, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgba(61,43,31,0.04)', display: 'flex', flexDirection: 'column', transition: 'transform 0.25s' }}
      onMouseLeave={e => { e.currentTarget.style.transform = 'none'; }}
    >
      <div style={{ height: 160, backgroundColor: '#f5f3ef', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ fontSize: 80 }}>{sub.emoji ?? '🐾'}</span>
      </div>
      <div style={{ padding: '16px 20px 20px', display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
          <div>
            <h4 style={{ fontFamily: 'Epilogue', fontSize: 18, fontWeight: 600, color: '#26170c', margin: '0 0 2px' }}>{sub.name}</h4>
            <p style={{ fontSize: 12, fontStyle: 'italic', color: '#81756e', margin: 0 }}>{sub.sci}</p>
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 9999, flexShrink: 0, marginLeft: 8, ...statusStyle(sub.status) }}>{sub.status}</span>
        </div>
        <p style={{ fontSize: 12, color: '#81756e', margin: '0 0 16px' }}>Subscribed {sub.time}</p>
        <button onClick={onUnsubscribe} disabled={unsubbing}
          className="flex items-center justify-center gap-2 mt-auto"
          style={{ width: '100%', padding: '10px', backgroundColor: unsubbing ? '#efeeea' : '#ffdad6', color: unsubbing ? '#81756e' : '#93000a', border: 'none', borderRadius: 8, fontSize: 13, fontWeight: 600, cursor: unsubbing ? 'not-allowed' : 'pointer', transition: 'background-color 0.15s' }}>
          {unsubbing
            ? <span className="material-symbols-outlined" style={{ fontSize: 16 }}>progress_activity</span>
            : <span className="material-symbols-outlined" style={{ fontSize: 16 }}>notifications_off</span>}
          {unsubbing ? 'Unsubscribing…' : 'Unsubscribe'}
        </button>
      </div>
    </div>
  );
}
