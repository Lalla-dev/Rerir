import api from "./api";

export interface DataStudioEdit {
  id: string;
  updates: Record<string, unknown>;
}

export interface AICommandResponse {
  diff: string; // The diff format returned by Gemini
}

export async function getEntityData(entity: string): Promise<Record<string, unknown>[]> {
  const { data } = await api.get(`/data-studio/${entity}`);
  return data;
}

export async function createEntityData(entity: string, payload: Record<string, unknown>): Promise<{ status: string; id: string; created_at: string }> {
  const { data } = await api.post(`/data-studio/${entity}`, payload);
  return data;
}

export async function deleteEntityData(entity: string, id: string): Promise<{ status: string }> {
  const { data } = await api.delete(`/data-studio/${entity}/${id}`);
  return data;
}

export async function patchEntityData(entity: string, edits: DataStudioEdit[]): Promise<{ status: string; count: number }> {
  const { data } = await api.patch(`/data-studio/${entity}`, edits);
  return data;
}

export async function postAiCommand(entity: string, command: string): Promise<AICommandResponse> {
  const { data } = await api.post(`/data-studio/ai/command`, { entity, command });
  return data;
}

export async function importCsvData(payload: { 
  rows: { data: Record<string, unknown> }[];
  import_mode: "skip" | "update" | "create";
  dry_run: boolean;
}): Promise<{ imported: number; updated: number; skipped: number; errors: string[] }> {
  const { data } = await api.post(`/data-studio/import/csv`, payload);
  return data;
}
