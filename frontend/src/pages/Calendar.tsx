import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  getCalendarStatus, getCalendarAuthUrl,
  getCalendarEvents, disconnectCalendar,
  type CalendarEvent,
} from "../services/calendar";

// ─── helpers ──────────────────────────────────────────────────────────────────

function fmt(iso: string, opts: Intl.DateTimeFormatOptions) {
  try { return new Intl.DateTimeFormat(undefined, opts).format(new Date(iso)); } catch { return iso; }
}
const fmtDate = (iso: string) => fmt(iso, { weekday:"short", month:"short", day:"numeric" });
const fmtTime = (iso: string) => fmt(iso, { hour:"numeric", minute:"2-digit", hour12:true });

function daysFromNow(iso: string) {
  const now = new Date(); now.setHours(0,0,0,0);
  const d   = new Date(iso); d.setHours(0,0,0,0);
  return Math.ceil((d.getTime() - now.getTime()) / 86400000);
}

function groupByDate(events: CalendarEvent[]): [string, CalendarEvent[]][] {
  const map = new Map<string, CalendarEvent[]>();
  for (const e of events) {
    const k = fmtDate(e.start_time);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(e);
  }
  return Array.from(map.entries());
}

// ─── EventCard ────────────────────────────────────────────────────────────────

function EventCard({ event, selected, onClick }: { event: CalendarEvent; selected: boolean; onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      className={`card card-sm${selected ? " selected-event" : ""}`}
      style={{
        display: "flex", gap: 14, cursor: "pointer",
        borderColor: selected ? "var(--c-ink)" : "var(--c-border)",
        background: selected ? "var(--c-subtle)" : "var(--c-surface)",
        transition: "border-color 0.12s, background 0.12s",
      }}
    >
      <div style={{ flexShrink: 0, width: 64, textAlign: "right" as const }}>
        <div style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--c-ink)" }}>{fmtTime(event.start_time)}</div>
        <div style={{ fontSize: "0.72rem", color: "var(--c-ink-3)", marginTop: 2 }}>{fmtTime(event.end_time)}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: "0.88rem", fontWeight: 600, color: "var(--c-ink)", marginBottom: 4, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
          {event.title}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" as const }}>
          {event.location && <span style={{ fontSize: "0.72rem", color: "var(--c-ink-3)" }}>{event.location}</span>}
          {event.attendees.length > 0 && <span style={{ fontSize: "0.72rem", color: "var(--c-ink-3)" }}>{event.attendees.length} attendee{event.attendees.length !== 1 ? "s" : ""}</span>}
        </div>
      </div>
    </div>
  );
}

// ─── EventDetail ──────────────────────────────────────────────────────────────

