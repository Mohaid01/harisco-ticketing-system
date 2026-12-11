# Harisco Ticketing System — Asset Timeline & Ticketing Enhancements Plan

**File:** `asset-timeline.md`  
**Modules:** `src/tabs/Inventory/`, `src/components/AssetDetails.tsx`, `src/components/TicketDetails.tsx`, `src/components/TicketList.tsx`, `src/components/Modals/NewTicketModal.tsx`  
**API:** `server/routes/inventory.ts`, `server/routes/tickets.ts`, `server/db.ts`  
**Status:** Planned (Awaiting implementation approval)

---

## 1. Overview & Confirmed Decisions

This document defines the complete implementation plan for the **Asset Timeline** lifecycle tracking system and its accompanying ticketing enhancements, maintaining full UI/UX consistency with the existing ticketing system (`Plus Jakarta Sans` / `JetBrains Mono`, corporate dark theme `#080d1a` / `#0f182e` / `#1b2640`, and `#0e529b` primary accent).

### Confirmed Design Decisions

1. **Asset Timeline UI Location**: Clicking an asset row in `InventoryTab` opens a dedicated **full-page 2-column Asset Details & Timeline view** (`/inventory/:id`), mirroring `TicketDetails` (`.details-layout`, circular Back button, left column details + timeline, right column actions + linked tickets).
2. **Ticket-to-Asset Resolution Prompt**: When an IT engineer clicks **Mark as Resolved** on any ticket, the UI prompts: _"Does this ticket need to be added to an Asset Timeline?"_
   - **Yes — Add to Asset Timeline**: IT selects/confirms the target Asset (`device_id`) and resolves; the backend atomically creates a `Repair/Maintenance` node on that asset's timeline recording the **ticket category** (`ticket.type`) and `ticket.id`.
   - **No — Resolve Only**: The ticket is marked `resolved` without creating an asset timeline node.
3. **Legacy `'closed'` Tickets**: No SQLite data migration of historical `'closed'` rows is needed. `'closed'` remains valid in the `tickets.status` `CHECK` constraint and renders as **Resolved** (green) in the UI; new resolutions write `'resolved'`.

---

## 2. Architecture Flow

```mermaid
flowchart LR
    T["IT Ticket (tickets)"] -->|"Mark as Resolved -> Prompt IT"| Q{"Add to Asset Timeline?"}
    Q -->|"Yes (Select / Confirm Asset)"| N["Auto-create Repair/Maintenance Node\n(ticket_id + ticket_category)"]
    Q -->|"No"| R["Ticket Resolved Only"]
    T -->|"Rejected / No Action Needed"| C["Ticket Closed (No Timeline Node)"]

    A["Asset (inventory)"] -->|"Register"| S["Stock Node"]
    S -->|"Assign"| AS["Assign Node"]
    AS -->|"Rotate (Holder A -> Holder B)"| RT["Rotate Node"]
    AS -->|"Un-Assign"| UA["Un-Assign Node"]

    S --> TL["asset_timeline_nodes"]
    AS --> TL
    RT --> TL
    UA --> TL
    N --> TL

    TL -->|"Most recent node only"| IMG["asset_timeline_images\n(uploads/asset-timeline/)"]
```

---

## 3. Database Schema & Migrations (`server/db.ts`)

### 3.1 `asset_timeline_nodes` Table

Tracks every lifecycle state transition for an IT device:

- `id TEXT PRIMARY KEY` (e.g., `atl-<timestamp>-<random>`)
- `asset_id TEXT NOT NULL` (references `inventory(id) ON DELETE CASCADE`)
- `node_type TEXT NOT NULL CHECK(node_type IN ('Stock', 'Assign', 'Rotate', 'Un-Assign', 'Repair/Maintenance'))`
- `title TEXT NOT NULL` (e.g., `"Registered in Stock"`, `"Assigned to Ali Khan"`, `"Rotated from Ali Khan to Sara Ahmed"`, `"Un-Assigned from Sara Ahmed"`, `"Repair/Maintenance — HCIT-TCK-42"`)
- `notes TEXT` (optional remarks, rotation reason, or ticket resolution message)
- `from_user_id TEXT`, `from_user_name TEXT`, `from_location TEXT` (populated on `Rotate` and `Un-Assign`)
- `to_user_id TEXT`, `to_user_name TEXT`, `to_entity TEXT`, `to_location TEXT`, `assignment_scope TEXT` (populated on `Assign` and `Rotate`)
- `ticket_id TEXT` (populated on `Repair/Maintenance`)
- `ticket_category TEXT` (stores ticket `type` at resolve time, e.g., `hardware`, `maintenance`, `upgrade`, `software`, `installation`, `email`, `others`)
- `performed_by_id TEXT NOT NULL`
- `performed_by_name TEXT NOT NULL`
- `created_at TEXT NOT NULL`
- Index: `CREATE INDEX IF NOT EXISTS idx_asset_timeline_asset_created ON asset_timeline_nodes(asset_id, created_at DESC)`

