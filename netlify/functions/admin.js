// netlify/functions/admin.js
import crypto from 'crypto';

// Load Super Admin credentials from environment variables with safe defaults
const SUPER_ADMIN_PHONE = process.env.SUPER_ADMIN_PHONE || '08012345678';
const SUPER_ADMIN_PASSWORD = process.env.SUPER_ADMIN_PASSWORD || 'SuperSecret123';

// In-memory or database mock with initial Super Admin using phone number
let admins = [
  { 
    id: '1', 
    phone: SUPER_ADMIN_PHONE, 
    passwordHash: crypto.createHash('sha256').update(SUPER_ADMIN_PASSWORD).digest('hex'), 
    role: 'super_admin' 
  }
];
let otps = {};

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

    // --- PHONE & PASSWORD ADMIN LOGIN ---
    if (path === '/login' && event.httpMethod === 'POST') {
      const { phone, password } = body;
      const hashedPassword = crypto.createHash('sha256').update(password).digest('hex');
      
      const admin = admins.find(a => a.phone === phone && a.passwordHash === hashedPassword);
      if (!admin) {
        return { statusCode: 401, headers, body: JSON.stringify({ success: false, message: 'Invalid phone number or password' }) };
      }

      const token = crypto.randomBytes(32).toString('hex');
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ success: true, token, role: admin.role, phone: admin.phone })
      };
    }

    // --- OTP PASSWORD RESET VIA PHONE ---
    if (path === '/otp/request' && event.httpMethod === 'POST') {
      const { phone } = body;
      const admin = admins.find(a => a.phone === phone);
      if (!admin) return { statusCode: 404, headers, body: JSON.stringify({ message: 'Admin not found with this phone number' }) };

      const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
      otps[phone] = { code: otpCode, expires: Date.now() + 15 * 60 * 1000 };

      // Integration point for WhatsApp/SMS gateway (e.g., Twilio)
      console.log(`[OTP] Send code ${otpCode} to phone ${phone}`);

      return { statusCode: 200, headers, body: JSON.stringify({ success: true, message: 'OTP sent to phone number' }) };
    }

    if (path === '/otp/verify-reset' && event.httpMethod === 'POST') {
      const { phone, otp, newPassword } = body;
      if (!otps[phone] || otps[phone].code !== otp || otps[phone].expires < Date.now()) {
        return { statusCode: 400, headers, body: JSON.stringify({ success: false, message: 'Invalid or expired OTP' }) };
      }

      const admin = admins.find(a => a.phone === phone);
      if (admin) {
        admin.passwordHash = crypto.createHash('sha256').update(newPassword).digest('hex');
        delete otps[phone];
      }

      return { statusCode: 200, headers, body: JSON.stringify({ success: true, message: 'Password reset successfully' }) };
    }

    // --- CREATE & DELETE ADMINS (Super Admin Protected) ---
    if (path === '/manage-admins' && event.httpMethod === 'POST') {
      const { requesterRole, newAdminPhone, newAdminPassword, newAdminRole } = body;
      
      if (requesterRole !== 'super_admin') {
        return { statusCode: 403, headers, body: JSON.stringify({ success: false, message: 'Unauthorized: Only Super Admin can create admins' }) };
      }

      if (admins.some(a => a.phone === newAdminPhone)) {
        return { statusCode: 400, headers, body: JSON.stringify({ success: false, message: 'Admin already exists with this phone number' }) };
      }

      const newAdmin = {
        id: Date.now().toString(),
        phone: newAdminPhone,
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
