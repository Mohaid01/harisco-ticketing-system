import crypto from 'crypto';
import { Router } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';

import type {
  ApiAuthRequest,
  ApiResponse,
  AuthRequest,
  AssignInventoryRequestBody,
  AssignInventoryResponse,
  AssetTimelineNodeResponse,
  AssetTimelineResponse,
  CreateAssetTimelineNodeRequestBody,
  CreateInventoryRequestBody,
  DbAssetTimelineImage,
  DbAssetTimelineNode,
  DbInventory,
  DbTicket,
  InventoryResponse,
  InventoriesResponse,
  TicketResponse,
  UpdateInventoryRequestBody,
} from '../types/index.ts';

import { getDb } from '../db.ts';
import { authenticateToken } from '../middleware/auth.ts';
import { sseClients } from '../middleware/sse.ts';
import {
  assetTimelineNodeSchema,
  assignInventorySchema,
  createInventorySchema,
  updateInventorySchema,
} from '../schemas/index.ts';
import logger from '../utils/logger.ts';

const router = Router();

// Ensure upload directory exists
const TIMELINE_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'asset-timeline');
// eslint-disable-next-line security/detect-non-literal-fs-filename
if (!fs.existsSync(TIMELINE_UPLOAD_DIR)) {
// eslint-disable-next-line security/detect-non-literal-fs-filename
  fs.mkdirSync(TIMELINE_UPLOAD_DIR, { recursive: true });
}

const timelineStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, TIMELINE_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${crypto.randomUUID()}`;
    const ext = path.extname(file.originalname);
    cb(null, `${uniqueSuffix}${ext}`);
  },
});

const uploadTimelineImage = multer({
  storage: timelineStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (['.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, JPEG, PNG, and WEBP images are allowed.'));
    }
  },
});

async function resolveUserAcrossTables(db: ReturnType<typeof getDb>, userId: string) {
  let u = await db.get<{ id: string; name: string }>('SELECT id, name FROM users WHERE id = ? AND is_active != 0', [
    userId,
  ]);
  if (!u) {
    u = await db.get<{ id: string; name: string }>(
      'SELECT id, name FROM factory_users WHERE id = ? AND is_active != 0',
      [userId]
    );
  }
  if (!u) {
    u = await db.get<{ id: string; name: string }>(
      'SELECT id, name FROM external_users WHERE id = ? AND is_active != 0',
      [userId]
    );
  }
  return u;
}

// Business rule: each user can only be assigned one device of each category.
// Returns the conflicting device if one exists, otherwise null.
// excludeId is the device being reassigned (so it doesn't conflict with itself).
async function checkOneDevicePerCategoryPerUser(
  db: ReturnType<typeof getDb>,
  userId: string,
  category: string,
  excludeId?: string
) {
  const query = excludeId
    ? 'SELECT id, device_id, category FROM inventory WHERE assigned_user_id = ? AND category = ? AND id != ? AND status = ?'
    : 'SELECT id, device_id, category FROM inventory WHERE assigned_user_id = ? AND category = ? AND status = ?';
  const params = excludeId ? [userId, category, excludeId, 'Assigned'] : [userId, category, 'Assigned'];
  const conflict = await db.get<{ id: string; device_id: string; category: string }>(query, params);
  return conflict ?? null;
}

export async function createTimelineNode(db: ReturnType<typeof getDb>, node: CreateAssetTimelineNodeRequestBody) {
  const id = `atl-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const createdAt = node.created_at || new Date().toISOString();

  await db.run(
    `INSERT INTO asset_timeline_nodes (
        id, asset_id, node_type, title, notes,
        from_user_id, from_user_name, from_location,
        to_user_id, to_user_name, to_entity, to_location, assignment_scope,
        ticket_id, ticket_category,
        performed_by_id, performed_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      node.asset_id,
      node.node_type,
      node.title,
      node.notes ?? null,
      node.from_user_id ?? null,
      node.from_user_name ?? null,
      node.from_location ?? null,
      node.to_user_id ?? null,
      node.to_user_name ?? null,
      node.to_entity ?? null,
      node.to_location ?? null,
      node.assignment_scope ?? null,
      node.ticket_id ?? null,
      node.ticket_category ?? null,
      node.performed_by_id,
      node.performed_by_name,
      createdAt,
    ]
  );

  return id;
}

// GET /api/inventory — list inventory (with optional ?status= filter)
router.get('/', authenticateToken, async (req: AuthRequest, res: ApiResponse<InventoriesResponse>) => {
  const statusFilter = req.query.status as string | undefined;

  const validStatuses = ['Stocked', 'Assigned', 'Under Repair', 'Retired', 'Lost', 'Disposed'];
  if (statusFilter && !validStatuses.includes(statusFilter)) {
    return res.status(400).json({ error: 'Invalid status filter.' });
  }

  try {
    const db = getDb();
    const queryParams: (string | undefined)[] = [];
    let query = 'SELECT * FROM inventory';

    if (statusFilter) {
      query += ' WHERE status = ?';
      queryParams.push(statusFilter);
    }

    query += ' ORDER BY created_at DESC';

    const inventory = await db.all<DbInventory[]>(query, queryParams);
    return res.json(inventory);
  } catch (error) {
    logger.error('Failed to fetch inventory:', error);
    return res.status(500).json({ error: 'Failed to retrieve inventory.' });
  }
});

// POST /api/inventory — create a new inventory record
router.post(
  '/',
  authenticateToken,
  async (req: ApiAuthRequest<CreateInventoryRequestBody>, res: ApiResponse<InventoryResponse>) => {
    if (req.user?.role !== 'it') {
      return res.status(403).json({ error: 'Forbidden. Inventory management requires IT role.' });
    }

    const parsed = createInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message || 'Invalid inventory data.' });
    }

    const {
      company,
      entity,
      category,
      details,
      device_id,
      sn_mac_address,
      assigned_user_id,
      assignment_scope,
      location,
      attachment,
    } = parsed.data;

    try {
      const db = getDb();

      // Uniqueness pre-check
      const existingDevice = await db.get<{ id: string }>('SELECT id FROM inventory WHERE device_id = ?', [device_id]);
      if (existingDevice) {
        return res.status(409).json({ error: 'Device ID already exists.' });
      }

      const existingSnMac = await db.get<{ id: string }>('SELECT id FROM inventory WHERE sn_mac_address = ?', [
        sn_mac_address,
      ]);
      if (existingSnMac) {
        return res.status(409).json({ error: 'SN/MAC Address already exists.' });
      }

      const timestamp = new Date().toISOString();
      const id = `inv-${Date.now()}`;
      let status: DbInventory['status'] = 'Stocked';
      let assigned_user_name: string | null = null;
      let scope: 'user' | 'entity' | null = null;

      if (assignment_scope === 'entity') {
        // Infrastructure device assigned to entity pool
        scope = 'entity';
        status = 'Stocked';
      } else if (assigned_user_id) {
        const assignee = await resolveUserAcrossTables(db, assigned_user_id);
        if (!assignee) {
          return res.status(400).json({ error: 'Assigned user not found or inactive.' });
        }
        status = 'Assigned';
        assigned_user_name = assignee.name;
        scope = 'user';

        // One device per category per user
        const conflict = await checkOneDevicePerCategoryPerUser(db, assigned_user_id, category);
        if (conflict) {
          return res.status(409).json({
            error: `User already has an assigned ${category} (${conflict.device_id}). Each user can only have one device per category.`,
          });
        }
      }

      await db.run(
        `INSERT INTO inventory (
            id, company, entity, category, details, device_id, sn_mac_address, status,
            assigned_user_id, assigned_user_name, assignment_scope, location, attachment, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          company,
          entity,
          category,
          details,
          device_id,
          sn_mac_address,
          status,
          assigned_user_id ?? null,
          assigned_user_name,
          scope,
          location ?? null,
          attachment ?? null,
          timestamp,
          timestamp,
        ]
      );

      // Auto-create Stock timeline node on register
      const stockNodeId = await createTimelineNode(db, {
        asset_id: id,
        node_type: 'Stock',
        title: 'Registered in Stock',
        performed_by_id: req.user?.id || 'system',
        performed_by_name: req.user?.name || 'IT Inventory',
        created_at: timestamp,
      });

      // Auto-create Assign timeline node if registered with an immediate assignee
      if (scope === 'user' && assigned_user_id && assigned_user_name) {
        await createTimelineNode(db, {
          asset_id: id,
          node_type: 'Assign',
          title: `Assigned to ${assigned_user_name}`,
          to_user_id: assigned_user_id,
          to_user_name: assigned_user_name,
          to_entity: entity ?? null,
          to_location: location ?? null,
          assignment_scope: 'user',
          performed_by_id: req.user?.id || 'system',
          performed_by_name: req.user?.name || 'IT Inventory',
          created_at: timestamp,
        });
      } else if (scope === 'entity') {
        await createTimelineNode(db, {
          asset_id: id,
          node_type: 'Assign',
          title: `Assigned to ${location || 'Entity Pool'}`,
          to_entity: entity ?? null,
          to_location: location ?? null,
          assignment_scope: 'entity',
          performed_by_id: req.user?.id || 'system',
          performed_by_name: req.user?.name || 'IT Inventory',
          created_at: timestamp,
        });
      }

      const response: InventoryResponse = {
        id,
        company,
        entity: entity ?? null,
        category,
        details,
        device_id,
        sn_mac_address,
        status,
        assigned_user_id: assigned_user_id ?? null,
        assigned_user_name,
        assignment_scope: scope,
        location: location ?? null,
        attachment: attachment ?? null,
        disposal_type: null,
        disposed_at: null,
        stockNodeId,
        created_at: timestamp,
        updated_at: timestamp,
      };

      return res.status(201).json(response);
    } catch (error) {
      logger.error('Failed to create inventory:', error);
      if (
        error instanceof Error &&
        (error.message.includes('UNIQUE') || error.message.includes('SQLITE_CONSTRAINT_UNIQUE'))
      ) {
        return res.status(409).json({ error: 'Device ID or SN/MAC Address already exists.' });
      }
      return res.status(500).json({ error: 'Failed to create inventory.' });
    }
  }
);