### 3.2 `asset_timeline_images` Table

Stores metadata for pictures uploaded to timeline nodes (files stored on disk via `multer` under `uploads/asset-timeline/`, matching `server/routes/document-generator.ts`):

- `id TEXT PRIMARY KEY`
- `node_id TEXT NOT NULL` (references `asset_timeline_nodes(id) ON DELETE CASCADE`)
- `asset_id TEXT NOT NULL`
- `file_name TEXT NOT NULL`
- `file_path TEXT NOT NULL`
- `mime_type TEXT NOT NULL`
- `file_size INTEGER NOT NULL`
- `uploaded_by_id TEXT NOT NULL`
- `uploaded_by_name TEXT NOT NULL`
- `uploaded_at TEXT NOT NULL`
- Index: `CREATE INDEX IF NOT EXISTS idx_asset_timeline_images_node ON asset_timeline_images(node_id)`

### 3.3 Startup Backfill for Existing Inventory

On `initDb()`, for any existing `inventory` record that has no rows in `asset_timeline_nodes`:

- Insert an initial `Stock` node using `created_at`.
- If the asset is currently `Assigned` (or `assignment_scope = 'entity'`), also insert an `Assign` node using `updated_at`.

### 3.4 `tickets` & `ticket_tagged_users` Schema Updates

1. **Update `tickets.status` CHECK constraint** (self-healing table rebuild in `db.ts` if `'rejected'` or `'no_action_needed'` is missing, preserving all existing rows including `'closed'` without altering their values):
   `status TEXT CHECK(status IN ('open', 'awaiting_it_approval', 'awaiting_manager_approval', 'awaiting_handover', 'resolved', 'rejected', 'no_action_needed', 'closed')) NOT NULL`
2. **Add columns to `tickets`** (via safe `ALTER TABLE` migrations):
   - `asset_id TEXT` (optional pre-linked or resolved-linked `inventory.id`)
   - `closure_reason TEXT` (optional reason/note for `rejected` / `no_action_needed` / `resolved`)
3. **Create `ticket_tagged_users` Table**:
   - `id INTEGER PRIMARY KEY AUTOINCREMENT`
   - `ticket_id TEXT NOT NULL` (references `tickets(id) ON DELETE CASCADE`)
   - `user_id TEXT NOT NULL`
   - `user_name TEXT NOT NULL`
   - `user_username TEXT`
   - `UNIQUE(ticket_id, user_id)`
   - Indexes on `ticket_id` and `user_id`.

---

## 4. Backend API & Business Logic

### 4.1 Inventory & Timeline Endpoints (`server/routes/inventory.ts`)

- **`POST /api/inventory` (Register Asset)**:
  - Creates a `Stock` timeline node automatically.
  - If registered with an immediate assignee (`user` or `entity` + `location`), immediately appends an `Assign` timeline node.
- **`PUT /api/inventory/:id/assign` & `PATCH /api/inventory/:id`**:
  - Transition from `Stocked` / unassigned -> `Assigned` / entity-assigned: inserts an `Assign` node.
  - Transition from `Assigned` -> `Stocked` (unassign): inserts an `Un-Assign` node capturing `from_user_id`, `from_user_name`, and `from_location`.
- **`POST /api/inventory/:id/rotate` (New)**:
  - Dedicated endpoint to rotate an already-assigned asset directly to a new user or entity/location without passing through `Stocked`.
  - Updates `inventory` (`assigned_user_id`, `assigned_user_name`, `entity`, `assignment_scope`, `location`, `updated_at`) and inserts a `Rotate` node recording both `from_*` and `to_*` details.
- **`GET /api/inventory/:id/timeline` (New)**:
  - Returns the asset record, ordered timeline nodes (newest first, with `isLatest: boolean`), each node's attached `images` array, and linked ticket summaries.
