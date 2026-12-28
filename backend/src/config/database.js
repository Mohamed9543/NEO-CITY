import mongoose from 'mongoose';
import { env } from './env.js';

mongoose.set('strictQuery', true);

export async function connectDatabase(uri = env.MONGO_URI) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, maxPoolSize: 20 });
  return mongoose.connection;
}
export const disconnectDatabase = () => mongoose.disconnect();
export const databaseReady = () => mongoose.connection.readyState === 1;
