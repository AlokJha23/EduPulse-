import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { LoginActivityEntry, Role, User } from '../src/types';
import { getDB } from './db.ts';
import { SchoolFeatureKey, normalizeFeatureKeys } from '../src/utils/featureFlags.ts';

export const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

export interface TokenPayload {
  userId: string;
  role: Role;
  teacherId?: string;
  studentId?: string;
  studentDocId?: string;
  email: string;
  name: string;
  sessionVersion?: number;
  sessionId?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

export function generateToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export function hashPassword(plainText: string): string {
  const salt = bcrypt.genSaltSync(10);
  return bcrypt.hashSync(plainText, salt);
}

export function verifyPassword(plainText: string, hash: string): boolean {
  try {
    return bcrypt.compareSync(plainText, hash);
  } catch (err) {
    return false;
  }
}

export async function authenticateToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;

  if (!token) {
    res.status(401).json({ error: 'Authentication required. No token provided.' });
    return;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as TokenPayload;
    const db = getDB();
    const dbUser = db.users.find((u) => u.id === decoded.userId);

    if (!dbUser) {
      res.status(401).json({ error: 'Account no longer exists. Please sign up or log in again.' });
      return;
    }

    const activeSessionVersion = dbUser.session_version || 1;
    const tokenSessionVersion = decoded.sessionVersion ?? 1;
    if (tokenSessionVersion !== activeSessionVersion) {
      res.status(401).json({
        error: 'This session was signed out from another device. Please sign in again.',
      });
      return;
    }

    const isAdminOwner = isSuperAdminEmail(decoded.email);

    if (!isAdminOwner) {
      if (!dbUser.is_active) {
        res.status(403).json({ error: 'Your account has been deactivated. Please contact administration.' });
        return;
      }
      if (decoded.role?.toUpperCase() === 'TEACHER') {
        const teacherRec = db.teachers.find((t) => t.id === decoded.teacherId || t.user_id === decoded.userId);
        const academyId = teacherRec?.academy_id || teacherRec?.id;
        if (academyId && Array.isArray(db.suspended_academies) && db.suspended_academies.includes(academyId)) {
          res.status(403).json({ error: 'This institution account is currently deactivated.' });
          return;
        }
      } else if (decoded.role?.toUpperCase() === 'STUDENT') {
        const stuRec = db.students.find((s) => s.id === decoded.studentDocId || s.user_id === decoded.userId);
        if (stuRec && !stuRec.is_active) {
          res.status(403).json({ error: 'Your student account is currently deactivated.' });
          return;
        }
        if (stuRec) {
          const ownerTeacher = db.teachers.find((t) => t.id === stuRec.teacher_id || t.academy_id === stuRec.teacher_id);
          const academyId = ownerTeacher?.academy_id || stuRec.teacher_id;
          if (academyId && Array.isArray(db.suspended_academies) && db.suspended_academies.includes(academyId)) {
            res.status(403).json({ error: 'Your institution is currently deactivated.' });
            return;
          }
        }
      }
    }

    req.user = decoded;
    next();
  } catch (err) {
    res.status(403).json({ error: 'Invalid or expired token.' });
  }
}

export const SUPER_ADMIN_EMAIL = 'alokkumar02012@gmail.com';

export function isSuperAdminEmail(email?: string | null): boolean {
  return typeof email === 'string' && email.trim().toLowerCase() === SUPER_ADMIN_EMAIL;
}

export function requireSuperAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!isSuperAdminEmail(req.user.email)) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  next();
}

export function requireTeacher(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const role = req.user.role?.toUpperCase();
  if (role !== 'TEACHER' && role !== 'ADMIN') {
    res.status(403).json({
      error: 'Access denied. This action requires Teacher administrative privileges.',
    });
    return;
  }

  next();
}

export function requireStudent(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const role = req.user.role?.toUpperCase();
  if (role !== 'STUDENT') {
    res.status(403).json({
      error: 'Access denied. This section is strictly for enrolled student accounts.',
    });
    return;
  }

  next();
}

export function getAcademyEnabledFeatures(academyId?: string | null): SchoolFeatureKey[] {
  if (!academyId) return [];
  const db = getDB();
  const map = db.academy_features || {};
  return normalizeFeatureKeys(map[academyId]);
}

