# NetPulse – Detailed Architecture & Implementation Blueprint

**Architecture proposal v1.0** | Hybrid deployment | Single-company MVP

We will design **NetPulse** as a production-oriented network infrastructure intelligence platform, using:

- **Frontend:** React.js (JavaScript / JSX)
- **Backend:** Python + FastAPI
- **Network Collector:** Python
- **Primary database:** PostgreSQL
- **Time-series monitoring:** TimescaleDB
- **Cache and messaging:** Redis
- **Physical visualization:** Konva.js / SVG
- **Logical visualization:** React Flow
- **Deployment:** Docker
- **Communication:** REST APIs + WebSockets + secure outbound collector communication

The architecture will support automatic network discovery and manual infrastructure documentation together.

> **Important architectural decision:** NetPulse will have a single source of truth for infrastructure, but two different visualization engines. The floor plan and network topology must never maintain separate, conflicting device records.

---

## 1. Final architecture decisions

| Decision | Selected approach |
| --- | --- |
| Deployment | Hybrid |
| Initial customer | One company |
| Initial sites | One primary office, schema supports multiple sites |
| Network discovery | Automatic + manual |
| Collector | On-premises Python agent |
| Cloud backend | FastAPI |
| Frontend | React JavaScript |
| Database | PostgreSQL + TimescaleDB |
| Network discovery | SNMPv3, LLDP, CDP, ARP, ICMP |
| Topology engine | Graph generated from normalized records |
| Floor-plan engine | SVG / Konva |
| Live updates | WebSockets |
| AI | Not required for MVP |
| Device configuration | Read-only monitoring initially |

### 1.1 Product architecture principles

1. A physical device and its logical network identity must refer to the same device record.
2. Discovered information must be distinguishable from manually entered information.
3. Never assume a physical cable connection simply because two network devices communicate.
4. Network health and physical infrastructure documentation are separate concerns.
5. The collector must continue collecting during temporary cloud outages.
6. Root-cause analysis must use topology and monitoring evidence, not just LLM-generated assumptions.

---

## 2. High-level system architecture

**On-premises (Company network):**
- Router / Firewall, Switches, Servers, Workstations
- **NetPulse Collector (Local agent):** Discovery, SNMP polling, ICMP, Topology, Local queue, Event forwarding
- Communicates via **Outbound HTTPS / TLS + Collector authentication**

**Cloud control plane:**
- **Central backend:** FastAPI REST API, Collector Gateway, Topology Engine, Health Engine, Incident Engine, WebSocket Gateway
- **Data layer:** PostgreSQL (infrastructure & relationships), TimescaleDB (monitoring history), Redis (cache & events)
- **React dashboard:** Office floor maps, Network topology, Live monitoring, Device inventory, Incidents, Reports

### Communication flow

The collector initiates communication with the cloud. The cloud does not need to establish inbound connections to the company's private network.

1. Collector registers with NetPulse.
2. Collector receives its authorized discovery configuration.
3. Collector discovers devices and gathers monitoring information.
4. Collector sends observations to the cloud.
5. Backend validates and stores the information.
6. Topology and health services process the updates.
7. React receives changes through WebSockets.

---

## 3. Repository structure

Monorepo layout keeping frontend, backend, and collector separate while sharing API contracts and documentation:

