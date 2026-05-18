/**
 * Toast.jsx — Global toast notification system
 *
 * Usage:
 *   const { toast } = useToast();
 *   toast.success('File uploaded!');
 *   toast.error('Upload failed: network error');
 *   toast.info('Checking for duplicates…');
 */
import { createContext, useContext, useState, useCallback, useRef } from 'react';

const ToastContext = createContext(null);

const ICONS = {
  success: 'check_circle',
  error:   'error',
  info:    'info',
  loading: 'progress_activity',
};

const COLORS = {
  success: { bg: '#1a3d2b', border: '#2d6a4f', icon: '#52b788', text: '#d8f3dc' },
  error:   { bg: '#3d1a1a', border: '#ba1a1a', icon: '#ff6b6b', text: '#ffdad6' },
  info:    { bg: '#26170c', border: '#574335', icon: '#dec1af', text: '#fbddca' },
  loading: { bg: '#26170c', border: '#574335', icon: '#dec1af', text: '#fbddca' },
};

let idCounter = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef({});

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.map(t => t.id === id ? { ...t, leaving: true } : t));
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 300);
  }, []);

  const show = useCallback((type, message, duration = 4000) => {
    const id = ++idCounter;
    setToasts(prev => [...prev.slice(-4), { id, type, message, leaving: false }]);
    if (type !== 'loading' && duration > 0) {
      timers.current[id] = setTimeout(() => dismiss(id), duration);
    }
    return id;
  }, [dismiss]);

  const update = useCallback((id, type, message) => {
    clearTimeout(timers.current[id]);
    setToasts(prev => prev.map(t => t.id === id ? { ...t, type, message, leaving: false } : t));
    timers.current[id] = setTimeout(() => dismiss(id), 4000);
  }, [dismiss]);

  const toast = {
    success: (msg, dur)    => show('success', msg, dur),
    error:   (msg, dur)    => show('error',   msg, dur),
    info:    (msg, dur)    => show('info',     msg, dur),
    loading: (msg)         => show('loading',  msg, 0),
    update:  (id, type, msg) => update(id, type, msg),
    dismiss,
  };

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}

      {/* Toast container */}
      <div
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          zIndex: 9999,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          pointerEvents: 'none',
          maxWidth: 380,
          width: 'calc(100vw - 48px)',
        }}
      >
        {toasts.map(t => {
          const c = COLORS[t.type];
          return (
            <div
              key={t.id}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 12,
                backgroundColor: c.bg,
                border: `1px solid ${c.border}`,
                borderRadius: 12,
                padding: '14px 16px',
                boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                pointerEvents: 'all',
                opacity: t.leaving ? 0 : 1,
                transform: t.leaving ? 'translateY(8px)' : 'translateY(0)',
                transition: 'opacity 0.28s ease, transform 0.28s ease',
                animation: t.leaving ? 'none' : 'toastIn 0.28s ease',
              }}
            >
              <span
                className={`material-symbols-outlined${t.type === 'loading' ? ' loading-spinner' : ''}`}
                style={{
                  fontSize: 20,
                  color: c.icon,
                  flexShrink: 0,
                  fontVariationSettings: "'FILL' 1",
                  marginTop: 1,
                }}
              >
                {ICONS[t.type]}
              </span>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 500, color: c.text, lineHeight: '20px' }}>
                {t.message}
              </span>
              <button
                onClick={() => dismiss(t.id)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: c.text,
                  opacity: 0.6,
                  padding: 0,
                  flexShrink: 0,
                  display: 'flex',
                }}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 16 }}>close</span>
              </button>
            </div>
          );
        })}
      </div>

      <style>{`
        @keyframes toastIn {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}