- **`POST /api/inventory/:id/timeline/:nodeId/images` (New)**:
  - IT role only (`it` / `factory_it`). Uses `multer` disk storage (`uploads/asset-timeline/`, `.jpg`, `.jpeg`, `.png`, `.webp`, max 10 MB per file).
  - **Strict Most-Recent-Node Enforcement**: Checks `SELECT id FROM asset_timeline_nodes WHERE asset_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1`. If `latest.id !== nodeId`, responds with `400 Bad Request` (`"Pictures can only be uploaded to the most recent node of the timeline."`).
- **`GET /api/inventory/timeline-images/:imageId` (New)**:
  - Authenticated endpoint streaming the image file from disk (`res.sendFile`).
- **`DELETE /api/inventory/:id/timeline/:nodeId/images/:imageId` (New)**:
  - IT role only; permitted only while `nodeId` is still the most recent node.

### 4.2 Ticket Endpoints (`server/routes/tickets.ts`)

- **`POST /api/tickets` & `PUT /api/tickets/:id`**:
  - Accept optional `taggedUserIds?: string[]` and `assetId?: string | null`.
  - Resolve and persist tagged users in `ticket_tagged_users` and `asset_id` on `tickets`.
- **`GET /api/tickets`**:
  - Return `taggedUsers` array and `assetId` / `assetDeviceId` on each ticket.
  - Update visibility filter:
    - `employee` / `non_hq_user`: `reporterId = ? OR id IN (SELECT ticket_id FROM ticket_tagged_users WHERE user_id = ?)`
    - `isDepartmentHead && department`: `reporterId IN (SELECT id FROM users WHERE department = ?) OR id IN (SELECT ticket_id FROM ticket_tagged_users WHERE user_id IN (SELECT id FROM users WHERE department = ?))`
  - This ensures when a Department Head raises a ticket on behalf of a department member and tags them, both the Department Head and the tagged employee can view and track the ticket.
- **`POST /api/tickets/:id/status`**:
  - Support closure statuses `resolved`, `rejected`, `no_action_needed` (validated by `ticketStatusSchema` in `server/schemas/index.ts`).
  - Accept optional `addToAssetTimeline?: boolean` and `assetId?: string | null` and `closureReason?: string`.
  - **When `status === 'resolved'` and `addToAssetTimeline === true` and `assetId` is provided**:
    - Validate that the asset exists in `inventory`.
    - Persist `tickets.asset_id = assetId`.
    - Auto-insert a `Repair/Maintenance` node in `asset_timeline_nodes` with `ticket_id = ticket.id`, `ticket_category = ticket.type`, `notes = actionMessage`, `performed_by_* = req.user`.
    - If `inventory.status === 'Under Repair'`, automatically restore `inventory.status` to `'Assigned'` (when `assigned_user_id` is set) or `'Stocked'` (otherwise).
  - **When `status === 'rejected'` or `'no_action_needed'`**:
    - Update `tickets.status` and `closure_reason`, append to `activity_logs`. Never create an Asset Timeline node.
  - Broadcast updates via SSE (`sseClients.broadcast`).

---

## 5. Frontend Design & Components (UI/UX Consistency)

### 5.1 Shared Types, Constants & CSS (`src/types.ts`, `src/constants.ts`, `src/index.css`)

- **Ticket Statuses**:
  - `resolved` (and legacy `closed`): Label `'Resolved'`, Green `#10b981`, bg `rgba(16, 185, 129, 0.12)`, border `rgba(16, 185, 129, 0.35)`
  - `rejected`: Label `'Rejected'`, Red `#ef4444`, bg `rgba(239, 68, 68, 0.12)`, border `rgba(239, 68, 68, 0.35)`
  - `no_action_needed`: Label `'No Action Needed'`, Yellow `#eab308`, bg `rgba(234, 179, 8, 0.12)`, border `rgba(234, 179, 8, 0.35)`
- **CSS Classes (`src/index.css`)**:
  - Add `.badge-resolved`, `.badge-rejected`, `.badge-no-action`, `.btn-warning` (yellow outline/hover matching `.btn-success` / `.btn-danger`), and mention tag pill `.ticket-mention-pill`.
