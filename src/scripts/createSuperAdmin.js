// Run once:  node src/scripts/createSuperAdmin.js
const readline = require('readline/promises');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { User } = require('../models');

(async () => {
  const ask = readline.createInterface({ input: process.stdin, output: process.stdout });
  const name = (await ask.question('Name: ')).trim();
  const email = (await ask.question('Email (a new one, not your organizer email): ')).trim().toLowerCase();
  const password = await ask.question('Password (at least 8 characters, it will be visible): ');
  ask.close();
  if (!name || !email.includes('@') || password.length < 8) throw new Error('Name, email and an 8+ character password are needed');

  await mongoose.connect(env.mongoUri);
  if (await User.exists({ email })) throw new Error('This email already has an account. Use a different one.');
  await User.create({ name, email, role: 'super_admin', status: 'approved', passwordHash: await bcrypt.hash(password, 10) });
  console.log(`Super admin created: ${email}`);
})()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