export function academyHasFeature(academyId: string | undefined | null, feature: SchoolFeatureKey): boolean {
  if (!academyId) return false;
  return getAcademyEnabledFeatures(academyId).includes(feature);
}

export function resolveRequestAcademyId(req: AuthenticatedRequest): string | null {
  if (!req.user) return null;
  const db = getDB();
  const role = (req.user.role || '').toUpperCase();
  if (role === 'TEACHER' || role === 'ADMIN') {
    const teacher = db.teachers.find(
      (t) => t.user_id === req.user?.userId || (req.user?.teacherId && t.id === req.user.teacherId)
    );
    return teacher ? teacher.academy_id || teacher.id : null;
  }
  const student = db.students.find(
    (s) =>
      s.user_id === req.user?.userId ||
      (req.user?.studentId && s.student_id === req.user.studentId) ||
      (req.user?.studentDocId && s.id === req.user.studentDocId)
  );
  if (!student) return null;
  const ownerTeacher = db.teachers.find(
    (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
  );
  return ownerTeacher?.academy_id || student.teacher_id || null;
}

export function parseUserAgentSummary(req: Request): {
  device_label: string;
  browser: string;
  os: string;
  device_type: 'Mobile' | 'Tablet' | 'Desktop';
  ip_address: string;
} {
  const ua = String(req.headers['user-agent'] || '');
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  const rawIp = forwarded || req.ip || req.socket?.remoteAddress || 'Local Network';
  const ip_address = rawIp.replace(/^::ffff:/, '');

  let os = 'Unknown OS';
  if (/android/i.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/cros/i.test(ua)) os = 'ChromeOS';
  else if (/linux/i.test(ua)) os = 'Linux';
  else if (/node|curl|postman|playwright/i.test(ua)) os = 'Automated Client';

  let browser = 'Web Browser';
  if (/edg\//i.test(ua)) browser = 'Microsoft Edge';
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = 'Opera';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/safari/i.test(ua)) browser = 'Safari';
  else if (/node|fetch/i.test(ua)) browser = 'API Client';

  const device_type: 'Mobile' | 'Tablet' | 'Desktop' = /ipad|tablet/i.test(ua)
    ? 'Tablet'
    : /mobile|iphone|android/i.test(ua)
    ? 'Mobile'
    : 'Desktop';

  const device_label = `${os} • ${browser} (${device_type})`;
  return { device_label, browser, os, device_type, ip_address };
}

export function recordUserLoginActivity(
  req: Request,
  user: User,
  params: {
    loginId?: string;
    academyId?: string;
    academyName?: string;
    authMethod?: 'password' | 'signup';
  }
): LoginActivityEntry {
  const db = getDB();
  if (!Array.isArray(db.login_activities)) {
    db.login_activities = [];
  }
  const now = new Date().toISOString();
  const uaInfo = parseUserAgentSummary(req);
  user.session_version = user.session_version || 1;
  user.last_login_at = now;

  const upperRole = (user.role || '').toUpperCase();
  const resolvedRole: 'TEACHER' | 'STUDENT' | 'ADMIN' = isSuperAdminEmail(user.email)
    ? 'ADMIN'
    : upperRole === 'TEACHER'
    ? 'TEACHER'
    : 'STUDENT';

  const entry: LoginActivityEntry = {
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    user_id: user.id,
    role: resolvedRole,
    user_name: user.name,
    user_email: user.email,
    login_id: params.loginId,
    academy_id: params.academyId,
    academy_name: params.academyName,
    device_label: uaInfo.device_label,
    browser: uaInfo.browser,
    os: uaInfo.os,
    device_type: uaInfo.device_type,
    ip_address: uaInfo.ip_address,
    auth_method: params.authMethod || 'password',
    session_version: user.session_version,
    revoked: false,
    logged_in_at: now,
  };

  db.login_activities.unshift(entry);
  if (db.login_activities.length > 2500) {
    db.login_activities = db.login_activities.slice(0, 2500);
  }
  return entry;
}

export function requireAcademyFeature(feature: SchoolFeatureKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const academyId = resolveRequestAcademyId(req);
    if (!academyId || !academyHasFeature(academyId, feature)) {
      res.status(403).json({
        error: 'This module is not enabled for your school. Please contact platform administration.',
      });
      return;
    }
    next();
  };
}

