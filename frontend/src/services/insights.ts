import api from "./api";

export async function getPipelineInsights() {
  const response = await api.get("/pipeline-insights");
  return response.data;
}