- **Asset Timeline Types & Node Color Map**:
  - `AssetTimelineNodeType = 'Stock' | 'Assign' | 'Rotate' | 'Un-Assign' | 'Repair/Maintenance'`
  - Node visual tokens matching existing palette:
    - `Stock`: Slate (`#64748b`, `rgba(100, 116, 139, 0.12)`)
    - `Assign`: Corporate Blue (`#0e529b`, `rgba(14, 82, 155, 0.15)`)
    - `Rotate`: Cyan (`#06b6d4`, `rgba(6, 182, 212, 0.12)`)
    - `Un-Assign`: Purple (`#a855f7`, `rgba(168, 85, 247, 0.12)`)
    - `Repair/Maintenance`: Amber (`#f59e0b`, `rgba(245, 158, 11, 0.12)`) + Green `Resolved` / Ticket Category badge (`badge-type`) + clickable `JetBrains Mono` Ticket ID (`HCIT-TCK-X`).

### 5.2 Full-Page Asset Details & Timeline (`src/components/AssetDetails.tsx` + `src/App.tsx`)

- Routed at `/inventory/:id` when clicking a row in `InventoryTab` (replaces opening `InventoryDetailsModal` for row clicks).
- Uses the exact `.details-layout` 2-column grid and circular Back button header from `TicketDetails.tsx`:
  - **Left Column**:
    1. **Asset Overview Panel**: Device ID (`--font-mono`), SN/MAC, Manufacturer, Entity, Category badge, Status badge, current Assignee / Location, Details, and registration attachment preview.
    2. **Asset Lifecycle Timeline Panel**:
       - Uses `.timeline`, `.timeline-item`, `.timeline-icon-box`, `.timeline-details` styles from `ActivityLog.css` / `TicketDetails.tsx`.
       - Ordered newest-first; the first item is marked `"Latest Node"`.
       - Displays state badge, transition details (`From -> To` for Rotate, `Ticket ID + Ticket Category` for `Repair/Maintenance` with click-to-open ticket), actor, and timestamp.
       - **Most Recent Node Picture Upload**: Only the latest node shows an **Upload Picture** button (accepting image files, previewing thumbnails inside the node card, and opening a fullscreen lightbox on click). Historical nodes display their uploaded pictures read-only with lightbox support.
  - **Right Column**:
    1. **Asset Lifecycle Actions Panel** (IT only):
       - `Assign Asset` (when `Stocked`)
       - `Rotate Asset` (when `Assigned` or entity-assigned — opens `AssignInventoryModal` in Rotate mode)
       - `Un-Assign Asset` (when `Assigned` — confirms & unassigns back to `Stocked`)
       - `Status Update` (e.g., mark `Under Repair`, `Retired`, `Lost`)
    2. **Metadata & Linked Tickets Panel**: Created/Updated dates and quick links to all resolved repair/maintenance tickets for this asset.

### 5.3 Inventory Table & Modals (`src/tabs/Inventory/index.tsx`, `AssignInventoryModal.tsx`)

- Update `InventoryTab` actions column:
  - Add a **Rotate** button (`RefreshCw` / `Repeat` icon) on `Assigned` rows for IT alongside **Un-Assign**.
- Extend `AssignInventoryModal`:
  - Support `mode: 'assign' | 'rotate'`, showing _"Current Assignee: <name>"_ banner in Rotate mode and calling `POST /api/inventory/:id/rotate`.

### 5.4 Ticket Creation, User Tagging & Closure Flow

1. **`NewTicketModal.tsx` & `TicketDetails.tsx` (User Tagging in Ticket Content)**:
   - Add `@mention` autocomplete dropdown inside the Description `<textarea>`: typing `@` filters active users (Department Heads see their department members; IT/Managers/Executives see all active users).
   - Add a **"Tag Users (On Behalf Of)"** multi-select chip picker so Department Heads can tag department members without needing to type `@` manually.
   - Add an optional **"Related Asset / Device"** searchable selector (prioritizing assets assigned to the reporter or tagged users).
   - Fix the `maintenance` type field label in `NewTicketModal.tsx` (currently copy-pasted as `"Software List is required"` / `"N/A - Software Installation"`).
   - In `TicketDetails.tsx`:
     - Render tagged `@Name` mentions in Ticket Content as highlighted inline user pills (`.ticket-mention-pill`), and show a **Tagged Users** section and **Linked Asset** link in the right-hand Ticket Details panel.
