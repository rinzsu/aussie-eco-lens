import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from './Toast';

const navItems = [
  { path: '/upload',        icon: 'cloud_upload',  label: 'Upload' },
  { path: '/',              icon: 'search',         label: 'Search' },
  { path: '/results',       icon: 'photo_library',  label: 'Results' },
  { path: '/manage-tags',   icon: 'sell',           label: 'Manage Tags' },
  { path: '/notifications', icon: 'notifications',  label: 'Notifications', hasBadge: true },
];

export default function Sidebar() {
  const location          = useLocation();
  const navigate          = useNavigate();
  const { user, signOut } = useAuth();
  const { toast }         = useToast();

  const handleSignOut = async () => {
    const id = toast.loading('Signing out…');
    await signOut();
    toast.update(id, 'success', 'Signed out successfully.');
    navigate('/login');
  };

  const initials = user
    ? (`${user.firstName?.[0] ?? ''}${user.lastName?.[0] ?? ''}`.toUpperCase() || (user.email?.[0]?.toUpperCase() ?? '?'))
    : '?';

  return (
    <aside
      className="fixed left-0 top-0 h-screen w-64 flex flex-col gap-2 p-4 z-40 hidden md:flex"
      style={{ backgroundColor: '#f5f3ef', borderRight: '1px solid #d2c4bc' }}
    >
      {/* Brand */}
      <div className="mb-6 px-4">
        <h1 style={{ fontFamily: 'Epilogue', fontSize: 24, fontWeight: 700, color: '#26170c', margin: 0 }}>
          AussieEcoLens
        </h1>
        <p style={{ fontSize: 12, fontWeight: 600, color: '#4f453f', opacity: 0.7, marginTop: 4 }}>
          Field Observer
        </p>
      </div>

      {/* Nav links */}
      <nav className="flex-1 flex flex-col gap-1">
        {navItems.map((item) => {
          const active = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              className="flex items-center gap-4 px-4 py-3 transition-all rounded-xl relative"
              style={{
                backgroundColor: active ? '#3d2b1f' : 'transparent',
                color: active ? '#ac9181' : '#4f453f',
                fontWeight: active ? 700 : 400,
                textDecoration: 'none',
              }}
              onMouseEnter={e => { if (!active) e.currentTarget.style.backgroundColor = '#e4e2de'; }}
              onMouseLeave={e => { if (!active) e.currentTarget.style.backgroundColor = 'transparent'; }}
            >
              <span
                className="material-symbols-outlined"
                style={{ fontVariationSettings: active ? "'FILL' 1" : "'FILL' 0" }}
              >
                {item.icon}
              </span>
              <span style={{ fontSize: 16, lineHeight: '24px' }}>{item.label}</span>
              {item.hasBadge && (
                <span
                  className="absolute right-4 w-2 h-2 rounded-full"
                  style={{ backgroundColor: '#ba1a1a' }}
                />
              )}
            </Link>
          );
        })}
      </nav>

      {/* Bottom: user chip + sign-out */}
      <div className="mt-auto pt-4" style={{ borderTop: '1px solid #d2c4bc' }}>
        {user && (
          <div
            className="flex items-center gap-3 px-4 py-3 rounded-xl mb-2"
            style={{ backgroundColor: '#eae8e4' }}
          >
            <div
              style={{
                width: 32, height: 32, borderRadius: 9999,
                backgroundColor: '#3d2b1f', color: '#dec1af',
                fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              }}
            >
              {initials}
            </div>
            <div style={{ overflow: 'hidden' }}>
              <p style={{ fontSize: 13, fontWeight: 600, color: '#26170c', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user.firstName ? `${user.firstName} ${user.lastName ?? ''}`.trim() : user.email}
              </p>
              <p style={{ fontSize: 11, color: '#81756e', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user.email}
              </p>
            </div>
          </div>
        )}
        <button
          onClick={handleSignOut}
          className="w-full flex items-center gap-4 px-4 py-3 rounded-xl"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#4f453f', textAlign: 'left', width: '100%', transition: 'all 0.15s' }}
          onMouseEnter={e => { e.currentTarget.style.backgroundColor = '#ffdad6'; e.currentTarget.style.color = '#93000a'; }}
          onMouseLeave={e => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = '#4f453f'; }}
        >
          <span className="material-symbols-outlined">logout</span>
          <span style={{ fontSize: 16 }}>Sign Out</span>
        </button>
      </div>
    </aside>
  );
}
