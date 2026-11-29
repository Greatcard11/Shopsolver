// netlify/functions/admin.js
import crypto from 'crypto';

// In-memory or database mock for demonstration
let admins = [
  { id: '1', email: 'superadmin@kobodesk.com', passwordHash: crypto.createHash('sha256').update('SuperSecret123').digest('hex'), role: 'super_admin' }
];
let otps = {}; // Store temporary OTPs

export async function handler(event, context) {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  try {
    const path = event.path.replace('/.netlify/functions/admin', '');
    const body = event.body ? JSON.parse(event.body) : {};

    // --- ADMIN LOGIN FIX ---
    if (path === '/login' && event.httpMethod === 'POST') {
      const { email, password } = body;
      const hashedPassword = crypto.createHash('sha256').update(password).digest('hex');
      
      const admin = admins.find(a => a.email === email && a.passwordHash === hashedPassword);
      if (!admin) {
        return { statusCode: 401, headers, body: JSON.stringify({ success: false, message: 'Invalid email or password' }) };
      }

      const token = crypto.randomBytes(32).toString('hex');
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ success: true, token, role: admin.role, email: admin.email })
      };
    }

    // --- OTP PASSWORD RESET ---
    if (path === '/otp/request' && event.httpMethod === 'POST') {
      const { email } = body;
      const admin = admins.find(a => a.email === email);
      if (!admin) return { statusCode: 404, headers, body: JSON.stringify({ message: 'Admin not found' }) };

      const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
      otps[email] = { code: otpCode, expires: Date.now() + 15 * 60 * 1000 }; // 15 mins expiry

      // Send OTP via email/SMS service here
      return { statusCode: 200, headers, body: JSON.stringify({ success: true, message: 'OTP sent to registered email' }) };
    }

    if (path === '/otp/verify-reset' && event.httpMethod === 'POST') {
      const { email, otp, newPassword } = body;
      if (!otps[email] || otps[email].code !== otp || otps[email].expires < Date.now()) {
        return { statusCode: 400, headers, body: JSON.stringify({ success: false, message: 'Invalid or expired OTP' }) };
      }

      const admin = admins.find(a => a.email === email);
      if (admin) {
        admin.passwordHash = crypto.createHash('sha256').update(newPassword).digest('hex');
        delete otps[email];
      }

      return { statusCode: 200, headers, body: JSON.stringify({ success: true, message: 'Password reset successfully' }) };
    }

    // --- CREATE & DELETE ADMINS (Super Admin Safeguards) ---
    if (path === '/manage-admins' && event.httpMethod === 'POST') {
      const { requesterRole, newAdminEmail, newAdminPassword, newAdminRole } = body;
      
      if (requesterRole !== 'super_admin') {
        return { statusCode: 403, headers, body: JSON.stringify({ success: false, message: 'Unauthorized: Only Super Admin can create admins' }) };
      }

      if (admins.some(a => a.email === newAdminEmail)) {
        return { statusCode: 400, headers, body: JSON.stringify({ success: false, message: 'Admin already exists' }) };
      }

      const newAdmin = {
        id: Date.now().toString(),
        email: newAdminEmail,
        passwordHash: crypto.createHash('sha256').update(newAdminPassword).digest('hex'),
        role: newAdminRole || 'admin'
      };
      admins.push(newAdmin);

      return { statusCode: 200, headers, body: JSON.stringify({ success: true, message: 'Admin created successfully' }) };
    }

    if (path === '/manage-admins' && event.httpMethod === 'DELETE') {
      const { requesterRole, targetAdminId } = body;

      if (requesterRole !== 'super_admin') {
        return { statusCode: 403, headers, body: JSON.stringify({ success: false, message: 'Unauthorized: Only Super Admin can delete admins' }) };
      }

      const targetAdmin = admins.find(a => a.id === targetAdminId);
      if (targetAdmin && targetAdmin.role === 'super_admin') {
        return { statusCode: 400, headers, body: JSON.stringify({ success: false, message: 'Cannot delete a Super Admin account' }) };
      }

      admins = admins.filter(a => a.id !== targetAdminId);
      return { statusCode: 200, headers, body: JSON.stringify({ success: true, message: 'Admin removed successfully' }) };
    }

    return { statusCode: 404, headers, body: JSON.stringify({ error: 'Admin endpoint not found' }) };
  } catch (error) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: error.message }) };
  }
        }