2. **Closure Actions & Resolution Prompt (`TicketDetails.tsx` & `TicketList.tsx`)**:
   - In `TicketDetails.tsx` Approval Decisions panel (when IT can close):
     - **Mark as Resolved** (Green): Opens an inline/modal resolution prompt asking:
       1. _"Add this ticket to an Asset Timeline?"_ (`Yes` / `No`)
       2. If `Yes`: Select/confirm Asset (`device_id`, pre-filled if `ticket.assetId` was already selected) + optional resolution note.
     - **Reject** (Red): Prompts for rejection reason and updates status to `rejected`.
     - **No Action Needed** (Yellow): Prompts for note and updates status to `no_action_needed`.
   - In `TicketList.tsx`:
     - Render status badges for **Resolved** (green), **Rejected** (red), and **No Action Needed** (yellow) (with legacy `closed` displaying as **Resolved**).
     - Update the Status filter dropdown to include `Resolved`, `Rejected`, and `No Action Needed`.
     - Update the `Closed` metric card to count all terminal closure states (`resolved`, `closed`, `rejected`, `no_action_needed`) with a concise sub-breakdown (`Resolved · Rejected · No Action`).

---

## 6. Files to Modify / Create

| Layer                      | File                                                                                                                                       | Summary of Changes                                                                                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DB                         | `server/db.ts`                                                                                                                             | Add `asset_timeline_nodes`, `asset_timeline_images`, `ticket_tagged_users`; add `asset_id` & `closure_reason` to `tickets`; update `tickets.status` CHECK constraint; backfill initial asset timeline nodes. |
| Backend Types & Validation | `server/types/index.ts`, `server/schemas/index.ts`                                                                                         | Add timeline node/image types, ticket tagging & asset-linkage types, closure statuses (`resolved`, `rejected`, `no_action_needed`).                                                                          |
| Backend Routes             | `server/routes/inventory.ts`                                                                                                               | Auto-create `Stock`/`Assign`/`Un-Assign` nodes; add `POST /:id/rotate`, `GET /:id/timeline`, `POST/DELETE /:id/timeline/:nodeId/images`, `GET /timeline-images/:imageId`.                                    |
| Backend Routes             | `server/routes/tickets.ts`                                                                                                                 | Persist `taggedUserIds` & `assetId`; update `GET /api/tickets` visibility for tagged users; handle `resolved` + `addToAssetTimeline` auto-node creation, `rejected`, and `no_action_needed`.                 |
| Frontend Types & Styles    | `src/types.ts`, `src/constants.ts`, `src/index.css`, `src/tabs/Inventory/Inventory.css`                                                    | Add new statuses/colors, asset timeline types/colors, mention pill styles, timeline image grid styles.                                                                                                       |
| Frontend Assets            | `src/components/AssetDetails.tsx` _(New)_, `src/tabs/Inventory/index.tsx`, `src/components/Modals/AssignInventoryModal.tsx`, `src/App.tsx` | Add `/inventory/:id` route & full-page Asset Timeline view with most-recent-node photo upload; add Rotate workflow.                                                                                          |
| Frontend Tickets           | `src/components/Modals/NewTicketModal.tsx`, `src/components/TicketDetails.tsx`, `src/components/TicketList.tsx`, `src/App.tsx`             | Add `@mention` user tagging & asset picker, ticket closure buttons (`Resolved` / `Rejected` / `No Action Needed`), and resolve-time Asset Timeline prompt modal.                                             |

---

## 7. Verification Checklist

1. `npm run typecheck`, `npm run lint`, and `npm run build` pass with zero errors.
2. Existing SQLite data loads cleanly: legacy `closed` tickets render as green **Resolved**, and existing inventory items receive backfilled `Stock` / `Assign` timeline nodes.
3. Asset lifecycle transitions (`Stock` -> `Assign` -> `Rotate` -> `Un-Assign`) create accurate nodes in `asset_timeline_nodes`.
4. Resolving a ticket prompts IT whether to add it to an Asset Timeline:
   - Choosing **Yes** creates a `Repair/Maintenance` node on the selected asset with `ticket_category` and `ticket_id`.
   - Choosing **No**, **Rejected**, or **No Action Needed** does not create a node.
5. Image upload succeeds on the **most recent** node and is rejected (`400`) on older nodes; images render in the timeline and open in the fullscreen lightbox.
6. Department Head can tag department users via `@mention` or the tag selector in Ticket Content; tagged users see the ticket in their queue and render as styled pills.
