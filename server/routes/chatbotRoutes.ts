import { Router, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getDB, saveDB } from '../db';
import { JWT_SECRET, TokenPayload } from '../auth';
import {
  generateSmartChatbotReply,
  SmartChatContext,
  SmartChatHistoryTurn,
} from '../../src/utils/smartChatbotEngine.ts';
import {
  generateAIChatbotReply,
  GeminiAssistantError,
  hasConfiguredGeminiKey,
} from '../geminiClient';

export const chatbotRouter = Router();

interface OptionalUserContext extends SmartChatContext {
  userId?: string;
  email?: string;
}

async function resolveOptionalContext(req: Request): Promise<OptionalUserContext> {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
  if (!token) return {};

  const db = getDB();
  let decoded: TokenPayload | null = null;
  try {
    decoded = jwt.verify(token, JWT_SECRET) as TokenPayload;
  } catch {
    return {};
  }

  const dbUser = db.users.find((u) => u.id === decoded?.userId);
  if (!dbUser) return {};

  const decodedUserId = dbUser.id;
  const decodedRole = dbUser.role;
  const decodedName = dbUser.name;
  const decodedEmail = dbUser.email;

  const teacher = db.teachers.find(
    (t) => t.user_id === decodedUserId || (decodedEmail && t.email?.toLowerCase() === decodedEmail.toLowerCase())
  );
  if (teacher) {
    const academyId = teacher.academy_id || teacher.id;
    const academyTeachers = db.teachers.filter((t) => (t.academy_id || t.id) === academyId);
    const academyTeacherIds = new Set(academyTeachers.map((t) => t.id));
    academyTeacherIds.add(academyId);

    const studentCount = db.students.filter((s) => academyTeacherIds.has(s.teacher_id)).length;
    const classCount = db.classes.filter((c) => academyTeacherIds.has(c.teacher_id)).length;
    const testCount = db.tests.filter((t) => academyTeacherIds.has(t.teacher_id)).length;
    const materialCount = db.materials.filter((m) => academyTeacherIds.has(m.teacher_id)).length;

    return {
      userId: decodedUserId,
      role: 'TEACHER',
      name: teacher.name || decodedName,
      email: teacher.email || decodedEmail,
      academyName: teacher.academy_name || teacher.institution,
      academyCode: teacher.academy_code,
      principalName: teacher.school_profile?.principal_name,
      vicePrincipalName: teacher.school_profile?.vice_principal_name,
      liveStats: {
        studentCount,
        classCount,
        teacherCount: academyTeachers.length,
        testCount,
        materialCount,
      },
    };
  }

  const student = db.students.find((s) => s.user_id === decodedUserId);
  if (student) {
    const ownerTeacher = db.teachers.find(
      (t) => t.id === student.teacher_id || t.academy_id === student.teacher_id
    );
    const stuAttendance = db.attendance.filter((a) => a.student_id === student.id);
    const presentCount = stuAttendance.filter(
      (a) => a.status === 'present' || a.status === 'late'
    ).length;
    const attendanceRate =
      stuAttendance.length > 0 ? Math.round((presentCount / stuAttendance.length) * 100) : 0;

    const stuMarks = db.marks.filter((m) => m.student_id === student.id);
    const totalGot = stuMarks.reduce((sum, m) => sum + (Number(m.marks_obtained) || 0), 0);
    const totalMax = stuMarks.reduce((sum, m) => sum + (Number(m.max_marks) || 0), 0);
    const avgMarksPercent = totalMax > 0 ? Math.round((totalGot / totalMax) * 100) : 0;

    return {
      userId: decodedUserId,
      role: 'STUDENT',
      name: student.name || decodedName,
      email: student.email || decodedEmail,
      academyName: student.academy_name || ownerTeacher?.academy_name || ownerTeacher?.institution,
      academyCode: student.academy_code || ownerTeacher?.academy_code,
      principalName: ownerTeacher?.school_profile?.principal_name,
      vicePrincipalName: ownerTeacher?.school_profile?.vice_principal_name,
      className: [student.class_name, student.section].filter(Boolean).join(' - '),
      liveStats: {
        attendanceRate,
        avgMarksPercent,
      },
    };
  }

  return {
    userId: decodedUserId,
    role: decodedRole,
    name: decodedName,
    email: decodedEmail,
  };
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
      academy_id: '',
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
    if (params.ctx.academyName) session.academy_name = params.ctx.academyName;
    if (params.infoSubmitted) session.info_submitted = true;
    session.last_activity_at = now;
  }

  if (db.chat_sessions.length > 500) {
    db.chat_sessions = db.chat_sessions.slice(0, 500);
  }

  return session;
}

// Detect whether the live backend is published and AI mode is active
chatbotRouter.get('/status', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json({
    ok: true,
    published: true,
    mode: hasConfiguredGeminiKey() ? 'ai' : 'manual',
  });
});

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
  } catch {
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
      academy_id: '',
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

// Handle multi-turn assistant messages via AI when published/configured, or Manual Mode when unpublished/offline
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
      forceManual,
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

    const normalizedHistory: SmartChatHistoryTurn[] = Array.isArray(history)
      ? history
          .slice(-12)
          .filter((turn) => turn && typeof turn.text === 'string' && turn.text.trim())
          .map((turn) => ({
            role: turn.role === 'assistant' || turn.role === 'model' ? 'assistant' : 'user',
            text: turn.text.trim().slice(0, 4000),
          }))
      : [];

    const enrichedContext: SmartChatContext = {
      ...ctx,
      name: ctx.name || (typeof visitorName === 'string' ? visitorName.trim() : undefined),
      visitorStatus: typeof visitorStatus === 'string' ? visitorStatus.trim() : undefined,
    };

    let replyText = '';
    let mode: 'ai' | 'manual' = 'manual';

    const canUseAI = !forceManual && hasConfiguredGeminiKey();
    if (canUseAI) {
      try {
        replyText = await generateAIChatbotReply({
          message: cleanMessage,
          history: normalizedHistory,
          context: enrichedContext,
        });
        mode = 'ai';
      } catch (aiErr: any) {
        if (aiErr instanceof GeminiAssistantError && aiErr.isOfflineNetwork) {
          // Server is offline / cannot reach AI endpoint -> seamlessly switch to Manual Mode
          replyText = generateSmartChatbotReply({
            message: cleanMessage,
            history: normalizedHistory,
            context: enrichedContext,
          });
          mode = 'manual';
        } else {
          // Propagate explicit API errors (400/403/429/404) so client knows instead of silently masking
          const status = aiErr instanceof GeminiAssistantError ? aiErr.status : 502;
          saveDB();
          res.status(status).json({
            error: aiErr?.message || 'AI Assistant could not respond right now.',
            canFallbackManual: true,
          });
          return;
        }
      }
    } else {
      // App is unpublished / no API key configured / manual requested -> Manual built-in engine
      replyText = generateSmartChatbotReply({
        message: cleanMessage,
        history: normalizedHistory,
        context: enrichedContext,
      });
      mode = 'manual';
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
      mode,
    });
  } catch (err: any) {
    console.error('Chatbot message error:', err);
    res.status(500).json({
      error: 'Unable to process message right now. Please try again.',
    });
  }
});
