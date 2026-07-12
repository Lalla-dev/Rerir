import React, { useState } from 'react';
import { supabase } from '../lib/supabase';
import { Eye, EyeOff, Loader2 } from 'lucide-react';

// Friendly error mapper
function getFriendlyError(err: any): string {
  if (!err) return "An unknown error occurred.";
  const msg = err.message || err.toString();
  if (msg.includes("Invalid login credentials")) return "We couldn't find an account with that email and password.";
  if (msg.includes("User already registered")) return "An account with this email already exists.";
  if (msg.includes("weak_password")) return "Your password is too weak. Please use at least 8 characters.";
  if (msg.includes("Failed to fetch")) return "Network error. Please check your internet connection.";
  if (msg.includes("rate_limit")) return "Too many attempts. Please try again later.";
  return msg;
}

export default function AuthPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLogin, setIsLogin] = useState(true);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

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
      setIsLoading(true);
      if (isForgotPassword) {
        const { error } = await supabase.auth.resetPasswordForEmail(email);
        if (error) throw error;
        setMsg('Password reset email sent! Please check your inbox.');
        setIsForgotPassword(false);
      } else if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        if (password.length < 8) {
          setError('Password must be at least 8 characters long.');
          setIsLoading(false);
          return;
        }
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        setMsg('Check your email for the confirmation link.');
      }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } catch (err: any) {
      setError(getFriendlyError(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="auth-layout">
      {/* Left Branding Panel */}
      <div className="auth-brand">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
          <div style={{
            width: '40px', height: '40px',
            background: 'white',
            borderRadius: '10px',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: '18px', fontWeight: 800, color: '#18181b',
            letterSpacing: '-0.05em'
          }}>
            R
          </div>
          <h1 style={{ fontSize: '3rem', letterSpacing: '-0.03em', margin: 0, color: 'white' }}>Rerir</h1>
        </div>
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
            <div aria-live="assertive" style={{ background: 'var(--c-red-bg)', color: 'var(--c-red)', padding: 12, borderRadius: 6, marginBottom: 16, fontSize: "0.9rem", border: "1px solid rgba(220, 38, 38, 0.2)" }}>
              {error}
            </div>
          )}
          {msg && (
            <div aria-live="polite" style={{ background: 'var(--c-green-bg)', color: 'var(--c-green)', padding: 12, borderRadius: 6, marginBottom: 16, fontSize: "0.9rem", border: "1px solid rgba(22, 163, 74, 0.2)" }}>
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
                <div style={{ position: "relative" }}>
                  <input
                    type={showPassword ? "text" : "password"}
                    className="form-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={isLogin ? 1 : 8}
                    maxLength={128}
                    style={{ width: '100%', paddingRight: 40 }}
                  />
                  <button 
                    type="button" 
                    onClick={() => setShowPassword(!showPassword)}
                    style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", color: "var(--c-ink-3)", cursor: "pointer" }}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>
            )}
            <button type="submit" className="btn btn-primary" disabled={isLoading} style={{ marginTop: 8, padding: '12px', fontSize: '1rem', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              {isLoading && <Loader2 size={16} className="animate-spin" />}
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
