import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Footer from '../components/Footer';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Toast';

const strengthLabels = ['Too Weak', 'Weak', 'Fair', 'Good', 'Strong'];
const strengthColors = ['#d2c4bc', '#ba1a1a', '#755a34', '#dec1af', '#26170c'];

export default function SignUpPage() {
  const navigate                   = useNavigate();
  const { signUp, confirmSignUp, resendVerification } = useAuth();
  const { toast }                  = useToast();

  const [firstName,    setFirstName]    = useState('');
  const [lastName,     setLastName]     = useState('');
  const [email,        setEmail]        = useState('');
  const [password,     setPassword]     = useState('');
  const [showPass,     setShowPass]     = useState(false);
  const [passStrength, setPassStrength] = useState(0);
  const [loading,      setLoading]      = useState(false);
  const [fieldError,   setFieldError]   = useState({});

  const [verifyStep,   setVerifyStep]   = useState(false);
  const [verifyCode,   setVerifyCode]   = useState('');
  const [verifyError,  setVerifyError]  = useState('');
  const [resending,    setResending]    = useState(false);

  const handlePassChange = (e) => {
    const val = e.target.value;
    setPassword(val);
    clearErr('password');
    let s = 0;
    if (val.length >= 8)             s++;
    if (val.match(/[A-Z]/))          s++;
    if (val.match(/[0-9]/))          s++;
    if (val.match(/[^A-Za-z0-9]/))  s++;
    setPassStrength(s);
  };

  function validate() {
    const errs = {};
    if (!firstName.trim()) errs.firstName = 'First name is required.';
    if (!lastName.trim())  errs.lastName  = 'Last name is required.';
    if (!email.trim())
      errs.email = 'Email is required.';
    else if (!/\S+@\S+\.\S+/.test(email))
      errs.email = 'Enter a valid email address.';
    if (!password)
      errs.password = 'Password is required.';
    else if (password.length < 8)
      errs.password = 'Password must be at least 8 characters.';
    else if (passStrength < 2)
      errs.password = 'Password is too weak. Add uppercase letters, numbers, or symbols.';
    setFieldError(errs);
    return Object.keys(errs).length === 0;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validate()) return;

    setLoading(true);
    const tid = toast.loading('Creating your account…');
    const result = await signUp({ email, password, firstName, lastName });
    setLoading(false);

    if (result.success) {
      if (result.needsVerification) {
        toast.update(tid, 'success', 'Account created! Enter the 6-digit code sent to your email.');
        setVerifyStep(true);
      } else {
        toast.update(tid, 'success', 'Account created! You can now log in.');
        setTimeout(() => navigate('/login'), 1500);
      }
    } else {
      toast.update(tid, 'error', result.error ?? 'Sign-up failed. Please try again.');
    }
  };

  const handleVerify = async (e) => {
    e.preventDefault();
    if (!verifyCode.trim()) { setVerifyError('Please enter the verification code.'); return; }
    setLoading(true);
    const tid = toast.loading('Verifying…');
    const result = await confirmSignUp(email, verifyCode.trim());
    setLoading(false);
    if (result.success) {
      toast.update(tid, 'success', 'Email verified! You can now log in.');
      setTimeout(() => navigate('/login'), 1200);
    } else {
      toast.update(tid, 'error', result.error ?? 'Invalid code. Please try again.');
      setVerifyError(result.error ?? 'Invalid code.');
    }
  };

  const handleResendCode = async () => {
    setResending(true);
    const tid = toast.loading('Resending code…');
    const result = await resendVerification(email);
    if (result.success) {
      toast.update(tid, 'success', 'A new code has been sent to your email.');
    } else {
      toast.update(tid, 'error', result.error ?? 'Could not resend code.');
    }
    setResending(false);
  };

  const inputBase = (hasError) => ({
    width: '100%',
    backgroundColor: '#f5f3ef',
    borderTop: 'none', borderLeft: 'none', borderRight: 'none',
    borderBottom: `2px solid ${hasError ? '#ba1a1a' : '#d2c4bc'}`,
    padding: '12px 4px', fontSize: 16,
    borderRadius: '6px 6px 0 0', outline: 'none', boxSizing: 'border-box',
  });

  const clearErr = (field) => setFieldError(p => ({ ...p, [field]: '' }));

  return (
    <div className="min-h-screen flex flex-col" style={{ fontFamily: 'Inter, sans-serif', color: '#1b1c1a' }}>
      {/* Header */}
      <header className="fixed top-0 w-full z-50"
        style={{ backgroundColor: 'rgba(251,249,245,0.85)', backdropFilter: 'blur(12px)' }}>
        <div className="flex justify-between items-center w-full px-6 py-4" style={{ maxWidth: 1280, margin: '0 auto' }}>
          <Link to="/" className="flex items-center gap-2" style={{ textDecoration: 'none' }}>
            <span className="material-symbols-outlined" style={{ color: '#26170c', fontVariationSettings: "'FILL' 1" }}>landscape</span>
            <span style={{ fontFamily: 'Epilogue', fontSize: 24, fontWeight: 700, color: '#26170c' }}>AussieEcoLens</span>
          </Link>
          <Link to="/login" style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', textDecoration: 'none' }}>
            Already have an account? <strong style={{ color: '#26170c' }}>Login</strong>
          </Link>
        </div>
      </header>

      {/* Main */}
      <main className="flex-grow flex items-center justify-center" style={{ padding: '96px 16px 48px', minHeight: '100vh' }}>

        {/* ── Verification code step ── */}
        {verifyStep && (
          <div className="w-full overflow-hidden rounded-xl"
            style={{ maxWidth: 448, backgroundColor: '#ffffff', boxShadow: '0 2px 12px rgba(38,23,12,0.08)' }}>
            <div className="h-32 w-full relative overflow-hidden" style={{ backgroundColor: '#3d2b1f' }}>
              <div className="absolute inset-0 flex items-center justify-center">
                <h1 style={{ fontFamily: 'Epilogue', fontSize: 28, fontWeight: 700, color: '#ffffff', margin: 0 }}>Verify Your Email</h1>
              </div>
            </div>
            <div style={{ padding: '32px 40px 48px' }}>
              <p style={{ fontSize: 15, color: '#4f453f', marginBottom: 24 }}>
                We sent a 6-digit code to <strong>{email}</strong>. Enter it below to activate your account.
              </p>
              <form onSubmit={handleVerify} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', paddingLeft: 4 }}>Verification Code</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="123456"
                    value={verifyCode}
                    onChange={e => { setVerifyCode(e.target.value); setVerifyError(''); }}
                    style={{
                      width: '100%', backgroundColor: '#f5f3ef', borderTop: 'none', borderLeft: 'none', borderRight: 'none',
                      borderBottom: `2px solid ${verifyError ? '#ba1a1a' : '#d2c4bc'}`,
                      padding: '12px 4px', fontSize: 20, letterSpacing: '0.3em',
                      borderRadius: '6px 6px 0 0', outline: 'none', boxSizing: 'border-box',
                    }}
                  />
                  {verifyError && <span style={{ fontSize: 12, color: '#ba1a1a', paddingLeft: 4 }}>{verifyError}</span>}
                </div>
                <button type="submit" disabled={loading}
                  style={{ width: '100%', padding: 14, backgroundColor: loading ? '#d2c4bc' : '#26170c', color: '#ffffff', border: 'none', borderRadius: 8, fontSize: 16, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer' }}>
                  {loading ? 'Verifying…' : 'Verify Email'}
                </button>
              </form>
              <p style={{ textAlign: 'center', fontSize: 13, color: '#81756e', margin: '20px 0 0' }}>
                Didn't receive a code?{' '}
                <button onClick={handleResendCode} disabled={resending}
                  style={{ background: 'none', border: 'none', cursor: resending ? 'not-allowed' : 'pointer', color: '#755a34', fontWeight: 600, fontSize: 13, padding: 0, textDecoration: 'underline' }}>
                  {resending ? 'Sending…' : 'Resend code'}
                </button>
              </p>
            </div>
          </div>
        )}

        {/* ── Registration form step ── */}
        {!verifyStep && <div className="w-full overflow-hidden rounded-xl"
          style={{ maxWidth: 448, backgroundColor: '#ffffff', boxShadow: '0 2px 12px rgba(38,23,12,0.08)' }}>

          {/* Hero banner */}
          <div className="h-32 w-full relative overflow-hidden" style={{ backgroundColor: '#3d2b1f' }}>
            <img className="w-full h-full object-cover"
              style={{ mixBlendMode: 'overlay', opacity: 0.3 }}
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuBvnEkrgVe70imAOiHH8XTqxOfXbg4E-T4xFLKUELOS4yPXDg-p2xAcmw4O027F14H72KO54g7Zwd4ikZ0yU21pLM2Yr5TDOlBz_mLct3ah2wOi4jnijIOF_aBjKNj04bTdggsWotGDRC6EBOlN0qvJwhwEO0dZ3cAdawq6i9GB-n5c25oIGxo_U4iFbEFYEh8MAhGACAxYtn8g8VOWO6xmerACTQeYhPeX1t9xS4oKg443vuKBuv0xhHmUg2ZifsqqkBEmGmwFgS4"
              alt="" />
            <div className="absolute inset-0 flex items-center justify-center">
              <h1 style={{ fontFamily: 'Epilogue', fontSize: 32, fontWeight: 700, color: '#ffffff', margin: 0, letterSpacing: '-0.02em' }}>
                Join the Lens
              </h1>
            </div>
          </div>

          <div style={{ padding: '32px 40px 48px' }}>
            <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>

              {/* Name row */}
              <div className="grid grid-cols-2" style={{ gap: 16 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', paddingLeft: 4 }}>First name <span style={{ color: '#ba1a1a' }}>*</span></label>
                  <input placeholder="Steve" value={firstName}
                    onChange={e => { setFirstName(e.target.value); clearErr('firstName'); }}
                    style={inputBase(fieldError.firstName)}
                    onFocus={e => { if (!fieldError.firstName) e.target.style.borderBottomColor = '#26170c'; }}
                    onBlur={e => { if (!fieldError.firstName) e.target.style.borderBottomColor = '#d2c4bc'; }}
                  />
                  {fieldError.firstName && <span style={{ fontSize: 11, color: '#ba1a1a', paddingLeft: 4 }}>{fieldError.firstName}</span>}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', paddingLeft: 4 }}>Last name <span style={{ color: '#ba1a1a' }}>*</span></label>
                  <input placeholder="Irwin" value={lastName}
                    onChange={e => { setLastName(e.target.value); clearErr('lastName'); }}
                    style={inputBase(fieldError.lastName)}
                    onFocus={e => { if (!fieldError.lastName) e.target.style.borderBottomColor = '#26170c'; }}
                    onBlur={e => { if (!fieldError.lastName) e.target.style.borderBottomColor = '#d2c4bc'; }}
                  />
                  {fieldError.lastName && <span style={{ fontSize: 11, color: '#ba1a1a', paddingLeft: 4 }}>{fieldError.lastName}</span>}
                </div>
              </div>

              {/* Email */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', paddingLeft: 4 }}>Email address <span style={{ color: '#ba1a1a' }}>*</span></label>
                <input type="email" placeholder="ranger@eco.org.au" value={email}
                  onChange={e => { setEmail(e.target.value); clearErr('email'); }}
                  style={inputBase(fieldError.email)}
                  onFocus={e => { if (!fieldError.email) e.target.style.borderBottomColor = '#26170c'; }}
                  onBlur={e => { if (!fieldError.email) e.target.style.borderBottomColor = '#d2c4bc'; }}
                />
                {fieldError.email && <span style={{ fontSize: 12, color: '#ba1a1a', paddingLeft: 4 }}>{fieldError.email}</span>}
              </div>

              {/* Password */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <label style={{ fontSize: 14, fontWeight: 500, color: '#4f453f', paddingLeft: 4 }}>Password <span style={{ color: '#ba1a1a' }}>*</span></label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type={showPass ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={password}
                      onChange={handlePassChange}
                      style={{ ...inputBase(fieldError.password), padding: '12px 40px 12px 4px' }}
                      onFocus={e => { if (!fieldError.password) e.target.style.borderBottomColor = '#26170c'; }}
                      onBlur={e => { if (!fieldError.password) e.target.style.borderBottomColor = '#d2c4bc'; }}
                    />
                    <button type="button" onClick={() => setShowPass(!showPass)}
                      style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#81756e', padding: 0 }}>
                      <span className="material-symbols-outlined" style={{ fontSize: 20 }}>{showPass ? 'visibility_off' : 'visibility'}</span>
                    </button>
                  </div>
                  {fieldError.password && <span style={{ fontSize: 11, color: '#ba1a1a', paddingLeft: 4 }}>{fieldError.password}</span>}
                </div>
                {password && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {[1,2,3,4].map(i => (
                        <div key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= passStrength ? strengthColors[passStrength] : '#e4e2de', transition: 'background-color 0.2s' }} />
                      ))}
                    </div>
                    <span style={{ fontSize: 11, color: strengthColors[passStrength], fontWeight: 500 }}>{strengthLabels[passStrength]}</span>
                  </div>
                )}
              </div>

              <button type="submit" disabled={loading}
                style={{ width: '100%', padding: 14, backgroundColor: loading ? '#d2c4bc' : '#26170c', color: '#ffffff', border: 'none', borderRadius: 8, fontSize: 16, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer', transition: 'background-color 0.2s' }}>
                {loading ? 'Creating account…' : 'Create Account'}
              </button>
            </form>

            <p style={{ textAlign: 'center', fontSize: 14, color: '#4f453f', margin: '24px 0 0' }}>
              Already have an account?{' '}
              <Link to="/login" style={{ fontWeight: 600, color: '#26170c', textDecoration: 'none' }}>Sign in</Link>
            </p>
          </div>
        </div>}
      </main>
      <Footer />
    </div>
  );
}