// PUT /api/inventory/:id/assign — assign an inventory item to a user
router.put(
  '/:id/assign',
  authenticateToken,
  async (req: ApiAuthRequest<AssignInventoryRequestBody>, res: ApiResponse<AssignInventoryResponse>) => {
    if (req.user?.role !== 'it') {
      return res.status(403).json({ error: 'Forbidden. Inventory assignment requires IT role.' });
    }

    const inventoryId = String(req.params.id);
    const parsed = assignInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message || 'User ID is required.' });
    }

    const { userId } = parsed.data;

    try {
      const db = getDb();

      const inventory = await db.get<DbInventory>('SELECT * FROM inventory WHERE id = ?', [inventoryId]);
      if (!inventory) {
        return res.status(404).json({ error: 'Inventory item not found.' });
      }

      if (inventory.status === 'Disposed') {
        return res.status(409).json({ error: 'Cannot assign a disposed asset.' });
      }

      const assignee = await resolveUserAcrossTables(db, userId);
      if (!assignee) {
        return res.status(400).json({ error: 'User not found or inactive.' });
      }

      // One device per category per user
      const conflict = await checkOneDevicePerCategoryPerUser(db, userId, inventory.category, inventoryId);
      if (conflict) {
        return res.status(409).json({
          error: `User already has an assigned ${inventory.category} (${conflict.device_id}). Each user can only have one device per category.`,
        });
      }

      const timestamp = new Date().toISOString();

      await db.run(
        'UPDATE inventory SET status = ?, assigned_user_id = ?, assigned_user_name = ?, updated_at = ? WHERE id = ?',
        ['Assigned', userId, assignee.name, timestamp, inventoryId]
      );

      // Auto-create Assign timeline node
      await createTimelineNode(db, {
        asset_id: inventoryId,
        node_type: 'Assign',
        title: `Assigned to ${assignee.name}`,
        to_user_id: userId,
        to_user_name: assignee.name,
        performed_by_id: req.user?.id || 'system',
        performed_by_name: req.user?.name || 'IT Inventory',
        created_at: timestamp,
      });

      const response: AssignInventoryResponse = {
        success: true,
        id: inventoryId,
        status: 'Assigned',
        assigned_user_id: userId,
        assigned_user_name: assignee.name,
        updated_at: timestamp,
      };

      return res.json(response);
    } catch (error) {
      logger.error('Failed to assign inventory:', error);
      return res.status(500).json({ error: 'Failed to assign inventory.' });
    }
  }
);

