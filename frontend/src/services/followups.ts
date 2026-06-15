import api from "./api";

export async function getFollowups() {
  const response = await api.get("/followups");
  return response.data;
}

export async function updateFollowupStatus(
  id: string,
  status: string
) {
  const response = await api.put(
    `/followup/${id}/status`,
    { status }
  );

  return response.data;
}

export async function deleteFollowup(id: string) {
  const response = await api.delete(
    `/followup/${id}`
  );

  return response.data;
}

export async function updateFollowup(
  id: string,
  payload: {
    contact: string;
    task: string;
    due_date: string;
    priority: string;
    status: string;
    description?: string;
    notes?: { text: string; date: string }[];
    created_at?: string | null;
    completed_at?: string | null;
    modification_history?: { field: string; old: string; new: string; date: string }[];
  }
) {
  const response = await api.put(`/followup/${id}`, payload);
  return response.data;
}