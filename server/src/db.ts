import dns from 'node:dns';
import mongoose from 'mongoose';

const DNS_ERRORS = new Set(['ESERVFAIL', 'ECONNREFUSED', 'ETIMEOUT', 'ENOTFOUND', 'EREFUSED']);

/**
 * mongodb+srv:// needs SRV/TXT DNS lookups, which some routers, VPNs and ISP
 * resolvers fail to answer. On such a failure, retry once via public DNS.
 */
function isSrvDnsError(err: unknown) {
  const e = err as { code?: string; syscall?: string };
  return !!e?.syscall?.startsWith('query') && DNS_ERRORS.has(e.code ?? '');
}

export async function connectDb(uri: string) {
  mongoose.set('strictQuery', true);
  const options = { serverSelectionTimeoutMS: 15000 };
  try {
    await mongoose.connect(uri, options);
  } catch (err) {
    if (!uri.startsWith('mongodb+srv://') || !isSrvDnsError(err)) throw err;
    console.warn(`DNS lookup for MongoDB failed (${(err as { code?: string }).code}); retrying via public DNS`);
    dns.setServers(['1.1.1.1', '8.8.8.8', ...dns.getServers()]);
    await mongoose.connect(uri, options);
  }
  return mongoose.connection;
}
