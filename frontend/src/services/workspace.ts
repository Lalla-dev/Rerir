import api from "./api";
import { cachedFetch, invalidateByPrefix } from "./cachedFetch";
import type { RelationshipContextData } from "../types";

export async function getWorkspace(contactName: string) {
  const key = `workspace:${contactName}`;
  return cachedFetch(key, async () => {
    const response = await api.get(
      `/contact/${encodeURIComponent(contactName)}/workspace`
    );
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

export async function getRelationshipContext(contactName: string) {
  const response = await api.get(`/contact/${encodeURIComponent(contactName)}/relationship-context`);
  return response.data;
}

export async function saveRelationshipContext(contactName: string, payload: RelationshipContextData) {
  const response = await api.post(`/contact/${encodeURIComponent(contactName)}/relationship-context`, payload);
  return response.data;
}

export async function composeEmailV2(contactName: string, req: { mode: string; tone: string; length: string; custom_instructions?: string }) {
  const response = await api.post(`/contact/${encodeURIComponent(contactName)}/email/compose`, req);
  return response.data;
}

export async function saveEmailToTimeline(contactName: string, payload: { subject: string; body: string; mode: string }) {
  const response = await api.post(`/contact/${encodeURIComponent(contactName)}/email/save`, payload);
  invalidateContactCache(contactName);
  return response.data;
}

/**
 * Fetches the dated timeline for a contact.
 * The workspace endpoint drops created_at from its timeline events;
 * this endpoint returns them with proper timestamps.
 */
export async function getTimeline(contactName: string) {
  const key = `timeline:${contactName}`;
  return cachedFetch(key, async () => {
    const response = await api.get(
      `/contact/${encodeURIComponent(contactName)}/timeline`
    );
    return response.data as { contact: string; timeline: { id: string; type: string; content: string; created_at: string | null }[] };
  });
}

/**
 * Invalidate all cached data for a specific contact.
 * Call after saving a memory, meeting, followup, or deal.
 */
export function invalidateContactCache(contactName: string): void {
  invalidateByPrefix(`workspace:${contactName}`);
  invalidateByPrefix(`rel-score:${contactName}`);
  invalidateByPrefix(`timeline:${contactName}`);
}

export async function updateMemory(id: string, payload: { contact: string; text: string; category: string; tags: string[]; created_at: string | null }) {
  const response = await api.put(`/memory/${id}`, payload);
  return response.data;
}

export async function deleteMemory(id: string) {
  const response = await api.delete(`/memory/${id}`);
  return response.data;
}

export async function updateMeeting(id: string, payload: { contact: string; notes: string; created_at: string | null; summary?: string; risks?: string; requests?: string; objections?: string; next_actions?: string }) {
  const response = await api.put(`/meeting/${id}`, payload);
  return response.data;
}

export async function deleteMeeting(id: string) {
  const response = await api.delete(`/meeting/${id}`);
  return response.data;
}

export async function updateDeal(id: string, payload: { title: string; value: number; stage: string }) {
  const response = await api.put(`/deal/${id}`, payload);
  return response.data;
}

export async function deleteDeal(id: string) {
  const response = await api.delete(`/deal/${id}`);
  return response.data;
}

export async function updateFollowup(id: string, payload: { task: string; due_date: string; priority: string; company?: string; contact?: string; status: string }) {
  const response = await api.put(`/followup/${id}`, payload);
  return response.data;
}

export async function updateFollowupStatus(id: string, status: string) {
  const response = await api.put(`/followup/${id}/status`, { status });
  return response.data;
}

export async function deleteFollowup(id: string) {
  const response = await api.delete(`/followup/${id}`);
  return response.data;
}
