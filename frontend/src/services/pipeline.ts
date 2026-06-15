import api from "./api";
import { invalidateByPrefix } from "./cachedFetch";
import { invalidateContactCache } from "./workspace";

export async function getPipeline() {
  const response = await api.get("/pipeline");
  return response.data;
}

export async function createDeal(payload: { contact: string; title: string; value: number; stage: string }) {
  const response = await api.post("/deal", payload);
  invalidateByPrefix("pipeline-insights");
  invalidateContactCache(payload.contact);
  return response.data;
}

export async function updateDealStage(dealId: string, stage: string, contactName?: string) {
  const response = await api.put(`/deal/${dealId}/stage`, { stage });
  
  // Invalidate pipeline insights global cache
  invalidateByPrefix("pipeline-insights");
  
  // Invalidate specific contact's workspace cache if provided
  if (contactName) {
    invalidateContactCache(contactName);
  }
  
  return response.data;
}
