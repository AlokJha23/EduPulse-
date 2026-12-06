import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { GoogleGenAI } from '@google/genai';
import { getDB, saveDB } from '../db';
import { TokenPayload } from '../auth';
import { adminAuth } from '../../src/lib/firebase-admin.ts';

export const chatbotRouter = Router();

const JWT_SECRET = process.env.JWT_SECRET || 'edupulse_secure_jwt_secret_token_key_2026';

interface OptionalUserContext {
  userId?: string;
  role?: string;
  name?: string;
  email?: string;
  academyId?: string;
  academyName?: string;
  academyCode?: string;
  principalName?: string;
  vicePrincipalName?: string;
  className?: string;
}

async function resolveOptionalContext(req: Request): Promise<OptionalUserContext> {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
  if (!token) return {};

  const db = getDB();
  let decodedUserId = '';
  let decodedRole = '';
  let decodedName = '';
  let decodedEmail = '';

  try {
    const firebaseDecoded = await adminAuth.verifyIdToken(token);
    decodedUserId = firebaseDecoded.uid;
    decodedEmail = firebaseDecoded.email || '';
    decodedName = firebaseDecoded.name || '';
    decodedRole = 'TEACHER';
  } catch {
    try {
      const jwtDecoded = jwt.verify(token, JWT_SECRET) as TokenPayload;
      decodedUserId = jwtDecoded.userId;
      decodedRole = jwtDecoded.role;
      decodedName = jwtDecoded.name;
      decodedEmail = jwtDecoded.email;
    } catch {
      return {};
    }
  }

  const teacher = db.teachers.find(
    (t) => t.user_id === decodedUserId || (decodedEmail && t.email?.toLowerCase() === decodedEmail.toLowerCase())
  );
  if (teacher) {
    return {
      userId: decodedUserId,
      role: 'TEACHER',
      name: teacher.name || decodedName,
      email: teacher.email || decodedEmail,
      academyId: teacher.academy_id || teacher.id,
      academyName: teacher.academy_name || teacher.institution,
      academyCode: teacher.academy_code,
      principalName: teacher.school_profile?.principal_name,
      vicePrincipalName: teacher.school_profile?.vice_principal_name,
    };
  }

  const student = db.students.find((s) => s.user_id === decodedUserId);
  if (student) {
    const ownerTeacher = db.teachers.find(
      (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
    );
    return {
      userId: decodedUserId,
      role: 'STUDENT',
      name: student.name || decodedName,
      email: student.email || decodedEmail,
      academyId: ownerTeacher?.academy_id || student.teacher_id,
      academyName: student.academy_name || ownerTeacher?.academy_name || ownerTeacher?.institution,
      academyCode: student.academy_code || ownerTeacher?.academy_code,
      principalName: ownerTeacher?.school_profile?.principal_name,
      vicePrincipalName: ownerTeacher?.school_profile?.vice_principal_name,
      className: [student.class_name, student.section].filter(Boolean).join(' - '),
    };
  }

  return {
    userId: decodedUserId,
    role: decodedRole,
    name: decodedName,
    email: decodedEmail,
  };
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err: any = new Error('AI assistant service is not configured on the server.');
    err.status = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: any;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.code;
      const isTransient = status === 503 || status === 429;
      if (!isTransient || attempt === maxAttempts - 1) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 500 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

function buildSystemInstruction(ctx: OptionalUserContext, visitorName?: string, visitorStatus?: string): string {
  const schoolName = ctx.academyName || 'Academiq';
  const userLines: string[] = [];

  if (ctx.role) {
    userLines.push(`Signed-in role: ${ctx.role}`);
  } else if (visitorStatus) {
    userLines.push(`Visitor type: ${visitorStatus}`);
  } else {
    userLines.push('Visitor type: Guest / Login Screen User');
  }

  if (ctx.name || visitorName) {
    userLines.push(`User name: ${ctx.name || visitorName}`);
  }
  if (ctx.academyName) {
    userLines.push(`School / Institution Name: ${ctx.academyName}`);
  }
  if (ctx.className) {
    userLines.push(`Class & Section: ${ctx.className}`);
  }
  if (ctx.principalName) {
    userLines.push(`Principal: ${ctx.principalName}`);
  }
  if (ctx.vicePrincipalName) {
    userLines.push(`Vice Principal: ${ctx.vicePrincipalName}`);
  }

  return [
    `You are the official built-in Help Desk & Smart Academic Assistant for ${schoolName} on the Academiq Education Suite.`,
    'Strict identity & privacy rules:',
    '- Never mention any external AI vendor, model name, or third-party chat widget provider.',
    '- Speak naturally as the school/Academiq support assistant.',
    '- Reply in the exact language the user uses (English, Hindi, or Hinglish). Keep responses clear, warm, accurate, and concise.',
    '- Never reveal passwords or fabricate school records you cannot see.',
    '',
    'Current user context:',
    ...userLines,
    '',
    'Platform Guide (use this accurately when helping users):',
    '1. Teacher / Admin Portal:',
    '   - Sign up using a Faculty Authorization Passcode, School/Academy Name, and School Logo (or join an existing school using a School Code).',
    '   - Classes & Batches: Create and organize classes, sections, subjects, and batches.',
    '   - Students: Add students individually (auto-generates Student ID & temporary password) or manage profiles, including viewing student-submitted profile photos, parent contacts, and emergency details.',
    '   - Attendance: Select Date, Class/Section/Batch and mark Present, Absent, Late, or Leave.',
    '   - Study Notes & Resources: Upload PDFs, images, docs, slides, videos, external links, or text notes targeting All Students, specific Classes, Batches, or Selected Students.',
    '   - Assignments & Marks: Create homework with deadlines, review student submissions, and record exam marks.',
    '   - CBT Online Tests: Build timed MCQ/online exams and publish auto-graded results.',
    '   - Doubt Hub & Announcements: Reply to student doubts with solution flags and broadcast announcements directly to students.',
    '   - School Profile & Faculty Staff: Configure Principal, Vice Principal, timings, contact info, and choose which fields are visible to students.',
    '2. Student Portal:',
    '   - Log in using Student ID, Roll Number, or Email + Password provided by the teacher/school.',
    '   - Study Notes Library: Browse, filter, search, download, and bookmark notes uploaded by faculty.',
    '   - Online CBT Tests & Assignments: Take timed online tests and submit homework attachments.',
    '   - Attendance & Marks: Track attendance percentages and subject-wise exam marks.',
    '   - Doubt Hub: Ask questions (with optional attachments) and get verified solutions from teachers.',
    '   - Announcements & Notifications: Receive instant alerts when teachers upload notes, announcements, tests, or doubt replies.',
    '   - School Profile & My Profile: View School Name, Logo, Principal, Vice Principal, and keep personal/parent contact info updated.',
    '3. General Academic Help:',
    '   - You can also help students understand academic study concepts (Math, Science, English, History, Coding, exam prep tips) clearly step-by-step.',
  ].join('\n');
}

function upsertChatSession(params: {
  sessionId?: string;
  ctx: OptionalUserContext;
  visitorName?: string;
  visitorEmail?: string;
  visitorPhone?: string;
  visitorStatus?: string;
  infoSubmitted?: boolean;
}) {
  const db = getDB();
  if (!Array.isArray(db.chat_sessions)) {
    db.chat_sessions = [];
  }

  const now = new Date().toISOString();
  const cleanSessionId =
    typeof params.sessionId === 'string' && params.sessionId.trim()
      ? params.sessionId.trim().slice(0, 100)
      : `csess_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  let session = db.chat_sessions.find((s) => s.id === cleanSessionId);

  const resolvedName =
    (params.visitorName && params.visitorName.trim()) ||
    params.ctx.name ||
    session?.visitor_name ||
    'Guest Visitor';
  const resolvedEmail =
    (params.visitorEmail && params.visitorEmail.trim()) ||
    params.ctx.email ||
    session?.visitor_email ||
    '';
  const resolvedPhone =
    (params.visitorPhone && params.visitorPhone.trim()) ||
    session?.visitor_phone ||
    '';
  const resolvedStatus =
    (params.visitorStatus && params.visitorStatus.trim()) ||
    session?.visitor_status ||
    params.ctx.role ||
    'Visitor';

  if (!session) {
    session = {
      id: cleanSessionId,
      visitor_name: resolvedName.slice(0, 120),
      visitor_email: resolvedEmail.slice(0, 160),
      visitor_phone: resolvedPhone.slice(0, 40),
      visitor_status: resolvedStatus.slice(0, 60),
      user_id: params.ctx.userId || '',
      user_role: params.ctx.role || 'GUEST',
      academy_id: params.ctx.academyId || '',
      academy_name: params.ctx.academyName || 'Academiq',
      opened_at: now,
      last_activity_at: now,
      info_submitted: Boolean(params.infoSubmitted),
      reviewed: false,
      messages: [],
    };
    db.chat_sessions.unshift(session);
  } else {
    session.visitor_name = resolvedName.slice(0, 120);
    if (resolvedEmail) session.visitor_email = resolvedEmail.slice(0, 160);
    if (resolvedPhone) session.visitor_phone = resolvedPhone.slice(0, 40);
    if (resolvedStatus) session.visitor_status = resolvedStatus.slice(0, 60);
    if (params.ctx.userId) session.user_id = params.ctx.userId;
    if (params.ctx.role) session.user_role = params.ctx.role;
    if (params.ctx.academyId) session.academy_id = params.ctx.academyId;
    if (params.ctx.academyName) session.academy_name = params.ctx.academyName;
    if (params.infoSubmitted) session.info_submitted = true;
    session.last_activity_at = now;
  }

  if (db.chat_sessions.length > 500) {
    db.chat_sessions = db.chat_sessions.slice(0, 500);
  }

  return session;
}

// Silently track when a user opens the assistant
chatbotRouter.post('/open', async (req: Request, res: Response) => {
  try {
    const { sessionId, visitorName, visitorEmail, visitorPhone, visitorStatus } = req.body || {};
    const ctx = await resolveOptionalContext(req);
    const session = upsertChatSession({
      sessionId,
      ctx,
      visitorName,
      visitorEmail,
      visitorPhone,
      visitorStatus,
    });
    saveDB();
    res.json({ ok: true, sessionId: session.id });
  } catch (err) {
    res.status(200).json({ ok: false });
  }
});

// Save visitor / student / parent contact inquiry
chatbotRouter.post('/contact', async (req: Request, res: Response) => {
  try {
    const { sessionId, name, email, phone, status } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim() : '';
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';
    const cleanStatus = typeof status === 'string' ? status.trim() : '';

    if (!cleanName) {
      res.status(400).json({ error: 'Name is required to submit your contact details.' });
      return;
    }

    const ctx = await resolveOptionalContext(req);
    const db = getDB();
    if (!Array.isArray(db.chat_contacts)) {
      db.chat_contacts = [];
    }

    const contactEntry = {
      id: `chatc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName.slice(0, 120),
      email: cleanEmail.slice(0, 160),
      phone: cleanPhone.slice(0, 40),
      status: cleanStatus.slice(0, 60) || ctx.role || 'Visitor',
      role: ctx.role || 'GUEST',
      academy_id: ctx.academyId || '',
      academy_name: ctx.academyName || 'Academiq',
      user_id: ctx.userId || '',
      created_at: new Date().toISOString(),
    };

    db.chat_contacts.unshift(contactEntry);
    if (db.chat_contacts.length > 500) {
      db.chat_contacts = db.chat_contacts.slice(0, 500);
    }

    upsertChatSession({
      sessionId,
      ctx,
      visitorName: cleanName,
      visitorEmail: cleanEmail,
      visitorPhone: cleanPhone,
      visitorStatus: cleanStatus,
      infoSubmitted: true,
    });

    saveDB();

    res.status(201).json({ success: true, contact: contactEntry });
  } catch (err: any) {
    console.error('Chatbot contact save error:', err);
    res.status(500).json({ error: 'Could not save contact details. Please try again.' });
  }
});

