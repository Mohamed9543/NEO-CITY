import mongoose from 'mongoose';
import { TYPES } from './catalog.js';

const { Schema } = mongoose;
export const STATUSES = ['draft', 'queued', 'running', 'paused', 'completed', 'stopped', 'failed'];

const simulationSchema = new Schema({
  city: { type: Schema.Types.ObjectId, required: true },
  code: { type: String, required: true, unique: true },
  type: { type: String, enum: TYPES, required: true, index: true },
  name: { type: String, required: true },
  description: String,
  params: { type: Schema.Types.Mixed, required: true },
  engineVersion: { type: String, required: true },
  randomSeed: { type: Number, required: true },
  inputHash: String, // identical hash = identical inputs = identical results
  resultHash: String,
  speed: { type: Number, default: 4 },
  status: { type: String, enum: STATUSES, default: 'draft', index: true },
  progress: { type: Number, default: 0 },
  summary: { type: [new Schema({ key: String, label: String, unit: String, baseline: Number, scenario: Number, better: String }, { _id: false })], default: [] },
  error: String,
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  createdByName: String,
  startedAt: Date,
  finishedAt: Date,
}, { timestamps: true });

// Results are stored apart, so lists stay light and simulation documents stay bounded.
const resultSchema = new Schema({
  simulation: { type: Schema.Types.ObjectId, required: true, unique: true },
  result: Schema.Types.Mixed,
  frames: [Schema.Types.Mixed],
}, { timestamps: true });

export const Simulation = mongoose.model('Simulation', simulationSchema);
export const SimulationResult = mongoose.model('SimulationResult', resultSchema);
