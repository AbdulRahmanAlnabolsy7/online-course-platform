// Local demo only: seed an isolated temporary MongoDB and start the real API.
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
require('dotenv').config({ quiet: true });
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve(__dirname, '../node_modules/.cache/mongodb-memory-server');
const { MongoMemoryServer } = require('mongodb-memory-server');

function runSeed(env) {
  return new Promise((resolve, reject) => {
    const seed = spawn(process.execPath, ['scripts/seed.js'], { stdio: 'inherit', env });
    seed.once('error', reject);
    seed.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`Demo seed failed (exit ${code}).`)));
  });
}

async function main() {
  const mongo = await MongoMemoryServer.create({ instance: { args: ['--nounixsocket'] } });
  const env = {
    ...process.env,
    CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173',
    JWT_SECRET: randomBytes(48).toString('hex'),
    LUMA_LOCAL_DEMO: '1',
    MONGO_URI: mongo.getUri(),
    NODE_ENV: 'development',
  };
  try {
    if (!process.argv.includes('--empty')) await runSeed(env);
    const child = spawn(process.execPath, ['src/server.js'], { stdio: 'inherit', env });
    console.log('Local demo only: data disappears when this process stops.');
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      await mongo.stop();
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    child.once('error', (error) => { console.error(error.message); process.exitCode = 1; void stop(); });
    child.once('exit', (code) => { process.exitCode ||= code || 0; void stop(); });
  } catch (error) {
    await mongo.stop();
    throw error;
  }
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
