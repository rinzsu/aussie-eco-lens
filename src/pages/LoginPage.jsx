import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import Footer from '../components/Footer';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';

function getPassRules(val) {
  return {
    length:    val.length >= 8,
    uppercase: /[A-Z]/.test(val),
    lowercase: /[a-z]/.test(val),
    number:    /[0-9]/.test(val),
    special:   /[^A-Za-z0-9]/.test(val),
  };
}

export default function LoginPage() {
  const navigate                   = useNavigate();
  const location                   = useLocation();
  const { signIn, completeNewPassword } = useAuth();
  const { toast }                  = useToast();

  const [email,        setEmail]        = useState('');
  const [password,     setPassword]     = useState('');
  const [showPass,     setShowPass]     = useState(false);
  const [loading,      setLoading]      = useState(false);
  const [fieldError,   setFieldError]   = useState({ email: '', password: '' });

  // New password step
  const [needsNewPassword, setNeedsNewPassword] = useState(false);
  const [newPassword,      setNewPassword]      = useState('');
  const [showNewPass,      setShowNewPass]       = useState(false);
  const [newPassError,     setNewPassError]      = useState('');

  const from = location.state?.from?.pathname ?? '/';

  function validate() {
    const errs = { email: '', password: '' };
    if (!email.trim())
      errs.email = 'Email is required.';
    else if (!/\S+@\S+\.\S+/.test(email))
      errs.email = 'Enter a valid email address.';
    if (!password)
      errs.password = 'Password is required.';
    setFieldError(errs);
    return !errs.email && !errs.password;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    const tid = toast.loading('Signing in…');
    const result = await signIn(email, password);
    setLoading(false);

    if (result.success) {
      toast.update(tid, 'success', 'Welcome back! Redirecting…');
      setTimeout(() => navigate(from, { replace: true }), 600);
    } else if (result.needsNewPassword) {
      toast.update(tid, 'info', 'Please set a new password to continue.');
      setNeedsNewPassword(true);
    } else {
      toast.update(tid, 'error', result.error ?? 'Login failed. Please try again.');
      setFieldError(prev => ({ ...prev, password: result.error ?? '' }));
    }
  };

  const handleNewPassChange = (val) => {
    setNewPassword(val);
    setNewPassError('');
  };

  const handleCompleteNewPassword = async (e) => {
    e.preventDefault();
    if (!newPassword) { setNewPassError('Password is required.'); return; }
    const rules = getPassRules(newPassword);
    if (!rules.length)    { setNewPassError('Password must be at least 8 characters.'); return; }
    if (!rules.uppercase) { setNewPassError('Password must contain at least 1 uppercase letter.'); return; }
    if (!rules.lowercase) { setNewPassError('Password must contain at least 1 lowercase letter.'); return; }
    if (!rules.number)    { setNewPassError('Password must contain at least 1 number.'); return; }
    if (!rules.special)   { setNewPassError('Password must contain at least 1 special character.'); return; }

    setLoading(true);
    const tid = toast.loading('Setting new password…');
    const result = await completeNewPassword(newPassword);
    setLoading(false);

    if (result.success) {
      toast.update(tid, 'success', 'Password set! Welcome to AussieEcoLens.');
      setTimeout(() => navigate(from, { replace: true }), 600);
    } else {
      toast.update(tid, 'error', result.error ?? 'Failed to set password. Please try again.');
      setNewPassError(result.error ?? '');
    }
  };

  const inputStyle = (hasError) => ({
    width: '100%',
    padding: '12px 4px',
    fontSize: 16,
    backgroundColor: '#f5f3ef',
    borderRadius: '6px 6px 0 0',
    border: 'none',
    borderBottom: `2px solid ${hasError ? '#ba1a1a' : '#d2c4bc'}`,
    outline: 'none',
    boxSizing: 'border-box',
  });

  return (
    <div className="min-h-screen flex flex-col" style={{ fontFamily: 'Inter, sans-serif', color: '#1b1c1a' }}>
      {/* Header */}
      <header className="sticky top-0 z-50" style={{ backgroundColor: '#fbf9f5', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
        <div className="flex justify-between items-center w-full px-6 py-4" style={{ maxWidth: 1280, margin: '0 auto' }}>
          <div style={{ fontFamily: 'Epilogue', fontSize: 24, fontWeight: 700, color: '#26170c' }}>AussieEcoLens</div>
          <nav className="hidden md:flex items-center gap-8">
            <Link to="/login" style={{ fontSize: 14, fontWeight: 700, color: '#26170c', borderBottom: '2px solid #26170c', paddingBottom: 2, textDecoration: 'none' }}>Login</Link>
            <Link to="/sign-up" style={{ fontSize: 14, color: '#4f453f', textDecoration: 'none' }}
              onMouseEnter={e => { e.currentTarget.style.color = '#26170c'; }}
              onMouseLeave={e => { e.currentTarget.style.color = '#4f453f'; }}>
              Sign Up
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-grow flex items-center justify-center relative overflow-hidden" style={{ padding: '64px 16px' }}>
        {/* Background */}
        <div className="absolute inset-0 z-0 pointer-events-none" style={{ opacity: 0.1 }}>
          <img className="w-full h-full object-cover" style={{ filter: 'grayscale(100%)' }}
            src="https://lh3.googleusercontent.com/aida-public/AB6AXuDnIVvaywYK2THlJ58S7c8QyaQ0zRNLoSvlRDKgpw0OnqgMZGZeSeS-5Zm9i24YIKskhBvh3vS4DZnGc2kMkIsa0LPQhf6D6fvPaD3OX29NAvDB65T1RLLU1uNNuO8AAZgzLqIQSb03LIyNwzxiUTQODe9B3DmoyKQKqdgxrrxDrC_kVNtrvcqUcF2a3Cv87AXPTgAWscHS_CwGHs-uFeHS3nvqMwnJs0NsuneGEL6f9ZBXNntE6hIJnWkrXa2AzzM_2uJE4YuHF8Q"
            alt="" />
        </div>

        <div className="relative z-10 w-full overflow-hidden rounded-xl"
          style={{ maxWidth: 440, backgroundColor: '#ffffff', boxShadow: '0 20px 40px rgba(38,23,12,0.12)' }}>

          {/* Hero image */}
          <div className="h-32 w-full overflow-hidden">
            <img className="w-full h-full object-cover"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuBuTZl5FzmYSZyP4m3JQkVWXFpblq_jQ0rdXMFy3MqdVmRpskVyhBXJaDGr44zj1R103ExFEPT_E1lCr8I0aL210JrqtfCcIm6ge870ZJO19cl21UOGOoB3RwuuCZSJnYeHiYEVaMeH3Ypbb8LMvka3Dmi__bqhf7amFe689WJbD_Hfdr9LEVx4fSDqf4gd-G2H9a14-DI6yn3KTGpGJ0c-qLW2IN26MfsiLcoiXjDN5NqpL_y6t6QUI5cvBhT56NqphhYCXDsPVCU"
              alt="Australian wildlife" />
          </div>

          <div style={{ padding: '32px 40px 40px' }}>

            {/* ── Set new password step ── */}
            {needsNewPassword ? (
              <>
                <h1 style={{ fontFamily: 'Epilogue', fontSize: 28, fontWeight: 700, color: '#26170c', margin: '0 0 8px' }}>Set New Password</h1>
                <p style={{ fontSize: 15, color: '#4f453f', margin: '0 0 28px' }}>
                  Your temporary password has expired. Choose a new password to continue.
                </p>
                <form onSubmit={handleCompleteNewPassword} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', marginLeft: 4 }}>New Password</label>
                      <div style={{ position: 'relative' }}>
                        <input
                          type={showNewPass ? 'text' : 'password'}
                          placeholder="••••••••"
                          value={newPassword}
                          onChange={e => handleNewPassChange(e.target.value)}
                          style={{ ...inputStyle(!!newPassError), padding: '12px 40px 12px 4px' }}
                          onFocus={e => { if (!newPassError) e.target.style.borderBottomColor = '#26170c'; }}
                          onBlur={e => { if (!newPassError) e.target.style.borderBottomColor = '#d2c4bc'; }}
                        />
                        <button type="button" onClick={() => setShowNewPass(!showNewPass)}
                          style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#81756e', padding: 0 }}>
                          <span className="material-symbols-outlined" style={{ fontSize: 20 }}>{showNewPass ? 'visibility_off' : 'visibility'}</span>
                        </button>
                      </div>
                      {newPassError && <span style={{ fontSize: 12, color: '#ba1a1a', marginLeft: 4 }}>{newPassError}</span>}
                    </div>
                    {newPassword && (() => {
                      const rules = getPassRules(newPassword);
                      const items = [
                        { key: 'length',    label: 'At least 8 characters' },
                        { key: 'uppercase', label: 'At least 1 uppercase letter' },
                        { key: 'lowercase', label: 'At least 1 lowercase letter' },
                        { key: 'number',    label: 'At least 1 number' },
                        { key: 'special',   label: 'At least 1 special character' },
                      ];
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingLeft: 4 }}>
                          {items.map(({ key, label }) => (
                            <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span className="material-symbols-outlined" style={{ fontSize: 14, color: rules[key] ? '#26170c' : '#d2c4bc', fontVariationSettings: "'FILL' 1" }}>
                                {rules[key] ? 'check_circle' : 'radio_button_unchecked'}
                              </span>
                              <span style={{ fontSize: 12, color: rules[key] ? '#26170c' : '#81756e' }}>{label}</span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                  <button type="submit" disabled={loading}
                    style={{ width: '100%', padding: 14, backgroundColor: loading ? '#d2c4bc' : '#26170c', color: '#ffffff', border: 'none', borderRadius: 8, fontSize: 16, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer', transition: 'background-color 0.2s' }}>
                    {loading ? 'Saving…' : 'Set Password & Sign In'}
                  </button>
                </form>
              </>
            ) : (

              /* ── Login form ── */
              <>
                <h1 style={{ fontFamily: 'Epilogue', fontSize: 32, fontWeight: 600, color: '#26170c', margin: '0 0 8px' }}>Welcome Back</h1>
                <p style={{ fontSize: 16, color: '#4f453f', margin: '0 0 32px' }}>Access your field observations and biodiversity data.</p>

                <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                  {/* Email */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', marginLeft: 4 }}>Email Address</label>
                    <input
                      type="email"
                      placeholder="ranger@eco.org.au"
                      value={email}
                      onChange={e => { setEmail(e.target.value); setFieldError(p => ({ ...p, email: '' })); }}
                      style={inputStyle(fieldError.email)}
                      onFocus={e => { if (!fieldError.email) e.target.style.borderBottomColor = '#26170c'; }}
                      onBlur={e => { if (!fieldError.email) e.target.style.borderBottomColor = '#d2c4bc'; }}
                    />
                    {fieldError.email && <span style={{ fontSize: 12, color: '#ba1a1a', marginLeft: 4 }}>{fieldError.email}</span>}
                  </div>

                  {/* Password */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', marginLeft: 4 }}>Password</label>
                    <div style={{ position: 'relative' }}>
                      <input
                        type={showPass ? 'text' : 'password'}
                        placeholder="••••••••"
                        value={password}
                        onChange={e => { setPassword(e.target.value); setFieldError(p => ({ ...p, password: '' })); }}
                        style={{ ...inputStyle(fieldError.password), padding: '12px 40px 12px 4px' }}
                        onFocus={e => { if (!fieldError.password) e.target.style.borderBottomColor = '#26170c'; }}
                        onBlur={e => { if (!fieldError.password) e.target.style.borderBottomColor = '#d2c4bc'; }}
                      />
                      <button type="button" onClick={() => setShowPass(!showPass)}
                        style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#81756e', padding: 0 }}>
                        <span className="material-symbols-outlined" style={{ fontSize: 20 }}>{showPass ? 'visibility_off' : 'visibility'}</span>
                      </button>
                    </div>
                    {fieldError.password && <span style={{ fontSize: 12, color: '#ba1a1a', marginLeft: 4 }}>{fieldError.password}</span>}
                  </div>

                  <button type="submit" disabled={loading}
                    style={{ width: '100%', padding: 14, backgroundColor: loading ? '#d2c4bc' : '#26170c', color: '#ffffff', border: 'none', borderRadius: 8, fontSize: 16, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer', transition: 'background-color 0.2s' }}>
                    {loading ? 'Signing in…' : 'Sign In'}
                  </button>
                </form>

                <p style={{ textAlign: 'center', fontSize: 14, color: '#4f453f', margin: '24px 0 0' }}>
                  Don't have an account?{' '}
                  <Link to="/sign-up" style={{ fontWeight: 600, color: '#26170c', textDecoration: 'none' }}>Sign up</Link>
                </p>
              </>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