// PATCH /api/inventory/:id — update inventory record (e.g. status, assignment, details)
router.patch(
  '/:id',
  authenticateToken,
  async (req: ApiAuthRequest<UpdateInventoryRequestBody>, res: ApiResponse<InventoryResponse>) => {
    if (req.user?.role !== 'it') {
      return res.status(403).json({ error: 'Forbidden. Inventory management requires IT role.' });
    }

    const inventoryId = String(req.params.id);
    const parsed = updateInventorySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message || 'Invalid update data.' });
    }

    try {
      const db = getDb();
      const existing = await db.get<DbInventory>('SELECT * FROM inventory WHERE id = ?', [inventoryId]);
      if (!existing) {
        return res.status(404).json({ error: 'Inventory item not found.' });
      }

      if (existing.status === 'Disposed') {
        return res.status(409).json({ error: 'Disposed items cannot be edited.' });
      }

      const patch = parsed.data;

      if (patch.status === 'Disposed') {
        return res.status(409).json({ error: 'Use the dispose endpoint to mark an asset as Disposed.' });
      }

      let assigned_user_name = existing.assigned_user_name;
      let assigned_user_id = existing.assigned_user_id;
      let status = patch.status !== undefined ? patch.status : existing.status;

      if ('assigned_user_id' in patch) {
        if (patch.assigned_user_id) {
          const assignee = await resolveUserAcrossTables(db, patch.assigned_user_id);
          if (!assignee) {
            return res.status(400).json({ error: 'Assigned user not found or inactive.' });
          }
          assigned_user_id = patch.assigned_user_id;
          assigned_user_name = assignee.name;
        } else {
          assigned_user_id = null;
          assigned_user_name = null;
        }
      }

      // Handle assignment_scope change
      let assignment_scope = existing.assignment_scope;
      if ('assignment_scope' in patch) {
        assignment_scope = patch.assignment_scope ?? existing.assignment_scope;
        if (assignment_scope === 'entity') {
          assigned_user_id = null;
          assigned_user_name = null;
          status = 'Stocked';
        } else if (assignment_scope === 'user' && assigned_user_id) {
          status = 'Assigned';
        }
      }

      // If status changed to Stocked and no explicit assigned_user_id was passed, unassign
      if (status === 'Stocked' && !('assigned_user_id' in patch) && !('assignment_scope' in patch)) {
        assigned_user_id = null;
        assigned_user_name = null;
      }

      const company = patch.company ?? existing.company;
      const entity = patch.entity ?? existing.entity;
      const category = patch.category ?? existing.category;
      const details = patch.details ?? existing.details;
      const device_id = patch.device_id ?? existing.device_id;
      const sn_mac_address = patch.sn_mac_address ?? existing.sn_mac_address;
      const attachment = patch.attachment !== undefined ? patch.attachment : existing.attachment;
      const location = patch.location !== undefined ? patch.location : existing.location;
      const updated_at = new Date().toISOString();

      // One device per category per user — validate before writing
      if (assigned_user_id && category) {
        const patchConflict = await checkOneDevicePerCategoryPerUser(db, assigned_user_id, category, inventoryId);
        if (patchConflict) {
          return res.status(409).json({
            error: `User already has an assigned ${category} (${patchConflict.device_id}). Each user can only have one device per category.`,
          });
        }
      }

      await db.run(
        `UPDATE inventory SET
          company = ?, entity = ?, category = ?, details = ?, device_id = ?,
          sn_mac_address = ?, status = ?, assigned_user_id = ?, assigned_user_name = ?,
          assignment_scope = ?, location = ?, attachment = ?, updated_at = ?
         WHERE id = ?`,
        [
          company,
          entity,
          category,
          details,
          device_id,
          sn_mac_address,
          status,
          assigned_user_id,
          assigned_user_name,
          assignment_scope,
          location,
          attachment,
          updated_at,
          inventoryId,
        ]
      );

      // Auto-create timeline node on assignment status change
      const wasAssigned = existing.status === 'Assigned' || existing.assigned_user_id !== null;
      const isNowAssigned = status === 'Assigned' && assigned_user_id !== null;
      const isNowUnassigned = status === 'Stocked' && assigned_user_id === null;

      if (!wasAssigned && isNowAssigned && assigned_user_name) {
        await createTimelineNode(db, {
          asset_id: inventoryId,
          node_type: 'Assign',
          title: `Assigned to ${assigned_user_name}`,
          to_user_id: assigned_user_id,
          to_user_name: assigned_user_name,
          to_entity: entity ?? null,
          to_location: location ?? null,
          assignment_scope: assignment_scope ?? null,
          performed_by_id: req.user?.id || 'system',
          performed_by_name: req.user?.name || 'IT Inventory',
          created_at: updated_at,
        });
      } else if (wasAssigned && isNowUnassigned) {
        await createTimelineNode(db, {
          asset_id: inventoryId,
          node_type: 'Un-Assign',
          title: `Un-Assigned from ${existing.assigned_user_name || 'User'}`,
          from_user_id: existing.assigned_user_id ?? null,
          from_user_name: existing.assigned_user_name ?? null,
          from_location: existing.location ?? null,
          performed_by_id: req.user?.id || 'system',
          performed_by_name: req.user?.name || 'IT Inventory',
          created_at: updated_at,
        });
      }

      const updatedItem: InventoryResponse = {
        id: inventoryId,
        company,
        entity,
        category,
        details,
        device_id,
        sn_mac_address,
        status,
        assigned_user_id,
        assigned_user_name,
        assignment_scope,
        location,
        attachment,
        disposal_type: existing.disposal_type ?? null,
        disposed_at: existing.disposed_at ?? null,
        created_at: existing.created_at,
        updated_at,
      };

      return res.json(updatedItem);
    } catch (error) {
      logger.error('Failed to update inventory:', error);
      return res.status(500).json({ error: 'Failed to update inventory.' });
    }
  }
);

