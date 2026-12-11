import { afterAll, beforeAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let mongo: MongoMemoryServer;

process.env.JWT_SECRET = 'test-jwt-secret';
process.env.CONTENT_TOKEN_SECRET = 'test-content-secret';
process.env.APP_ORIGIN = 'http://app.test';
process.env.CONTENT_ORIGIN = 'http://content.test';
process.env.MAX_UPLOAD_MB = '1';

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  await mongoose.connect(mongo.getUri());
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});