```text
netpulse/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/ (App.jsx, routes.jsx, providers.jsx)
│   │   ├── components/ (common/, layout/, devices/, status/, charts/)
│   │   ├── features/ (dashboard/, sites/, floorplans/, network-topology/, devices/, connections/, monitoring/, incidents/, collectors/, settings/)
│   │   ├── services/ (api.js, websocket.js, auth.js)
│   │   ├── hooks/, stores/, utils/, styles/
│   ├── package.json
│   └── Dockerfile
├── backend/
│   ├── app/
│   │   ├── main.py, config.py
│   │   ├── api/v1/ (auth.py, sites.py, floors.py, floorplans.py, devices.py, interfaces.py, connections.py, topology.py, monitoring.py, incidents.py, collectors.py)
│   │   ├── core/ (security.py, permissions.py, exceptions.py, logging.py)
│   │   ├── models/, schemas/, repositories/
│   │   ├── services/ (discovery_service.py, topology_service.py, health_service.py, correlation_service.py, incident_service.py, impact_service.py)
│   │   ├── websocket/, workers/, tests/
│   ├── alembic/
│   ├── requirements.txt
│   └── Dockerfile
├── collector/
│   ├── app/
│   │   ├── main.py, config.py
│   │   ├── discovery/ (scanner.py, snmp_discovery.py, lldp_discovery.py, cdp_discovery.py, arp_discovery.py, mac_table.py)
│   │   ├── monitoring/ (icmp_monitor.py, interface_monitor.py, device_monitor.py, metrics.py)
│   │   ├── topology/ (builder.py, correlator.py)
│   │   ├── transport/ (client.py, authentication.py, uploader.py)
│   │   ├── storage/ (local_queue.py, checkpoint.py)
│   │   └── tests/
│   ├── requirements.txt
│   └── Dockerfile
├── shared/
│   ├── contracts/ (discovery-events.schema.json, device.schema.json, topology.schema.json)
│   └── constants/
├── infrastructure/docker/ (nginx/, postgres/, redis/, collector/)
├── docs/ (architecture/, api/, database/, discovery/, security/, deployment/)
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

**Repository design rules:**
- Frontend owns presentation and interaction; never communicates directly with SNMP devices.
- Backend owns business logic and infrastructure records (modular monolith in FastAPI).
- Collector owns communication with internal network devices; no frontend-specific logic.
- Shared contracts define how collector data reaches the backend.

---

## 4. Database architecture

NetPulse distinguishes between: a physical location, a physical device, a network interface, a physical cable, a logical network connection, and a monitoring observation.

### 4.1 Database entities
- **Organization & physical infrastructure:** `organizations`, `sites`, `floors`, `rooms`, `physical_locations`, `floorplans`
- **Network inventory:** `devices`, `interfaces`, `vlans`, `ip_addresses`, `collectors`, `credentials`
- **Connectivity & discovery:** `connections`, `cables`, `discovery_observations`, `device_dependencies`
- **Monitoring & incidents:** `device_metrics`, `interface_metrics`, `incidents`, `incident_events`, `health_snapshots`

### 4.2 Core database schema (PostgreSQL + SQLAlchemy 2.x + Alembic)

- **Organization & floor management:** Normalized coordinates (`0` to `1`) in `physical_locations` (`x`, `y`, `width`, `height`) so floor plans render consistently across screen sizes.
- **Network inventory:** `devices` -> `interfaces` -> `ip_addresses`; `vlans` & `device_vlans`; `collectors`. Switch ports are interfaces belonging to a device, not independent devices.
- **Physical infrastructure:** `physical_assets` (patch panels, wall outlets, racks, cabinets), `physical_ports`, `physical_connections`, `device_locations`.
- **Unified connectivity model:**
  - `connection_points` (`id`, `interface_id`, `physical_port_id`, `created_at` — constraint ensuring exactly one of `interface_id` or `physical_port_id` is populated).
  - `connections` (`id`, `source_point_id`, `target_point_id`, `connection_type` [physical/logical], `discovery_source` [LLDP/CDP/MAC/manual], `confidence` [confirmed/high/inferred/unknown], `status`, `last_verified_at`).
- **Monitoring & incidents:** `device_metrics` and `interface_metrics` as TimescaleDB hypertables (raw: 7–30 days, 5-min aggregates: 90 days, daily availability: 1 year). `discovery_observations` retained as historical evidence.

---

## 5. Collector architecture

Independent Python application (`collector-data/` with SQLite `collector.db`, `logs/`, `certificates/`, `config/`):
- **Components:** Discovery manager, SNMP engine (PySNMP), LLDP engine, CDP engine, ARP engine, MAC table engine, ICMP monitor, Interface monitor, Topology builder, Local queue (SQLite), Cloud uploader.
- **Polling intervals:** Device heartbeat (30s), Interface status (30–60s), Interface counters (60s), MAC forwarding table (5m), LLDP neighbor refresh (5–15m), Device inventory refresh (15m), Full network discovery (Daily), Manual discovery (On demand).
- **Security:** Unique collector identity, short-lived tokens, encrypted credential storage, signed collector config, explicit subnet allowlists, read-only SNMPv3 credentials (never exposed to React), idempotent `event_id` for retries.

---

## 6. Backend architecture – FastAPI

Modular monolith organized around domain services:
- `Auth service`, `Site service`, `Floor-plan service`, `Device service`, `Discovery service`, `Topology service`, `Health service`, `Incident service`, `Impact service`, `Collector service`.
- **Topology engine:** Distinguishes physical cable links, logical switch adjacency, VLAN membership, routing relationships, and device dependency relationships. Caches topology versions and regenerates on infrastructure relationship changes.

---

## 7. API contracts (`/api/v1`)

- **Auth & Org:** `/auth/login`, `/auth/refresh`, `/auth/me`, `/organization`
- **Sites & Floors:** `/sites`, `/sites/{site_id}/floors`, `/floors/{floor_id}/floorplans`, `/floors/{floor_id}/locations`, `/locations/{location_id}`
- **Devices:** `/devices`, `/devices/{device_id}/interfaces`, `/connections`, `/metrics`, `/location`, `/path`
- **Discovery:** `/discovery/scans` (`PENDING -> RUNNING -> COMPLETED | FAILED | PARTIAL`), `/discovery/observations`, `/discovery/reconcile`, `/discovery/unmatched`
- **Topology:** `/topology/logical`, `/topology/physical`, `/topology/combined`, `/topology/path/{device_id}`, `/topology/impact/{device_id}`, `/topology/neighbors/{device_id}`
- **Monitoring:** `/monitoring/overview`, `/monitoring/devices`, `/monitoring/interfaces`, `/monitoring/metrics/{device_id}`, `/monitoring/availability`, `/monitoring/configuration`
- **Incidents:** `/incidents`, `/incidents/{incident_id}/acknowledge`, `/resolve`, `/impact`, `/timeline`
- **Collectors:** `/collectors/register`, `/collectors/heartbeat`, `/collectors/config`, `/collectors/observations/batch`, `/collectors/ack`, `/collectors/{collector_id}/rotate-token`
- **WebSockets:** `/ws/v1/monitoring` emitting delta events (`device.status.changed`, `interface.status.changed`, `connection.status.changed`, `incident.created`, `incident.updated`, `topology.changed`, `collector.status.changed`).

---

## 8. Frontend architecture

- **Physical View (Konva.js / SVG):** Layered canvas (background floor plan, rooms/infrastructure, interaction layer) with normalized coordinates stored in `physical_locations`.
- **Logical View (React Flow):** Custom nodes (`RouterNode`, `FirewallNode`, `SwitchNode`, `ServerNode`, `EndpointNode`), `PhysicalEdge` / `LogicalEdge`, path tracing, upstream/downstream highlighting. (Evaluate Cytoscape.js for >1000-node scale later.)
- **Unified Troubleshooting View:** Combines floor-plan location, device info, switch port, physical connection, logical path to WAN, current health, historical metrics, and incident info.
- **State management:** React Context (auth/config), Zustand (shared UI state), TanStack Query (REST fetching/caching), WebSocket client (live events).

---

## 9. Monitoring & root-cause engine

1. **Layer 1 – Device health:** ICMP availability, latency, packet loss, SNMP reachability, CPU/memory.
2. **Layer 2 – Interface health:** Admin/oper status, link flapping, in/out errors, discards, bandwidth utilization, speed/duplex.
3. **Layer 3 – Dependency & incident intelligence:** Configurable failure thresholds; health statuses (`Online`, `Degraded`, `Offline`, `Unknown`, `Maintenance`); downstream impact correlation considering redundant uplinks, VLAN boundaries, stale observations, and maintenance windows.

---

## 10. Docker deployment & reliability

- **Cloud bundle:** `frontend`, `backend`, `postgres` (`timescale/timescaledb:latest-pg17`), `redis` (`redis:7-alpine`).
- **On-prem collector bundle:** `netpulse-collector` with `collector_data` volume and `network_mode: host` (or explicit bridge routing), minimum capabilities, outbound-only HTTPS.
- **Hybrid reliability:** Local SQLite queuing during cloud outages, checkpoint recovery on restart, idempotent event ingestion, stale collector status indicators in UI.

---

## 11. Development roadmap (9 phases) & MVP targets

- **Phases 1–9:** Foundation (`NP-001`–`NP-010`) -> Physical mapping (`NP-011`–`NP-020`) -> Device inventory (`NP-021`–`NP-030`) -> Collector & discovery (`NP-031`–`NP-045`) -> Logical topology (`NP-046`–`NP-055`) -> Live monitoring (`NP-056`–`NP-065`) -> Incident intelligence (`NP-066`–`NP-075`) -> Unified troubleshooting (`NP-076`–`NP-085`) -> Production hardening (`NP-086`–`NP-095`).
- **MVP Performance Targets:** Dashboard load < 3s, heartbeat 30s, failure detection 60–120s, topology response < 2s for 500 nodes, search < 500ms.
- **Core MVP workflow to validate first:** Search PC -> Locate PC on office floor plan -> Identify wall outlet -> Identify patch panel -> Identify switch and port -> Trace upstream network -> Display live health.
