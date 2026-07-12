import { useEffect, useState } from "react";
import { integrationsApi, IntegrationStatus } from "../services/integrations";
import { showToast } from "../components/shared";
import { Plug } from "lucide-react";

export default function Integrations() {
  const [integrations, setIntegrations] = useState<IntegrationStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchIntegrations = async () => {
    try {
      const data = await integrationsApi.getStatus();
      setIntegrations(data);
    } catch (err) {
      console.error("Failed to load integrations", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchIntegrations();
  }, []);

  const handleConnectSample = async () => {
    setActionLoading("sample-workspace");
    try {
      await integrationsApi.connectSampleWorkspace();
      await fetchIntegrations();
    } catch (err) {
      console.error("Failed to connect sample workspace", err);
      showToast("error", "Failed to connect sample workspace.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleDisconnect = async (provider: string) => {
    setActionLoading(provider);
    try {
      await integrationsApi.disconnect(provider);
      await fetchIntegrations();
    } catch (err) {
      console.error(`Failed to disconnect ${provider}`, err);
      showToast("error", `Failed to disconnect ${provider}.`);
    } finally {
      setActionLoading(null);
    }
  };

  const handleConnectReal = () => {
    showToast("info", "Live OAuth is disabled in this environment. Please connect the Sample Workspace to populate Demo Data.");
  };

  if (loading) {
    return <div className="integrations-page" style={{ textAlign: "center", color: "var(--c-ink-3)" }}>Loading Integrations...</div>;
  }

  return (
    <div className="integrations-page">
      <div className="page-head">
        <h1 className="page-title">Integrations</h1>
        <p className="page-desc">Connect your communication tools to enable automatic background sync.</p>
      </div>

      <div className="integrations-list">
        {integrations.map((int) => (
          <div 
            key={int.id} 
            className={`integration-card ${
              int.is_first_class && int.status !== 'connected' ? 'integration-card--recommended' : ''
            }`}
          >
            <div className="integration-card__main">
              <div className="integration-card__icon">
                {int.icon || <Plug size={24} color="var(--c-ink-3)" />}
              </div>
              <div>
                <h3 className="integration-card__title-row">
                  <span>{int.name}</span>
                  {int.is_first_class && <span className="integration-card__badge">Recommended</span>}
                </h3>
                <p className="integration-card__desc">{int.description}</p>
                
                {int.status === "connected" && (
                  <div className="integration-card__status">
                    <span className="status-dot"></span>
                    <span className="status-text">Connected</span>
                    {int.last_synced_at && (
                      <span className="status-time">
                        • Last synced: {new Date(int.last_synced_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="integration-card__actions">
              {int.status === "connected" ? (
                <>
                  {int.id === 'sample-workspace' && (
                    <button 
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        try {
                          await integrationsApi.syncSampleWorkspace();
                          showToast("success", "Sample data sync triggered!");
                        } catch(e) {
                          showToast("error", "Sync failed.");
                        }
                      }}
                    >
                      Sync Now
                    </button>
                  )}
                  <button 
                    className="btn btn-ghost btn-sm" style={{ color: "var(--c-red)" }}
                    onClick={() => handleDisconnect(int.id)}
                    disabled={actionLoading === int.id}
                  >
                    {actionLoading === int.id ? "..." : "Disconnect"}
                  </button>
                </>
              ) : (
                <button 
                  className={`btn btn-sm ${int.is_first_class ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => int.id === 'sample-workspace' ? handleConnectSample() : handleConnectReal()}
                  disabled={actionLoading === int.id}
                >
                  {actionLoading === int.id ? "Connecting..." : "Connect"}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
