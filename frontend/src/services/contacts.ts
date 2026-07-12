import api from "./api";

// ─── Types ────────────────────────────────────────────────────────────────────
export interface Contact {
  id: string;
  tenant_id: string;
  canonical_name: string;
  name: string;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  company: string | null;
  linkedin_url: string | null;
  timezone: string | null;
  location: string | null;
  company_id: string | null;
  owner_id: string | null;
  created_by: string | null;
  last_interaction_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ContactCreatePayload {
  canonical_name: string;
  email?: string;
  phone?: string;
  job_title?: string;
  linkedin_url?: string;
  timezone?: string;
  location?: string;
}

export interface ContactUpdatePayload {
  canonical_name?: string;
  email?: string;
  phone?: string;
  job_title?: string;
}

// ─── API Calls ────────────────────────────────────────────────────────────────

/**
 * Fetches contacts from the V2 Postgres-backed API.
 * Falls back to the legacy V1 Qdrant endpoint if V2 fails,
 * returning string[] wrapped as Contact[] for backward compatibility.
 */
export async function getContacts(params?: {
  limit?: number;
  offset?: number;
  sort_by?: string;
  sort_desc?: boolean;
  search?: string;
}): Promise<Contact[]> {
  try {
    const response = await api.get("/api/v2/contacts", { params });
    return response.data;
  } catch {
    // Fallback to legacy V1 endpoint if V2 is unavailable
    // This ensures zero downtime during the migration
    const response = await api.get("/contacts");
    const names: string[] = response.data;
    return names.map((name) => ({
      id: name, // BRIDGE: Using name as ID for legacy compatibility
      tenant_id: "",
      canonical_name: name,
      email: null,
      phone: null,
      job_title: null,
      linkedin_url: null,
      timezone: null,
      location: null,
      company_id: null,
      owner_id: null,
      created_by: null,
      last_interaction_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
  }
}

export async function createContact(payload: ContactCreatePayload): Promise<Contact> {
  const response = await api.post("/api/v2/contacts", payload);
  return response.data;
}

export async function updateContact(id: string, payload: ContactUpdatePayload): Promise<Contact> {
  const response = await api.put(`/api/v2/contacts/${id}`, payload);
  return response.data;
}

export async function deleteContact(id: string): Promise<void> {
  await api.delete(`/api/v2/contacts/${id}`);
}