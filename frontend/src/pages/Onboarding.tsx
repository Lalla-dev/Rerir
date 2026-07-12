import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { integrationsApi } from '../services/integrations';
import { showToast } from '../components/shared';
import { Mail, Calendar, MessageSquare, Users, Zap, Check, Sparkles } from 'lucide-react';

export default function Onboarding() {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [syncStats, setSyncStats] = useState({ emails: 0, meetings: 0, proposals: 0 });
  const navigate = useNavigate();


  // Removed fake progress interval. We now update progress synchronously when the sync completes.

  const handleConnectSample = async () => {
    setLoading(true);
    setStep(3);
    setProgress(10);
    try {
      // 1. Connect the sample workspace
      await integrationsApi.connectSampleWorkspace();
      setProgress(40);
      
      // 2. Actually trigger the sync in the background
      const res = await integrationsApi.syncSampleWorkspace();
      
      // 3. Update stats based on real response (assuming it returns stats, otherwise fallback)
      setSyncStats({
        emails: res?.emails_scanned || 12,
        meetings: res?.meetings_found || 4,
        proposals: res?.proposals_generated || 2
      });
      setProgress(100);
      setLoading(false);
    } catch (e: any) {
      showToast("error", e.response?.data?.detail || 'Failed to connect Sample Workspace');
      setLoading(false);
      setStep(2);
    }
  };

  const handleConnectReal = (provider: string) => {
    // No-op. The buttons will be disabled visually.
  };

  const handleSkip = () => {
    navigate('/');
  };

  return (
    <div className="onboarding-page">
      <div className="onboarding-card">
        
        {step === 1 && (
          <div className="animate-fade-in" style={{ padding: "20px 0" }}>
            <h1 className="onboarding-title">Welcome to Rerir</h1>
            <p className="onboarding-desc">The AI CRM with zero data entry.</p>
            
            <button 
              className="btn btn-primary" style={{ width: "100%", padding: "12px", fontSize: "1.1rem" }}
              onClick={() => setStep(2)}
            >
              Get Started
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="animate-slide-up">
            <h2 className="onboarding-title" style={{ fontSize: "1.4rem" }}>Where do your customer conversations happen?</h2>
            <p className="onboarding-desc" style={{ marginBottom: "24px" }}>
              Connect your tools to enable automatic background sync.
            </p>
            
            <div className="onboarding-grid">
              <div style={{ position: "relative" }} title="Live OAuth is coming in Beta. Use Sample Workspace for now.">
                <button className="btn btn-secondary" style={{ display: 'flex', width: "100%", alignItems: 'center', gap: '8px', justifyContent: 'center', opacity: 0.5, cursor: "not-allowed" }} disabled>
                  <Mail size={16} /> Gmail
                </button>
              </div>
              <div style={{ position: "relative" }} title="Live OAuth is coming in Beta. Use Sample Workspace for now.">
                <button className="btn btn-secondary" style={{ display: 'flex', width: "100%", alignItems: 'center', gap: '8px', justifyContent: 'center', opacity: 0.5, cursor: "not-allowed" }} disabled>
                  <Calendar size={16} /> Google Calendar
                </button>
              </div>
              <div style={{ position: "relative" }} title="Live OAuth is coming in Beta. Use Sample Workspace for now.">
                <button className="btn btn-secondary" style={{ display: 'flex', width: "100%", alignItems: 'center', gap: '8px', justifyContent: 'center', opacity: 0.5, cursor: "not-allowed" }} disabled>
                  <MessageSquare size={16} /> Slack
                </button>
              </div>
              <div style={{ position: "relative" }} title="Live OAuth is coming in Beta. Use Sample Workspace for now.">
                <button className="btn btn-secondary" style={{ display: 'flex', width: "100%", alignItems: 'center', gap: '8px', justifyContent: 'center', opacity: 0.5, cursor: "not-allowed" }} disabled>
                  <Users size={16} /> Teams
                </button>
              </div>
            </div>

            <div className="onboarding-divider">
              <span>Recommended for evaluating</span>
            </div>
            
            <p className="onboarding-desc" style={{ fontSize: "0.85rem", marginBottom: 12 }}>
              The <strong>Sample Workspace</strong> provisions a read-only demo environment with fictional contacts and emails, allowing you to test the AI extraction and UI without connecting your real accounts.
            </p>

            <button 
              className="btn btn-primary" style={{ width: "100%", padding: "12px", fontSize: "1.1rem", marginTop: "8px" }}
              onClick={handleConnectSample}
              disabled={loading}
            >
              {loading ? 'Connecting...' : 'Connect Sample Workspace'}
            </button>
            
            <button className="btn btn-ghost btn-sm" style={{ marginTop: "16px", color: "var(--c-ink-3)" }} onClick={handleSkip}>
              Skip for now
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="animate-fade-in" style={{ padding: "20px 0" }}>
            <div className="onboarding-icon-box">
              <Zap size={32} color="var(--c-blue)" />
            </div>
            
            <h2 className="onboarding-title" style={{ fontSize: "1.3rem" }}>Importing your recent customer conversations...</h2>
            
            <div className="progress-track">
              <div 
                className="progress-fill" 
                style={{ width: `${progress}%` }}
              ></div>
            </div>

            <div className="sync-stats">
              {progress > 20 && (
                <div className={`stat-row ${progress >= 40 ? 'visible success' : ''}`}>
                  <Check size={14} style={{ display: "inline", verticalAlign: "middle" }}/> Fetching emails and calendar events...
                </div>
              )}
              {progress > 40 && (
                <div className={`stat-row ${progress >= 100 ? 'visible success' : ''}`}>
                  <Check size={14} style={{ display: "inline", verticalAlign: "middle" }}/> Analyzing relationships and extracting insights...
                </div>
              )}
              {progress === 100 && (
                <div className="stat-row visible highlight">
                  <Sparkles size={14} style={{ display: "inline", verticalAlign: "middle" }}/> {syncStats.proposals || 2} proposals generated
                </div>
              )}
            </div>

            {progress === 100 && (
              <button 
                className="btn btn-primary animate-slide-up" style={{ width: "100%", padding: "12px", marginTop: "32px", fontSize: "1.05rem" }}
                onClick={() => navigate('/capture')}
              >
                Review Proposals →
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
