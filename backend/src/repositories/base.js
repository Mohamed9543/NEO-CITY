// Shared data-access helpers. Raw documents never leave this layer: `present` strips internals.
import mongoose from 'mongoose';
import { notFound } from '../utils/errors.js';

const HIDDEN = new Set(['_id', '__v', 'city', 'location']);

export function present(doc) {
  if (!doc) return doc;
  const plain = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  const out = plain._id ? { id: String(plain._id) } : {};
  for (const [key, value] of Object.entries(plain)) {
    if (!HIDDEN.has(key)) out[key] = value instanceof mongoose.Types.ObjectId ? String(value) : value;
  }
  return out;
}

export class Page {
  constructor(data, meta) {
    Object.assign(this, { data, meta });
  }
}

export async function paginate(model, filter, { page = 1, limit = 25, sort = { _id: -1 }, select, map = present } = {}) {
  const [rows, total] = await Promise.all([
    model.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).select(select).lean(),
    model.countDocuments(filter),
  ]);
  return new Page(rows.map(map), { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) });
}

// Entities are addressable by Mongo id or by their public code (BLD-0001).
export async function findByRef(model, ref, label, select) {
  const filter = mongoose.isValidObjectId(ref) && String(ref).length === 24 ? { _id: String(ref) } : { code: String(ref).toUpperCase() };
  const doc = await model.findOne(filter).select(select);
  if (!doc) throw notFound(label);
  return doc;
}

export const searchPattern = (text) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