// POST /api/inventory/:id/dispose — soft-delete (dispose) an inventory record
router.post(
  '/:id/dispose',
  authenticateToken,
  async (req: ApiAuthRequest<{ disposalType: 'salvage' | 'sell' }>, res: ApiResponse<{ success: boolean }>) => {
    if (req.user?.role !== 'it') {
      return res.status(403).json({ error: 'Forbidden. Inventory disposal requires IT role.' });
    }

    const inventoryId = String(req.params.id);
    const { disposalType } = req.body;

    if (!disposalType || !['salvage', 'sell'].includes(disposalType)) {
      return res.status(400).json({ error: 'disposalType must be "salvage" or "sell".' });
    }

    try {
      const db = getDb();
      const existing = await db.get<DbInventory>('SELECT * FROM inventory WHERE id = ?', [inventoryId]);
      if (!existing) {
        return res.status(404).json({ error: 'Inventory item not found.' });
      }

      if (existing.status === 'Disposed') {
        return res.status(400).json({ error: 'Asset is already disposed.' });
      }

      const timestamp = new Date().toISOString();

      // Auto un-assign if currently assigned before disposing
      if (existing.status === 'Assigned' || existing.assigned_user_id !== null) {
        await db.run(
          `UPDATE inventory SET assigned_user_id = NULL, assigned_user_name = NULL, updated_at = ? WHERE id = ?`,
          [timestamp, inventoryId]
        );
        await createTimelineNode(db, {
          asset_id: inventoryId,
          node_type: 'Un-Assign',
          title: `Un-Assigned from ${existing.assigned_user_name || 'User'} before disposal`,
          from_user_id: existing.assigned_user_id ?? null,
          from_user_name: existing.assigned_user_name ?? null,
          from_location: existing.location ?? null,
          performed_by_id: req.user?.id || 'system',
          performed_by_name: req.user?.name || 'IT Inventory',
          created_at: timestamp,
        });
      }

      await db.run(
        `UPDATE inventory SET status = 'Disposed', disposal_type = ?, disposed_at = ?, updated_at = ? WHERE id = ?`,
        [disposalType, timestamp, timestamp, inventoryId]
      );

      // Auto-create disposal timeline node
      await createTimelineNode(db, {
        asset_id: inventoryId,
        node_type: 'Un-Assign',
        title: `Disposed by ${disposalType === 'salvage' ? 'Salvage' : 'Sell'}`,
        notes: `Asset disposed via ${disposalType}`,
        performed_by_id: req.user?.id || 'system',
        performed_by_name: req.user?.name || 'IT Inventory',
        created_at: timestamp,
      });

      sseClients.broadcast(
        `data: ${JSON.stringify({ type: 'inventory_update', action: 'disposed', data: { id: inventoryId, disposalType } })}\n\n`,
        req.user?.id
      );

      return res.json({ success: true });
    } catch (error) {
      logger.error('Failed to dispose inventory:', error);
      return res.status(500).json({ error: 'Failed to dispose inventory.' });
    }
  }
);

