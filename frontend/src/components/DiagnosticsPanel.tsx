import { useState, useEffect } from 'react';
import api from '../services/api';
import { supabase } from '../lib/supabase';

export default function DiagnosticsPanel() {
  const [diagnostics, setDiagnostics] = useState({
    backend: 'loading',
    health: 'loading',
    user: 'loading',
    supabase: 'loading',
    qdrant: 'loading',
    apiUrl: import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
  });

  const [isVisible, setIsVisible] = useState(import.meta.env.DEV); // Only show in development mode

  useEffect(() => {
    if (!isVisible) return;

    const runDiagnostics = async () => {
      let sbStatus = 'disconnected';
      let userStatus = 'disconnected';
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
          sbStatus = 'connected';
          userStatus = session.user.email || 'connected';
        } else {
          sbStatus = 'disconnected (no session)';
        }
      } catch {
        sbStatus = 'error';
      }

      let beStatus = 'disconnected';
      let hStatus = 'disconnected';
      let qStatus = 'disconnected';

      try {
        const res = await api.get('/health');
        if (res.data) {
          beStatus = 'connected';
          hStatus = res.data.status === 'ok' ? 'connected' : res.data.status;
          qStatus = res.data.subsystems?.qdrant === 'ok' ? 'connected' : 'error';
        }
      } catch {
        beStatus = 'error';
        hStatus = 'error';
        qStatus = 'unknown';
      }

      setDiagnostics(prev => ({
        ...prev,
        backend: beStatus,
        health: hStatus,
        user: userStatus,
        supabase: sbStatus,
        qdrant: qStatus
      }));
    };

    runDiagnostics();
    const interval = setInterval(runDiagnostics, 5000);
    return () => clearInterval(interval);
  }, [isVisible]);

  if (!isVisible) return null;

  const getStatusColor = (status: string) => {
    if (status === 'connected' || status.includes('@')) return 'var(--c-green)';
    if (status === 'loading') return 'var(--c-amber)';
    return 'var(--c-red)';
  };

  return (
    <div style={{
      position: 'fixed',
      bottom: 20,
      right: 20,
      backgroundColor: 'rgba(0, 0, 0, 0.85)',
      color: 'white',
      padding: '16px',
      borderRadius: '12px',
      fontFamily: 'monospace',
      fontSize: '0.8rem',
      zIndex: 9999,
      boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      minWidth: '250px'
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', borderBottom: '1px solid #444', paddingBottom: '8px' }}>
        <strong style={{ fontSize: '0.9rem' }}>Startup Diagnostics</strong>
        <button onClick={() => setIsVisible(false)} style={{ background: 'none', border: 'none', color: '#888', cursor: 'pointer' }}>✕</button>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>API URL:</span>
          <span style={{ color: '#aaa' }}>{diagnostics.apiUrl}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Backend Status:</span>
          <span style={{ color: getStatusColor(diagnostics.backend) }}>{diagnostics.backend}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Health Endpoint:</span>
          <span style={{ color: getStatusColor(diagnostics.health) }}>{diagnostics.health}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Supabase Status:</span>
          <span style={{ color: getStatusColor(diagnostics.supabase) }}>{diagnostics.supabase}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Qdrant Status:</span>
          <span style={{ color: getStatusColor(diagnostics.qdrant) }}>{diagnostics.qdrant}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>Current User:</span>
          <span style={{ color: getStatusColor(diagnostics.user), maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{diagnostics.user}</span>
        </div>
      </div>
    </div>
  );
}
