import React, { useState } from 'react';
import { supabase } from '../lib/supabase';

export default function AuthPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLogin, setIsLogin] = useState(true);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMsg('');

    // Basic Validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return setError('Please enter a valid email address.');
    }

    try {
      if (isForgotPassword) {
        const { error } = await supabase.auth.resetPasswordForEmail(email);
        if (error) throw error;
        setMsg('Password reset email sent! Please check your inbox.');
        setIsForgotPassword(false);
      } else if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        if (password.length < 8) return setError('Password must be at least 8 characters long.');
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMsg('Check your email for the confirmation link.');
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div style={{ display: 'flex', minHeight: '100vh', background: 'var(--c-bg)' }}>
      {/* Left Branding Panel */}
      <div style={{
        flex: 1,
        background: 'linear-gradient(135deg, var(--c-ink) 0%, #1a1a2e 100%)',
        color: 'white',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: '60px',
        borderRight: '1px solid var(--c-border)'
      }}>
        <h1 style={{ fontSize: '3rem', letterSpacing: '-0.03em', marginBottom: 16 }}>Rerir</h1>
        <p style={{ fontSize: '1.25rem', color: 'rgba(255,255,255,0.7)', maxWidth: 400, lineHeight: 1.5 }}>
          AI-powered Relationship Intelligence. <br/> Stop doing data entry. Start selling.
        </p>
      </div>

      {/* Right Auth Panel */}
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: '100%', maxWidth: 400, padding: 24 }}>
          <h2 style={{ marginBottom: 32, fontSize: '2rem', letterSpacing: '-0.02em', color: 'var(--c-ink)' }}>
            {isForgotPassword ? 'Reset Password' : isLogin ? 'Welcome back' : 'Create your account'}
          </h2>

          {error && (
            <div style={{ background: 'var(--c-red)', color: 'white', padding: 12, borderRadius: 6, marginBottom: 16, fontSize: "0.9rem" }}>
              {error}
            </div>
          )}
          {msg && (
            <div style={{ background: 'var(--c-green)', color: 'white', padding: 12, borderRadius: 6, marginBottom: 16, fontSize: "0.9rem" }}>
              {msg}
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 20, marginBottom: 24 }}>
            <div>
              <label className="form-label">Email</label>
              <input
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={100}
                placeholder="you@company.com"
                style={{ width: '100%' }}
              />
            </div>
            {!isForgotPassword && (
              <div>
                <label className="form-label">Password</label>
                <input
                  type="password"
                  className="form-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={isLogin ? 1 : 8}
                  maxLength={128}
                  style={{ width: '100%' }}
                />
              </div>
            )}
            <button type="submit" className="btn btn-primary" style={{ marginTop: 8, padding: '12px', fontSize: '1rem', width: '100%' }}>
              {isForgotPassword ? 'Send Reset Link' : isLogin ? 'Sign in' : 'Sign up'}
            </button>
          </form>

          <div style={{ textAlign: 'center', marginBottom: 24, display: "flex", flexDirection: "column", gap: 8 }}>
            {!isForgotPassword && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setIsLogin(!isLogin); setError(''); setMsg(''); }}>
                {isLogin ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setIsForgotPassword(!isForgotPassword); setError(''); setMsg(''); }}>
              {isForgotPassword ? 'Back to sign in' : 'Forgot your password?'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
