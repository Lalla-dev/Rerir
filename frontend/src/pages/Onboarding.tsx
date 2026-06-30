import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

export default function Onboarding() {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLoadDemo = async () => {
    setLoading(true);
    try {
      await api.post('/api/onboarding/load-demo');
      navigate('/');
    } catch (e) {
      console.error(e);
      alert('Failed to load demo workspace');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async (mode: 'demo' | 'production') => {
    setLoading(true);
    try {
      const res = await api.post('/api/v2/integrations/google/auth', { mode });
      if (mode === 'demo') {
        alert('Connected in Demo Mode successfully!');
        // We do not skip here, they can still "Load Demo Workspace" or "Skip"
      } else {
        // Not reached normally due to backend rejection
        alert(res.data.url);
      }
    } catch (e: any) {
      alert(e.response?.data?.detail || 'Failed to connect');
    } finally {
      setLoading(false);
    }
  };

  const handleSkip = () => {
    navigate('/');
  };

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'var(--c-bg)', color: 'var(--c-ink)'
    }}>
      <div className="card" style={{ width: 500, padding: 40, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 24 }}>
        
        {step === 1 && (
          <>
            <h1 style={{ margin: 0, fontSize: '2rem', letterSpacing: '-0.03em' }}>Welcome to Rerir</h1>
            <p style={{ margin: 0, color: 'var(--c-ink-2)', fontSize: '1.1rem' }}>
              The AI-powered Relationship Intelligence CRM.
            </p>
            <p style={{ margin: 0, color: 'var(--c-ink-3)', fontSize: '0.9rem' }}>
              What CRM do you use today?
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <button className="btn btn-ghost" onClick={() => setStep(2)}>Salesforce</button>
              <button className="btn btn-ghost" onClick={() => setStep(2)}>HubSpot</button>
              <button className="btn btn-ghost" onClick={() => setStep(2)}>Pipedrive</button>
              <button className="btn btn-ghost" onClick={() => setStep(2)}>Other / None</button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2 style={{ margin: 0, fontSize: '1.5rem', letterSpacing: '-0.02em' }}>Connect your data</h2>
            <p style={{ margin: 0, color: 'var(--c-ink-2)' }}>
              To get the most out of Rerir, you need data. You can sync your Google account or load our pre-built Demo Workspace to explore immediately.
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 16 }}>
              <button className="btn btn-secondary" onClick={() => handleGoogleAuth('demo')} disabled={loading}>
                Connect Google Workspace (Demo Mode)
              </button>
              <button className="btn btn-ghost" onClick={() => handleGoogleAuth('production')} disabled={loading}>
                Connect Google Workspace (Production)
              </button>
              <button 
                className="btn btn-primary" 
                onClick={handleLoadDemo}
                disabled={loading}
                style={{ padding: '12px 16px', fontSize: '1.1rem', marginTop: 16 }}
              >
                {loading ? 'Loading Demo Workspace...' : 'Load Demo Workspace (Recommended)'}
              </button>
              <button className="btn btn-ghost btn-sm" onClick={handleSkip} style={{ marginTop: 8 }}>
                Skip for now
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
