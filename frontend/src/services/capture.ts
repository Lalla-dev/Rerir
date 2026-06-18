import api from "./api";

export async function addMemory(payload: {
  contact: string;
  text: string;
  category: string;
  tags: string[];
  source?: string;
}) {
  const response = await api.post("/memory", payload);
  return response.data;
}

export async function addMeeting(payload: {
  contact: string;
  notes: string;
  summary?: string;
  risks?: string;
  requests?: string;
  objections?: string;
  next_actions?: string;
  source?: string;
}) {
  const response = await api.post("/meeting", payload);
  return response.data;
}

export async function addFollowup(payload: {
  contact: string;
  task: string;
  due_date: string;
  priority: string;
  source?: string;
}) {
  const response = await api.post("/followup", payload);
  return response.data;
}

export async function addDeal(payload: {
  contact: string;
  title: string;
  value: number;
  stage: string;
  source?: string;
}) {
  const response = await api.post("/deal", payload);
  return response.data;
}
