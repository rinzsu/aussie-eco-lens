/**
 * NotificationsPage.jsx
 *
 * Covers assignment requirements:
 *  ✓ Subscribe to species notifications (email via AWS SNS / GCP equivalent)
 *  ✓ Unsubscribe from active subscriptions
 *  ✓ Full feedback: loading, success, error toasts
 *  ✓ Form validation
 */
import { useState } from 'react';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import { useToast } from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { notifyService } from '../services/api';

const SPECIES_LIST = [
  'Koala (Phascolarctos cinereus)',
  'Quokka (Setonix brachyurus)',
  'Tasmanian Devil (Sarcophilus harrisii)',
  'Platypus (Ornithorhynchus anatinus)',
  'Wombat (Vombatus ursinus)',
  'Dingo (Canis lupus dingo)',
  'Echidna (Tachyglossus aculeatus)',
];

const INITIAL_SUBSCRIPTIONS = [
  { id: 1, name: 'Koala', sci: 'Phascolarctos cinereus', status: 'Vulnerable', time: '2 days ago', img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCqev5VaT5D6pVv8xlC6IbypL3dF1x9i3IPcTjf8ebt8s3UzdOVP57MyUSGwTXvkisbrgpKE7wHeZNwafl3ui2nSvOpLFeBipPPT47VTMnI3mDhzX5f66Uxo2ch1mtcryq1U_rUgiSMN1-F0QRhxpU-XQM2FcEfK0meklVsontS8JmQ_vs82F_ivkKM3cB1rfvgt1NNxdJMSbkj6UEt92f8FvGvF19aY2t70rjc2Fk3kMgeKBJ6L3VhniU6fdJZwGmfbfzymIjLB2s' },
  { id: 2, name: 'Tasmanian Devil', sci: 'Sarcophilus harrisii', status: 'Endangered', time: '5 hours ago', img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuDSwDKY0TpYyrV_75ujuB3ZOwjplyg_xlpqBj7BPYeUUq4NcUTI916vv_fLzJA1qbplA6uMvVF6Fo2jVz8XAEFwWT__ztIMT1smYm-y2FsAkYQ36W50G_hf6UpsDeg6BYhnBxjJaThvXf9h3GtB1qMyuhCCdlSTqPVbKhQpx4DOa5H3xr3m9ZOp_1--hZRH-Oefqbs3bTJWrd1YWX1G3uSGIsnOOpYI6RjegDZMpG2IXJfOcK3zzlFjehnGo9HvmLqtJ5UzQzigmXc' },
  { id: 3, name: 'Platypus', sci: 'Ornithorhynchus anatinus', status: 'Stable', time: '1 week ago', img: 'https://lh3.googleusercontent.com/aida-public/AB6AXuC7SxXREKuSR4j8iMwIyuMxriBu32pj2qi_UVxVbKCfnIk4dEUnUz90tA1CE8YUdmdpDiNWoUN3gFoMW8MwfRxHKxwrLSp_sFNKDMCbN3YqCMJ-gYzNihQmkZjh5jLGgMCUvLira7g_wiskWoN4GrurnU2lrLm5atCPNPVG_thBhLjXmlMk7J4kWh3Yl5axw7eONjyiFA-fnWuhROw7VFXeh3S4hUAu_oxRtXyTWQ1KadLmgHUSSfL9_x7GiOylJHoGKGin7iDH4cE' },
];

function statusStyle(status) {
  if (status === 'Endangered') return { backgroundColor: '#ffdad6', color: '#93000a' };
  if (status === 'Vulnerable') return { backgroundColor: '#fdd7a7', color: '#785c36' };
  return { backgroundColor: '#e0e5cc', color: '#191d0e' };
}

export default function NotificationsPage() {
  const { toast }  = useToast();
  const { user }   = useAuth();

  const [subscriptions, setSubscriptions] = useState(INITIAL_SUBSCRIPTIONS);
  const [species,  setSpecies]  = useState(SPECIES_LIST[0]);
  const [email,    setEmail]    = useState(user?.email ?? '');
  const [emailErr, setEmailErr] = useState('');
  const [subbing,  setSubbing]  = useState(false);
  const [unsubIds, setUnsubIds] = useState(new Set());  // IDs currently being unsubscribed

  const handleSubscribe = async (e) => {
    e.preventDefault();

    // Validate
    if (!email.trim()) { setEmailErr('Email is required.'); return; }
    if (!/\S+@\S+\.\S+/.test(email)) { setEmailErr('Enter a valid email address.'); return; }
    setEmailErr('');

    // Check duplicate
    const speciesName = species.split(' (')[0];
    if (subscriptions.some(s => s.name.toLowerCase() === speciesName.toLowerCase())) {
      toast.info(`You're already subscribed to ${speciesName} alerts.`);
      return;
    }

    setSubbing(true);
    const tid = toast.loading(`Subscribing to ${speciesName} alerts…`);
    const result = await notifyService.subscribe(email, speciesName);
    setSubbing(false);

    if (result.success) {
      setSubscriptions(prev => [...prev, {
        id: Date.now(),
        name: speciesName,
        sci: species.match(/\((.+)\)/)?.[1] ?? '',
        status: 'Active',
        time: 'just now',
        img: 'https://images.unsplash.com/photo-1564349683136-77e08dba1ef3?w=400&fit=crop',
      }]);
      toast.update(tid, 'success', `You'll now receive email alerts when ${speciesName} observations are added!`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Subscription failed. Please try again.');
    }
  };

  const handleUnsubscribe = async (sub) => {
    setUnsubIds(p => new Set(p).add(sub.id));
    const tid = toast.loading(`Unsubscribing from ${sub.name}…`);
    const result = await notifyService.unsubscribe(email || user?.email || '', sub.name);

    if (result.success) {
      setSubscriptions(prev => prev.filter(s => s.id !== sub.id));
      toast.update(tid, 'success', `Unsubscribed from ${sub.name} alerts.`);
    } else {
      toast.update(tid, 'error', result.error ?? 'Unsubscribe failed. Please try again.');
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
                  {SPECIES_LIST.map(s => <option key={s}>{s}</option>)}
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

            {subscriptions.length === 0 ? (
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
      <div style={{ height: 160, overflow: 'hidden' }}>
        <img src={sub.img} alt={sub.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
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
