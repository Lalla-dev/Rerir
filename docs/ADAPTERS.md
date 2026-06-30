# Event-Driven Adapter Architecture

This document describes the Phase 3 architecture for external ingestion into Rerir.

## Core Philosophy
1. **Adapters only normalize.** They do not contain business logic. They do not write to Postgres or Qdrant directly.
2. **The Capture Engine is the sole source of truth.** All business logic, contact resolution, proposal generation, and entity mapping happen in `process_capture`.
3. **Decoupled Side-Effects (Event Bus).** The Capture Engine does not trigger emails, metrics, or syncs. It publishes a `capture.committed` event. Other systems subscribe to this event.

## Architecture

```mermaid
flowchart TD
    N[n8n Webhook] --> |JSON| WA(Generic Webhook Adapter)
    M[Meet Extension] --> |JSON| MA(Google Meet Adapter)
    G[Gmail Push] --> |JSON| GA(Gmail Adapter)
    C[Calendar Hook] --> |JSON| CA(Calendar Adapter)
    
    WA --> |CaptureRequest| CE[Capture Engine: process_capture]
    MA --> |CaptureRequest| CE
    GA --> |CaptureRequest| CE
    CA --> |CaptureRequest| CE
    
    CE --> |Store in DB| DB[(PostgreSQL)]
    CE -.-> |Event: capture.committed| EB{Event Bus}
    
    EB --> RS[Relationship Score Handler]
    EB --> AN[Analytics Handler]
    EB --> NT[Notifications Handler]
```

## Adding a New Integration
To integrate a new tool (e.g., Salesforce, LinkedIn):
1. Create a new subclass of `BaseAdapter`.
2. Implement `normalize(payload) -> CaptureRequest`.
3. Expose it via a new route in `backend/api/v2/ingest.py`.
4. Rerir automatically handles the rest (AI proposals, review UI, relationship scoring).

## Observability
Check `GET /api/v2/ingest/diagnostics/adapters` to view the health, latency, and success rates of all adapters in real-time.