// POST /api/inventory/:id/rotate — rotate an assigned asset to a new user/entity
router.post(
  '/:id/rotate',
  authenticateToken,
  async (
    req: ApiAuthRequest<CreateAssetTimelineNodeRequestBody>,
    res: ApiResponse<{ success: boolean; nodeId: string }>
  ) => {
    if (req.user?.role !== 'it') {
      return res.status(403).json({ error: 'Forbidden. Inventory rotation requires IT role.' });
    }

    const inventoryId = String(req.params.id);
    const parsed = assetTimelineNodeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.message || 'Invalid rotate data.' });
    }

    const {
      node_type,
      title,
      from_user_id,
      from_user_name,
      from_location,
      to_user_id,
      to_user_name,
      to_entity,
      to_location,
      assignment_scope,
      performed_by_id,
      performed_by_name,
    } = parsed.data;

    if (node_type !== 'Rotate') {
      return res.status(400).json({ error: 'Rotate endpoint requires node_type "Rotate".' });
    }

    try {
      const db = getDb();
      const inventory = await db.get<DbInventory>('SELECT * FROM inventory WHERE id = ?', [inventoryId]);
      if (!inventory) {
        return res.status(404).json({ error: 'Inventory item not found.' });
      }

      // One device per category per user — validate rotation target
      if (to_user_id) {
        const rotateConflict = await checkOneDevicePerCategoryPerUser(db, to_user_id, inventory.category, inventoryId);
        if (rotateConflict) {
          return res.status(409).json({
            error: `User already has an assigned ${inventory.category} (${rotateConflict.device_id}). Each user can only have one device per category.`,
          });
        }
      }

      const timestamp = new Date().toISOString();

      await db.run(
        `UPDATE inventory SET
          assigned_user_id = ?, assigned_user_name = ?, entity = ?,
          assignment_scope = ?, location = ?, updated_at = ?
        WHERE id = ?`,
        [
          to_user_id ?? null,
          to_user_name ?? null,
          to_entity ?? null,
          assignment_scope ?? null,
          to_location ?? null,
          timestamp,
          inventoryId,
        ]
      );

      const nodeId = await createTimelineNode(db, {
        asset_id: inventoryId,
        node_type: 'Rotate',
        title,
        from_user_id: from_user_id ?? inventory.assigned_user_id ?? null,
        from_user_name: from_user_name ?? inventory.assigned_user_name ?? null,
        from_location: from_location ?? inventory.location ?? null,
        to_user_id,
        to_user_name,
        to_entity: to_entity ?? null,
        to_location: to_location ?? null,
        assignment_scope: assignment_scope ?? null,
        performed_by_id: performed_by_id || req.user?.id || 'system',
        performed_by_name: performed_by_name || req.user?.name || 'IT Inventory',
        created_at: timestamp,
      });

      sseClients.broadcast(
        `data: ${JSON.stringify({ type: 'inventory_update', action: 'rotated', data: { id: inventoryId, nodeId } })}\n\n`,
        req.user?.id
      );

      return res.json({ success: true, nodeId });
    } catch (error) {
      logger.error('Failed to rotate inventory:', error);
      return res.status(500).json({ error: 'Failed to rotate inventory.' });
    }
  }
);