function EventDetail({ event, onClose }: { event: CalendarEvent; onClose: () => void }) {
  const durMin = Math.round((new Date(event.end_time).getTime() - new Date(event.start_time).getTime()) / 60000);
  const dur    = durMin >= 60 ? `${Math.floor(durMin/60)}h${durMin%60?` ${durMin%60}m`:""}` : `${durMin}m`;

  return (
    <div className="card" style={{ width: 300, flexShrink: 0, alignSelf: "flex-start", position: "sticky", top: 0 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
        <h3 style={{ margin: 0, lineHeight: 1.35, flex: 1, paddingRight: 8 }}>{event.title}</h3>
        <button className="btn btn-ghost btn-xs" onClick={onClose} style={{ padding: "0 4px", fontSize: 16, lineHeight: 1 }}>×</button>
      </div>

      <div style={{ display: "grid", gap: 10, marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--c-ink-3)", textTransform: "uppercase" as const, letterSpacing: "0.06em", marginBottom: 3 }}>Date & Time</div>
          <div style={{ fontSize: "0.82rem", fontWeight: 500, color: "var(--c-ink)" }}>{fmtDate(event.start_time)}</div>
          <div style={{ fontSize: "0.78rem", color: "var(--c-ink-3)" }}>{fmtTime(event.start_time)} – {fmtTime(event.end_time)} · {dur}</div>
        </div>
        {event.location && (
          <div>
            <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--c-ink-3)", textTransform: "uppercase" as const, letterSpacing: "0.06em", marginBottom: 3 }}>Location</div>
            <div style={{ fontSize: "0.82rem", color: "var(--c-ink-2)" }}>{event.location}</div>
          </div>
        )}
      </div>

      {event.attendees.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--c-ink-3)", textTransform: "uppercase" as const, letterSpacing: "0.06em", marginBottom: 8 }}>Attendees</div>
          <div style={{ display: "grid", gap: 6 }}>
            {event.attendees.map((a, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <div className="avatar avatar-sm">{a.charAt(0).toUpperCase()}</div>
                <span style={{ fontSize: "0.78rem", color: "var(--c-ink-2)" }}>{a}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {event.description && (
        <div>
          <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--c-ink-3)", textTransform: "uppercase" as const, letterSpacing: "0.06em", marginBottom: 6 }}>Notes</div>
          <p style={{ margin: 0, fontSize: "0.8rem", lineHeight: 1.65, color: "var(--c-ink-2)" }}>{event.description}</p>
        </div>
      )}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function Calendar() {
  const [searchParams] = useSearchParams();
  const [connected,     setConnected]     = useState(false);
  const [account,       setAccount]       = useState<string | null>(null);
  const [events,        setEvents]        = useState<CalendarEvent[]>([]);
  const [selected,      setSelected]      = useState<CalendarEvent | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [connectLoading,setConnectLoading]= useState(false);
  const [eventsError,   setEventsError]   = useState<string | null>(null);
  const [statusError,   setStatusError]   = useState<string | null>(null);

  async function checkStatus() {
    setStatusLoading(true); setStatusError(null);
    try {
      const s = await getCalendarStatus();
      setConnected(s.connected); setAccount(s.account);
      if (s.connected) loadEvents();
    } catch(err:unknown) { const e = err as { message?: string }; setStatusError(e?.message ?? "Failed to check status"); }
    finally { setStatusLoading(false); }
  }

  async function loadEvents() {
    setEventsLoading(true); setEventsError(null);
    try { setEvents(await getCalendarEvents()); }
    catch(err:unknown) { const e = err as { response?: { data?: { detail?: string } }, message?: string }; setEventsError(e?.response?.data?.detail ?? e?.message ?? "Failed to load events"); }
    finally { setEventsLoading(false); }
  }

  async function handleConnect() {
    setConnectLoading(true);
    try { const { auth_url } = await getCalendarAuthUrl(); window.location.href = auth_url; }
    catch(err:unknown) { const e = err as { message?: string }; setStatusError(e?.message ?? "Failed"); setConnectLoading(false); }
  }

  async function handleDisconnect() {
    await disconnectCalendar();
    setConnected(false); setAccount(null); setEvents([]); setSelected(null);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/set-state-in-effect
  useEffect(() => { checkStatus(); }, [searchParams.get("connected")]);

  const grouped = groupByDate(events);

  return (
    <div>
      {/* Header */}
      <div className="page-head" style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
        <div>
          <h1 className="page-title">Calendar</h1>
          <p className="page-desc">Upcoming customer meetings</p>
        </div>

        {/* Connection controls */}
        {statusLoading ? (
          <div className="skel" style={{ width: 150, height: 32, borderRadius: 6 }} />
        ) : connected ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div className="connected-pill">
              <div className="connected-dot" />
              <span>{account ?? "Connected"}</span>
            </div>
            <button className="btn btn-secondary btn-sm" onClick={loadEvents} disabled={eventsLoading}>
              {eventsLoading ? "Refreshing…" : "Refresh"}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={handleDisconnect}>Disconnect</button>
          </div>
        ) : (
          <button className="btn btn-primary" onClick={handleConnect} disabled={connectLoading}>
            {connectLoading ? "Connecting…" : "Connect Google Calendar"}
          </button>
        )}
      </div>

      {statusError && (
        <div className="error-box" style={{ marginBottom: 16 }}>
          <span>{statusError}</span>
          <button className="btn btn-xs btn-danger" onClick={checkStatus}>Retry</button>
        </div>
      )}

      {/* Not connected */}
      {!statusLoading && !connected && !statusError && (
        <div className="card" style={{ textAlign: "center", padding: "56px 20px" }}>
          <div style={{ fontSize: "2rem", opacity: 0.25, marginBottom: 14 }}>▦</div>
          <h3 style={{ marginBottom: 8 }}>No calendar connected</h3>
          <p style={{ marginBottom: 24, maxWidth: 320, marginLeft: "auto", marginRight: "auto" }}>
            Connect your Google Calendar to see upcoming customer meetings alongside your CRM data.
          </p>
          <button className="btn btn-primary" onClick={handleConnect} disabled={connectLoading}>
            {connectLoading ? "Connecting…" : "Connect Google Calendar"}
          </button>
          <p className="page-desc" style={{ marginTop: 12, fontSize: "0.72rem" }}>Mock mode — click to simulate the OAuth flow</p>
        </div>
      )}

      {/* Connected: event list + detail */}
      {connected && (
        <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
          {/* Event list */}
          <div style={{ flex: 1, minWidth: 0 }}>
            {eventsLoading && (
              <div style={{ display: "grid", gap: 8 }}>
                {[1,2,3,4].map(i => (
                  <div key={i} className="card card-sm" style={{ display: "flex", gap: 14 }}>
                    <div style={{ width: 64 }}><div className="skel" style={{ height: 12, marginBottom: 6 }} /><div className="skel" style={{ height: 10, width: "60%" }} /></div>
                    <div style={{ flex: 1 }}><div className="skel" style={{ height: 14, width: "70%", marginBottom: 8 }} /><div className="skel" style={{ height: 11, width: "40%" }} /></div>
                  </div>
                ))}
              </div>
            )}

            {eventsError && (
              <div className="error-box">
                <span>{eventsError}</span>
                <button className="btn btn-xs btn-danger" onClick={loadEvents}>Retry</button>
              </div>
            )}

            {!eventsLoading && !eventsError && events.length === 0 && (
              <div className="empty">
                <div className="empty-icon">▦</div>
                <div className="empty-title">No upcoming events</div>
                <p className="empty-desc">No events found in your calendar.</p>
              </div>
            )}

            {!eventsLoading && !eventsError && events.length > 0 && (
              <div className="fade-in">
                <p style={{ fontSize: "0.78rem", color: "var(--c-ink-3)", marginBottom: 12 }}>
                  {events.length} upcoming event{events.length !== 1 ? "s" : ""}
                </p>
                {grouped.map(([, dayEvents]) => {
                  const days = daysFromNow(dayEvents[0].start_time);
                  const dayLabel = days === 0 ? "Today" : days === 1 ? "Tomorrow" : fmtDate(dayEvents[0].start_time);
                  const urgency  = days <= 1 ? "badge-amber" : "badge-neutral";
                  return (
                    <div key={dayEvents[0].id} style={{ marginBottom: 20 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                        <span style={{ fontSize: "0.82rem", fontWeight: 600, color: "var(--c-ink)" }}>{fmtDate(dayEvents[0].start_time)}</span>
                        <span className={`badge ${urgency}`}>{dayLabel}</span>
                      </div>
                      <div style={{ display: "grid", gap: 6 }}>
                        {dayEvents.map(ev => (
                          <EventCard
                            key={ev.id}
                            event={ev}
                            selected={selected?.id === ev.id}
                            onClick={() => setSelected(selected?.id === ev.id ? null : ev)}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detail panel */}
          {selected && <EventDetail event={selected} onClose={() => setSelected(null)} />}
        </div>
      )}
    </div>
  );
}
