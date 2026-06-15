import api from "./api";

export type CalendarEvent = {
  id: string;
  title: string;
  start_time: string;
  end_time: string;
  attendees: string[];
  description: string;
  location: string;
};

export async function getCalendarStatus(): Promise<{ connected: boolean; account: string | null }> {
  const r = await api.get("/calendar/status");
  return r.data;
}

export async function getCalendarAuthUrl(): Promise<{ auth_url: string }> {
  const r = await api.get("/calendar/auth");
  return r.data;
}

export async function getCalendarEvents(maxResults = 20): Promise<CalendarEvent[]> {
  const r = await api.get("/calendar/events", { params: { max_results: maxResults } });
  return r.data;
}

export async function disconnectCalendar(): Promise<void> {
  await api.delete("/calendar/disconnect");
}
