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
    <div style={{ maxWidth: 400, margin: '80px auto', padding: 24 }} className="card">
      <h2 style={{ marginBottom: 24, textAlign: 'center' }}>
        {isForgotPassword ? 'Reset Password' : isLogin ? 'Login to CRM' : 'Sign Up for CRM'}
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

      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16, marginBottom: 24 }}>
        <div>
          <label className="form-label">Email</label>
          <input
            type="email"
            className="form-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            maxLength={100}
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
            />
          </div>
        )}
        <button type="submit" className="btn btn-primary" style={{ marginTop: 8 }}>
          {isForgotPassword ? 'Send Reset Link' : isLogin ? 'Login' : 'Sign Up'}
        </button>
      </form>

      <div style={{ textAlign: 'center', marginBottom: 24, display: "flex", flexDirection: "column", gap: 8 }}>
        {!isForgotPassword && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setIsLogin(!isLogin); setError(''); setMsg(''); }}>
            {isLogin ? 'Need an account? Sign up' : 'Already have an account? Login'}
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setIsForgotPassword(!isForgotPassword); setError(''); setMsg(''); }}>
          {isForgotPassword ? 'Back to login' : 'Forgot your password?'}
        </button>
      </div>

    </div>
  );
}
