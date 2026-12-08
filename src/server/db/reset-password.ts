// Make a one-time password reset link from the command line.
// For the person who runs the server, when a parish administrator is locked out.
//
//   npm run reset-password -- someone@parish.example.org
//
// Prints a link that works once, for 24 hours.
import db from './index.js';
import { createPasswordReset, RESET_LINK_HOURS } from '../lib/password-reset.js';
import { logAudit } from '../lib/registers.js';
import { PORT, IS_PRODUCTION } from '../config.js';

const email = String(process.argv[2] || '').trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run reset-password -- someone@parish.example.org');
  process.exit(1);
}

const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as any;
if (!user) {
  console.error(`No account uses ${email}.`);
  process.exit(1);
}
if (!user.is_active) {
  db.prepare('UPDATE users SET is_active = 1, updated_at = ? WHERE id = ?').run(new Date().toISOString(), user.id);
  console.log('That account was turned off. It has been turned back on.');
}

const link = createPasswordReset(user, user.id);
logAudit({ id: user.id, parishId: user.parish_id }, 'user', user.id, 'update', null, { field: 'password_reset_link', via: 'command_line' });

const host = IS_PRODUCTION ? `http://localhost:${PORT}` : 'http://localhost:5173';
console.log(`\nPassword reset link for ${email} (works once, for ${RESET_LINK_HOURS} hours):\n\n  ${host}${link.resetLink}\n`);
console.log('If the app is reached at a different address, keep the part starting with /reset-password.\n');
db.close();
