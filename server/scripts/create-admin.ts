/**
 * Creates (or resets) an administrator account.
 *   npm run create-admin -- <username> "<Display Name>" [password]
 * If no password is given, a random one is generated and printed.
 */
import mongoose from 'mongoose';
import { connectDb } from '../src/db.js';
import { User } from '../src/models/User.js';
import { generatePassword, hashPassword } from '../src/services/passwords.js';

async function main() {
  const [username, displayName, given] = process.argv.slice(2);
  if (!username || !displayName) {
    console.error('Usage: npm run create-admin -- <username> "<Display Name>" [password]');
    process.exit(1);
  }
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set (put it into server/.env)');
  const password = given || generatePassword(4, 4);
  if (password.length < 8) throw new Error('Password must be at least 8 characters');

  await connectDb(uri);
  const existing = await User.findOne({ username: username.toLowerCase() });
  if (existing) {
    existing.passwordHash = await hashPassword(password);
    existing.role = 'admin';
    existing.isActive = true;
    existing.tokenVersion += 1;
    await existing.save();
    console.log(`Updated existing user "${existing.username}" -> admin, password reset.`);
  } else {
    await User.create({
      username,
      displayName,
      role: 'admin',
      passwordHash: await hashPassword(password),
    });
    console.log(`Created admin "${username.toLowerCase()}".`);
  }
  if (!given) console.log(`Password: ${password}`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
