/**
 * Local try-out without Atlas: starts an in-memory MongoDB, seeds an admin
 * (admin / admin12345) and runs the API on :4000. Data is lost on exit.
 */
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri('htmlshare');
process.env.JWT_SECRET ||= 'dev-jwt-secret';
process.env.CONTENT_TOKEN_SECRET ||= 'dev-content-secret';

const { connectDb } = await import('../src/db.js');
const { User } = await import('../src/models/User.js');
const { hashPassword } = await import('../src/services/passwords.js');
await connectDb(process.env.MONGODB_URI);
await User.create({ username: 'admin', displayName: 'Адміністратор', role: 'admin', passwordHash: await hashPassword('admin12345') });
console.log('In-memory MongoDB ready. Login: admin / admin12345');

await import('../src/index.js');

process.on('SIGINT', async () => {
  await mongo.stop();
  process.exit(0);
});