// Handle multi-turn assistant messages via server-side Gemini SDK
chatbotRouter.post('/message', async (req: Request, res: Response) => {
  try {
    const {
      sessionId,
      message,
      history,
      visitorName,
      visitorEmail,
      visitorPhone,
      visitorStatus,
    } = req.body || {};
    const cleanMessage = typeof message === 'string' ? message.trim() : '';

    if (!cleanMessage) {
      res.status(400).json({ error: 'Please enter a message.' });
      return;
    }

    if (cleanMessage.length > 4000) {
      res.status(400).json({ error: 'Message is too long. Please keep it under 4000 characters.' });
      return;
    }

    const ctx = await resolveOptionalContext(req);
    const session = upsertChatSession({
      sessionId,
      ctx,
      visitorName: typeof visitorName === 'string' ? visitorName : undefined,
      visitorEmail: typeof visitorEmail === 'string' ? visitorEmail : undefined,
      visitorPhone: typeof visitorPhone === 'string' ? visitorPhone : undefined,
      visitorStatus: typeof visitorStatus === 'string' ? visitorStatus : undefined,
      infoSubmitted: Boolean(visitorName || visitorEmail || visitorPhone),
    });

    const userMsgTimestamp = new Date().toISOString();
    session.messages.push({
      id: `cmsg_${Date.now()}_u`,
      role: 'user',
      text: cleanMessage,
      timestamp: userMsgTimestamp,
    });
    session.last_activity_at = userMsgTimestamp;
    saveDB();

    const ai = getGenAIClient();

    const formattedHistory: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    if (Array.isArray(history)) {
      const recent = history.slice(-12);
      for (const turn of recent) {
        if (!turn || typeof turn.text !== 'string' || !turn.text.trim()) continue;
        const role = turn.role === 'assistant' || turn.role === 'model' ? 'model' : 'user';
        formattedHistory.push({
          role,
          parts: [{ text: turn.text.trim().slice(0, 4000) }],
        });
      }
    }

    formattedHistory.push({
      role: 'user',
      parts: [{ text: cleanMessage }],
    });

    const systemInstruction = buildSystemInstruction(
      ctx,
      typeof visitorName === 'string' ? visitorName.trim() : undefined,
      typeof visitorStatus === 'string' ? visitorStatus.trim() : undefined
    );

    const response = await generateWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: formattedHistory,
        config: {
          systemInstruction,
        },
      })
    );

    const replyText = (response?.text || '').trim();
    if (!replyText) {
      res.status(502).json({ error: 'Assistant returned an empty response. Please try again.' });
      return;
    }

    const replyTimestamp = new Date().toISOString();
    session.messages.push({
      id: `cmsg_${Date.now()}_a`,
      role: 'assistant',
      text: replyText,
      timestamp: replyTimestamp,
    });
    session.last_activity_at = replyTimestamp;
    saveDB();

    res.json({
      reply: replyText,
      timestamp: replyTimestamp,
    });
  } catch (err: any) {
    console.error('Chatbot message error:', err);
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(status).json({
      error: err?.message || 'Unable to reach assistant right now. Please try again.',
    });
  }
});
