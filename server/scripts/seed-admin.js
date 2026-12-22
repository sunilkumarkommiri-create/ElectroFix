import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../src/models.js';
import { normalizeEmail, validatePassword } from '../src/domain.js';

try {
  const { MONGO_URI, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (!MONGO_URI || !ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error('Set MONGO_URI, ADMIN_EMAIL and ADMIN_PASSWORD in server/.env');
  const email = normalizeEmail(ADMIN_EMAIL);
  const password = validatePassword(ADMIN_PASSWORD);
  if (password.length < 12) throw new Error('Use an admin password with at least 12 characters');
  await mongoose.connect(MONGO_URI);
  await User.init();
  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== 'admin') throw new Error('Email is already used; no existing account was promoted');
    console.log('Admin already exists; password was not changed.');
  } else {
    await User.create({ name: 'ElectroFix Admin', email, role: 'admin', passwordHash: await bcrypt.hash(password, 12) });
    console.log('Admin created. Remove ADMIN_PASSWORD from your environment file.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally { await mongoose.disconnect(); }