// GET /api/inventory/:id/timeline — get asset timeline nodes with images and linked tickets
router.get('/:id/timeline', authenticateToken, async (req: AuthRequest, res: ApiResponse<AssetTimelineResponse>) => {
  const inventoryId = String(req.params.id);

  try {
    const db = getDb();
    const asset = await db.get<DbInventory>('SELECT * FROM inventory WHERE id = ?', [inventoryId]);
    if (!asset) {
      return res.status(404).json({ error: 'Inventory item not found.' });
    }

    const nodes = await db.all<DbAssetTimelineNode[]>(
      'SELECT * FROM asset_timeline_nodes WHERE asset_id = ? ORDER BY created_at DESC, rowid DESC',
      [inventoryId]
    );

    const nodeIds = nodes.map((n) => n.id);
    let imagesMap: Record<string, DbAssetTimelineImage[]> = {};
    if (nodeIds.length > 0) {
      const placeholders = nodeIds.map(() => '?').join(',');
      const images = await db.all<DbAssetTimelineImage[]>(
        `SELECT * FROM asset_timeline_images WHERE node_id IN (${placeholders}) ORDER BY uploaded_at ASC`,
        nodeIds
      );
      imagesMap = images.reduce(
        (acc, img) => {
          if (!acc[img.node_id]) acc[img.node_id] = [];
          acc[img.node_id].push(img);
          return acc;
        },
        {} as Record<string, DbAssetTimelineImage[]>
      );
    }

    // Mark latest node
    const nodesWithImages = nodes.map((node, index) => ({
      ...node,
      isLatest: index === 0,
      images: (imagesMap[node.id] || []).map((img) => ({
        ...img,
        file_url: `/api/inventory/timeline-images/${img.id}`,
      })),
    }));

    const linkedTickets = await db.all<DbTicket[]>('SELECT * FROM tickets WHERE asset_id = ? ORDER BY updatedAt DESC', [
      inventoryId,
    ]);

    const response: AssetTimelineResponse = {
      asset,
      nodes: nodesWithImages as AssetTimelineNodeResponse[],
      linkedTickets: linkedTickets as TicketResponse[],
    };

    return res.json(response);
  } catch (error) {
    logger.error('Failed to fetch asset timeline:', error);
    return res.status(500).json({ error: 'Failed to retrieve asset timeline.' });
  }
});

// POST /api/inventory/:id/timeline/:nodeId/images — upload image to most recent node (IT only)
router.post(
  '/:id/timeline/:nodeId/images',
  authenticateToken,
  uploadTimelineImage.single('file'),
  async (req: ApiAuthRequest<{ note?: string }>, res: ApiResponse<DbAssetTimelineImage>) => {
    if (req.user?.role !== 'it') {
      return res.status(403).json({ error: 'Forbidden. Image upload requires IT role.' });
    }

    const inventoryId = String(req.params.id);
    const nodeId = String(req.params.nodeId);
    const file = req.file;

    if (!file) {
      return res.status(400).json({ error: 'Image file is required.' });
    }

    try {
      const db = getDb();

      // Verify the node exists and belongs to this asset
      const node = await db.get<DbAssetTimelineNode>(
        'SELECT * FROM asset_timeline_nodes WHERE id = ? AND asset_id = ?',
        [nodeId, inventoryId]
      );
      if (!node) {
        // Clean up uploaded file
        try {
          // eslint-disable-next-line security/detect-non-literal-fs-filename
          fs.unlinkSync(file.path);
        } catch {
          /* best-effort cleanup */
        }
        return res.status(404).json({ error: 'Timeline node not found.' });
      }

      // Strict most-recent-node enforcement
      const latest = await db.get<{ id: string }>(
        'SELECT id FROM asset_timeline_nodes WHERE asset_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
        [inventoryId]
      );
      if (!latest || latest.id !== nodeId) {
        // Clean up uploaded file
        try {
          // eslint-disable-next-line security/detect-non-literal-fs-filename
          fs.unlinkSync(file.path);
        } catch {
          /* best-effort cleanup */
        }
        return res
          .status(400)
          .json({ error: 'Pictures can only be uploaded to the most recent node of the timeline.' });
      }

      const timestamp = new Date().toISOString();
      const imageId = `atl-img-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      const relativePath = path.relative(process.cwd(), file.path);

      await db.run(
        `INSERT INTO asset_timeline_images (
            id, node_id, asset_id, file_name, file_path, mime_type, file_size,
            uploaded_by_id, uploaded_by_name, uploaded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          imageId,
          nodeId,
          inventoryId,
          file.originalname,
          relativePath,
          file.mimetype,
          file.size,
          req.user?.id || 'system',
          req.user?.name || 'IT Inventory',
          timestamp,
        ]
      );

      const response: DbAssetTimelineImage = {
        id: imageId,
        node_id: nodeId,
        asset_id: inventoryId,
        file_name: file.originalname,
        file_path: relativePath,
        mime_type: file.mimetype,
        file_size: file.size,
        uploaded_by_id: req.user?.id || 'system',
        uploaded_by_name: req.user?.name || 'IT Inventory',
        uploaded_at: timestamp,
      };

      return res.status(201).json(response);
    } catch (error) {
      // Clean up uploaded file on error
      try {
        if (file) {
          // eslint-disable-next-line security/detect-non-literal-fs-filename
          fs.unlinkSync(file.path);
        }
      } catch {
        /* best-effort cleanup */
      }
      logger.error('Failed to upload timeline image:', error);
      return res.status(500).json({ error: 'Failed to upload timeline image.' });
    }
  }
);

