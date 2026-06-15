import api from "./api";

export type MeetingAnalysis = {
  contact: string;
  summary: string;
  concerns: string[];
  requested_items: string[];
  followup_actions: string[];
  deal_signals: string[];
  proposed_deal?: { title: string; value: number; stage: string } | null;
};

export async function processMeeting(payload: {
  contact: string;
  transcript: string;
}): Promise<MeetingAnalysis> {
  const response = await api.post("/meeting/process", payload);
  return response.data;
}

// Re-uses the existing capture service functions for "Save to CRM"
export { addMeeting, addMemory, addFollowup } from "./capture";
