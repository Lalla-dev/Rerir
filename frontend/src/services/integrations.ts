import api from "./api";

export interface IntegrationStatus {
  id: string;
  name: string;
  description: string;
  status: "connected" | "disconnected" | "syncing" | "error";
  last_synced_at?: string | null;
  icon?: string;
  is_first_class?: boolean; // Used to highlight the Sample Workspace
}

export const integrationsApi = {
  getStatus: async (): Promise<IntegrationStatus[]> => {
    const res = await api.get("/api/v2/integrations/status");
    return res.data;
  },

  connectSampleWorkspace: async (): Promise<void> => {
    const res = await api.post("/api/v2/integrations/sample-workspace/connect");
    return res.data;
  },

  syncSampleWorkspace: async (): Promise<any> => {
    const res = await api.post("/api/v2/integrations/sample-workspace/sync");
    return res.data;
  },

  disconnect: async (provider: string): Promise<void> => {
    const res = await api.post(`/api/v2/integrations/disconnect/${provider}`);
    return res.data;
  },
};