// GET /api/inventory/timeline-images/:imageId — serve image file
router.get('/timeline-images/:imageId', authenticateToken, async (req: AuthRequest, res) => {
  const imageId = String(req.params.imageId);

  try {
    const db = getDb();
    const image = await db.get<DbAssetTimelineImage>('SELECT * FROM asset_timeline_images WHERE id = ?', [imageId]);
    if (!image) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    const filePath = path.resolve(process.cwd(), image.file_path);
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Image file not found on server.' });
    }

    res.sendFile(filePath);
  } catch (error) {
    logger.error('Failed to serve timeline image:', error);
    return res.status(500).json({ error: 'Failed to retrieve timeline image.' });
  }
});

// DELETE /api/inventory/:id/timeline/:nodeId/images/:imageId — delete image (IT only, most recent node only)
router.delete(
  '/:id/timeline/:nodeId/images/:imageId',
  authenticateToken,
  async (req: AuthRequest, res: ApiResponse<{ success: boolean }>) => {
    if (req.user?.role !== 'it') {
      return res.status(403).json({ error: 'Forbidden. Image deletion requires IT role.' });
    }

    const inventoryId = String(req.params.id);
    const nodeId = String(req.params.nodeId);
    const imageId = String(req.params.imageId);

    try {
      const db = getDb();

      // Verify node belongs to asset and is the most recent
      const node = await db.get<DbAssetTimelineNode>(
        'SELECT * FROM asset_timeline_nodes WHERE id = ? AND asset_id = ?',
        [nodeId, inventoryId]
      );
      if (!node) {
        return res.status(404).json({ error: 'Timeline node not found.' });
      }

      const latest = await db.get<{ id: string }>(
        'SELECT id FROM asset_timeline_nodes WHERE asset_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
        [inventoryId]
      );
      if (!latest || latest.id !== nodeId) {
        return res.status(400).json({ error: 'Images can only be deleted from the most recent node of the timeline.' });
      }

      const image = await db.get<DbAssetTimelineImage>(
        'SELECT * FROM asset_timeline_images WHERE id = ? AND node_id = ?',
        [imageId, nodeId]
      );
      if (!image) {
        return res.status(404).json({ error: 'Image not found.' });
      }

      await db.run('DELETE FROM asset_timeline_images WHERE id = ?', [imageId]);

      // Delete file from disk
      try {
        const filePath = path.resolve(process.cwd(), image.file_path);
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch {
        /* best-effort cleanup */
      }

      return res.json({ success: true });
    } catch (error) {
      logger.error('Failed to delete timeline image:', error);
      return res.status(500).json({ error: 'Failed to delete timeline image.' });
    }
  }
);

export default router;
