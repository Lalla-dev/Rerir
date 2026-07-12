import api from "./api";
import { cachedFetch } from "./cachedFetch";

export async function getContacts() {
  const response = await api.get("/contacts");
  return response.data;
}

export async function getDeals() {
  const response = await api.get("/deals");
  return response.data;
}

export async function getFollowups() {
  const response = await api.get("/followups");
  return response.data;
}

export async function getPipeline() {
  const response = await api.get("/pipeline");
  return response.data;
}

export async function getPipelineInsights() {
  return cachedFetch("pipeline-insights", async () => {
    const response = await api.get("/pipeline-insights");
    return response.data;
  });
}

export async function getRelationshipScore(contactName: string) {
  const key = `rel-score:${contactName}`;
  return cachedFetch(key, async () => {
    const response = await api.get(
      `/contact/${encodeURIComponent(contactName)}/relationship-score`
    );
    return response.data;
  });
}

export async function getGlobalStats() {
  const response = await api.get("/api/stats");
  return response.data;
}

export async function getFeed() {
  const response = await api.get("/api/v2/capture/feed");
  return response.data.items;
}
