export interface SmartChatContext {
  role?: string;
  name?: string;
  academyName?: string;
  academyCode?: string;
  principalName?: string;
  vicePrincipalName?: string;
  className?: string;
  visitorStatus?: string;
  liveStats?: {
    studentCount?: number;
    classCount?: number;
    teacherCount?: number;
    testCount?: number;
    materialCount?: number;
    attendanceRate?: number;
    avgMarksPercent?: number;
  };
}

export interface SmartChatHistoryTurn {
  role: 'user' | 'assistant' | 'model';
  text: string;
}

type LanguageMode = 'hinglish' | 'en';

const HINGLISH_MARKERS = [
  'kaise', 'kya', 'hai', 'hain', 'nahi', 'nhi', 'chahiye', 'madad', 'batao', 'bataiye',
  'karna', 'karein', 'karu', 'krna', 'kru', 'hota', 'hoti', 'mera', 'meri', 'mere',
  'apna', 'apni', 'kitna', 'kitne', 'kab', 'kahan', 'kyu', 'kyon', 'samjhao', 'samjha',
  'bhai', 'sir', 'ji', 'acha', 'thik', 'theek', 'shukriya', 'dhanyavad', 'namaste',
  'wala', 'wali', 'wale', 'se', 'ko', 'ka', 'ki', 'me', 'mein', 'par', 'pe', 'aur',
  'bhi', 'toh', 'abhi', 'kuch', 'koi', 'sab', 'poora', 'naya', 'banaye', 'bana',
  'dalna', 'dekhe', 'dekhna', 'milega', 'milta', 'hoga', 'hogaya', 'chalta', 'chale',
];

function detectLanguage(text: string, history?: SmartChatHistoryTurn[]): LanguageMode {
  const combined = [text, ...(history || []).slice(-2).map((h) => h.text)].join(' ');
  if (/[\u0900-\u097F]/.test(text)) {
    return 'hinglish';
  }
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let hits = 0;
  for (const tok of tokens) {
    if (HINGLISH_MARKERS.includes(tok)) {
      hits += 1;
    }
  }
  if (hits >= 1 && (hits >= 2 || tokens.length <= 6)) {
    return 'hinglish';
  }
  if (/[\u0900-\u097F]/.test(combined) && tokens.length <= 4) {
    return 'hinglish';
  }
  return 'en';
}

// Safe arithmetic parser (no eval / no Function)
function evaluateSafeArithmetic(rawInput: string): string | null {
  const cleaned = rawInput
    .toLowerCase()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/\bwhat is\b|\bcalculate\b|\bsolve\b|\bkitna hota hai\b|\bkitna hoga\b|\bbatao\b|\?/g, ' ')
    .trim();

  // Check "X% of Y"
  const percentMatch = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*%\s*(?:of|ka)\s*(-?\d+(?:\.\d+)?)$/);
  if (percentMatch) {
    const pct = parseFloat(percentMatch[1]);
    const total = parseFloat(percentMatch[2]);
    if (Number.isFinite(pct) && Number.isFinite(total)) {
      const val = (pct / 100) * total;
      return `${pct}% of ${total} = **${Number.isInteger(val) ? val : Number(val.toFixed(4))}**`;
    }
  }

  // Only allow numbers, spaces, operators + - * / ^ ( ) .
  if (!/^[\d\s+\-*/().^]+$/.test(cleaned)) {
    return null;
  }
  if (!/\d/.test(cleaned) || !/[+\-*/^]/.test(cleaned)) {
    return null;
  }

  // Tokenize
  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/\d|\./.test(ch)) {
      let numStr = '';
      while (i < cleaned.length && /[\d.]/.test(cleaned[i])) {
        numStr += cleaned[i++];
      }
      if (!/^\d*(?:\.\d+)?$/.test(numStr) || numStr === '.') return null;
      tokens.push(numStr);
      continue;
    }
    if ('+-*/^()'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    return null;
  }

  if (tokens.length < 3) return null;

  let pos = 0;
  function parseExpression(): number {
    let left = parseTerm();
    while (pos < tokens.length && (tokens[pos] === '+' || tokens[pos] === '-')) {
      const op = tokens[pos++];
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (pos < tokens.length && (tokens[pos] === '*' || tokens[pos] === '/')) {
      const op = tokens[pos++];
      const right = parsePower();
      if (op === '/' && right === 0) throw new Error('Division by zero');
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (pos < tokens.length && tokens[pos] === '^') {
      pos++;
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (tokens[pos] === '-') {
      pos++;
      return -parsePrimary();
    }
    if (tokens[pos] === '+') {
      pos++;
      return parsePrimary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = tokens[pos];
    if (tok === '(') {
      pos++;
      const val = parseExpression();
      if (tokens[pos] !== ')') throw new Error('Mismatched parenthesis');
      pos++;
      return val;
    }
    if (tok === undefined || !/^\d*(?:\.\d+)?$/.test(tok)) {
      throw new Error('Unexpected token');
    }
    pos++;
    return parseFloat(tok);
  }

  try {
    const result = parseExpression();
    if (pos !== tokens.length || !Number.isFinite(result)) {
      return null;
    }
    const formatted = Number.isInteger(result) ? String(result) : String(Number(result.toFixed(6)));
    return `${cleaned} = **${formatted}**`;
  } catch {
    return null;
  }
}

interface KnowledgeTopic {
  id: string;
  keywords: string[];
  phrases?: string[];
  priority?: number;
  reply: (lang: LanguageMode, ctx: SmartChatContext) => string;
}

const KNOWLEDGE_BASE: KnowledgeTopic[] = [
  {
    id: 'greeting',
    keywords: ['hi', 'hello', 'hey', 'hii', 'helo', 'namaste', 'good morning', 'good afternoon', 'good evening', 'salam'],
    priority: 1,
    reply: (lang, ctx) => {
      const school = ctx.academyName || 'Academiq';
      const who = ctx.name ? ` ${ctx.name}` : '';
      if (lang === 'hinglish') {
        return [
          `Namaste${who}! **${school} Assistant** me aapka swagat hai.`,
          `Main offline/unpublished mode me bhi turant madad kar sakta hoon. Aap mujhse pooch sakte hain:`,
          `- Teacher Sign Up, Students Add karna, Attendance & Marks`,
          `- **Study Planner & 25-min Pomodoro Timer**, CBT Tests & Notes`,
          `- **Academic Year Promotion & Archived Records**, Community & Badges`,
          `- Maths calculations (jaise \`18% of 500\`) aur quick study formulas`,
        ].join('\n');
      }
      return [
        `Hello${who}! Welcome to **${school} Assistant**.`,
        `I can help you right away (even offline or unpublished). You can ask me about:`,
        `- Teacher Sign Up, Adding Students, Attendance & Marks`,
        `- **Study Planner & 25-min Pomodoro Timer**, Notes & CBT Tests`,
        `- **Class Promotion & Archive Records**, Community, Gallery & Badges`,
        `- Quick math calculations (like \`18% of 500\`) & study formulas`,
      ].join('\n');
    },
  },
  {
    id: 'thanks',
    keywords: ['thanks', 'thank you', 'thx', 'shukriya', 'dhanyavad', 'ok thanks', 'nice', 'great', 'awesome', 'bahut badhiya'],
    priority: 1,
    reply: (lang) =>
      lang === 'hinglish'
        ? 'Aapka swagat hai! Agar school portal, login, notes, tests ya study se जुड़ा koi aur sawaal ho to zaroor poochein.'
        : "You're welcome! Let me know anytime if you need help with classes, notes, tests, login, or study topics.",
  },
  {
    id: 'language_switch',
    keywords: ['hindi', 'hinglish', 'english', 'language', 'bhasha'],
    phrases: ['hindi me', 'hinglish me', 'hindi mein', 'english me'],
    priority: 4,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            'Bilkul! Ab main aapse **Hindi / Hinglish** me baat kar raha hoon.',
            'Bataiye aapko kis cheez me madad chahiye?',
            '- Teacher / School Sign Up kaise karein',
            '- Students kaise add karein ya login karein',
            '- Notes, Attendance, Assignments ya CBT Online Test',
            '- Study formulas / Maths calculation',
          ].join('\n')
        : 'Sure! You can ask questions in **English**, **Hindi**, or **Hinglish**, and I will reply in the same language. What would you like help with?',
  },
  {
    id: 'teacher_signup',
    keywords: ['signup', 'sign up', 'register', 'registration', 'passcode', 'faculty passcode', 'school code', 'new school', 'create account'],
    phrases: ['teacher sign up', 'teachers sign up', 'how do teachers sign up', 'school logo', 'faculty authorization'],
    priority: 8,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Teacher / School Sign Up karne ka tarika:**',
            '- Login page par **Teacher Sign Up** tab select karein.',
            '- **Faculty Authorization Passcode** daalein (institution administrator dwara diya gaya passcode), aur kisi existing school ko join karne ke liye uska **School Code** bhi daal sakte hain.',
            '- Apna Name, Teacher ID (jaise `TCH-01`), Email, Password (kam se kam 6 characters), Subject aur School Name + Logo bharein.',
            '- Submit karte hi aapka school workspace aur Class 1–12 automatically ready ho jayega!',
          ].join('\n')
        : [
            '**How Teachers / Schools Sign Up:**',
            '- Open the **Teacher Sign Up** tab on the login screen.',
            '- Enter the authorized **Faculty Authorization Passcode** provided by your institution administrator, plus an existing **School Code** if joining an existing school.',
            '- Fill in your Name, Teacher ID, Email, Password (min 6 characters), Subject, School Name, and optional School Logo.',
            '- Once created, your school dashboard and starter classes (Class 1–12) are provisioned immediately.',
          ].join('\n'),
  },
  {
    id: 'student_login',
    keywords: ['student login', 'students log in', 'student id', 'login', 'signin', 'sign in', 'roll number', 'temporary password'],
    phrases: ['how do students log in', 'how students login', 'student kaise login', 'login kaise kare'],
    priority: 7,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Student Login kaise karein:**',
            '- Students khud self-signup nahi kar sakte; unka account pehle **Teacher** apne dashboard se banate hain.',
            '- Login page par **Student Login** tab par jaayein.',
            '- Apna **Student ID** (jaise `STU-...`), **Roll Number**, ya **Email** aur Teacher dwara diya gaya **Password** daalein.',
            '- Pehli baar login par aap apna naya personal password set kar sakte hain.',
          ].join('\n')
        : [
            '**How Students Log In:**',
            '- Student accounts are created by Teachers/School Admins (direct student self-signup is restricted for security).',
            '- Switch to the **Student Login** tab on the login page.',
            '- Enter your **Student ID**, **Roll Number**, or **Email** along with the password provided by your teacher.',
            '- On first login, you may be prompted to update your temporary password.',
          ].join('\n'),
  },
  {
    id: 'add_students',
    keywords: ['add student', 'new student', 'enroll', 'admission', 'csv', 'bulk import', 'create student', 'student account'],
    phrases: ['add new students', 'student kaise add', 'add students'],
    priority: 8,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Naye Students add karne ka tarika (Teacher Portal):**',
            '- Teacher Dashboard me **Students** section kholein.',
            '- **Add Student** button par click karein aur Name, Class/Section, Batch, Email/Phone bharein.',
            '- Save karte hi system automatically **Student ID** aur **Temporary Password** generate kar deta hai, jise aap student ke saath share kar sakte hain.',
            '- Agar Bulk CSV Import enabled hai to ek saath poori class ki CSV list bhi upload kar sakte hain.',
          ].join('\n')
        : [
            '**How to Add New Students (Teacher Portal):**',
            '- Open the **Students** section in your Teacher Dashboard.',
            '- Click **Add Student** and enter the student’s name, class, section, batch, and contact details.',
            '- Submitting automatically generates a unique **Student ID** and **temporary password** that you can share with the student.',
            '- If enabled for your school, you can also import multiple students at once via **Bulk CSV Import**.',
          ].join('\n'),
  },
  {
    id: 'study_notes',
    keywords: ['notes', 'material', 'materials', 'pdf', 'upload', 'study', 'resource', 'bookmark', 'download'],
    phrases: ['share notes', 'upload notes', 'find uploaded notes', 'study notes', 'notes kahan'],
    priority: 7,
    reply: (lang, ctx) => {
      const isStu = (ctx.role || '').toUpperCase() === 'STUDENT';
      if (lang === 'hinglish') {
        return isStu
          ? [
              '**Uploaded Study Notes dekhne ka tarika:**',
              '- Student Dashboard me **Study Notes** / **Materials** tab par jaayein.',
              '- Subject, Class, ya Search box se notes filter karein.',
              '- Kisi bhi PDF, link, ya image note ko aap turant view, download ya **Bookmark** kar sakte hain.',
            ].join('\n')
          : [
              '**Students ko Notes / Study Material kaise bhejein:**',
              '- Teacher Dashboard me **Study Notes** / **Materials** section kholein.',
              '- Title, Subject aur Material Type (PDF, Image, Video/Link, ya Text Note) select karein.',
              '- Target audience chunein: **All Students**, specific **Class**, **Batch**, ya **Selected Students**.',
              '- Upload karte hi students ko automatic notification mil jaati hai.',
            ].join('\n');
      }
      return isStu
        ? [
            '**Where to Find Uploaded Study Notes:**',
            '- Open the **Study Notes / Materials** tab in your Student Dashboard.',
            '- Filter by subject, category, or keyword search.',
            '- You can preview, download attachments, or **Bookmark** important notes for quick revision.',
          ].join('\n')
        : [
            '**How to Share Study Notes with Students:**',
            '- Go to **Study Notes / Materials** in the Teacher Dashboard.',
            '- Choose the format (PDF, document, image, video/web link, or rich text note) and fill in title & subject.',
            '- Target **All Students**, a specific **Class/Section**, **Batch**, or **Selected Students**, then publish.',
          ].join('\n');
    },
  },
  {
    id: 'cbt_tests',
    keywords: ['test', 'tests', 'cbt', 'exam', 'quiz', 'mcq', 'question bank', 'online test', 'leaderboard', 'rank'],
    phrases: ['online test', 'cbt test', 'create a cbt', 'take an online', 'test kaise'],
    priority: 8,
    reply: (lang, ctx) => {
      const isStu = (ctx.role || '').toUpperCase() === 'STUDENT';
      if (lang === 'hinglish') {
        return isStu
          ? [
              '**Online CBT Test kaise dein:**',
              '- Student Dashboard me **CBT Tests** tab open karein.',
              '- Active / Scheduled test par **Start Test** click karein (timer upar chalta rahega).',
              '- Sabhi MCQ questions attempt karke **Submit Test** dabayein — result aur score turant calculate ho jaate hain!',
            ].join('\n')
          : [
              '**CBT Online Test kaise banayein (Teacher Portal):**',
              '- Dashboard me **CBT Tests** section me jaayein aur **Create Test** par click karein.',
              '- Title, Subject, Class/Batch, Time Duration (minutes) aur Marks per Question set karein.',
              '- MCQ questions (4 options + correct answer) add karein aur test ko **Publish** karein.',
              '- Students ke submit karte hi auto-grading, rank aur results dashboard me dikhte hain.',
            ].join('\n');
      }
      return isStu
        ? [
            '**How to Take an Online CBT Test:**',
            '- Navigate to **CBT Tests** in your Student Dashboard.',
            '- Click **Start Test** on any active exam to launch the timed MCQ interface.',
            '- Select your answers and submit before the timer ends to receive instant auto-graded scores.',
          ].join('\n')
        : [
            '**How to Create a CBT Online Test:**',
            '- Open **CBT Tests** in the Teacher Dashboard and click **Create Test**.',
            '- Set the test title, subject, target class/batch, duration, and marking rules.',
            '- Add MCQ questions with options and correct answers, then publish it for students.',
          ].join('\n');
    },
  },
  {
    id: 'attendance_marks',
    keywords: ['attendance', 'present', 'absent', 'late', 'marks', 'grade', 'result', 'report card', 'percentage'],
    phrases: ['check my attendance', 'mark attendance', 'attendance & marks', 'attendance kaise'],
    priority: 7,
    reply: (lang, ctx) => {
      const stats = ctx.liveStats;
      if (lang === 'hinglish') {
        const extra =
          stats && (stats.attendanceRate !== undefined || stats.avgMarksPercent !== undefined)
            ? `\n- **Aapka Live Record:** Attendance: **${stats.attendanceRate ?? 0}%** | Avg Marks: **${stats.avgMarksPercent ?? 0}%**`
            : '';
        return [
          '**Attendance & Marks Guide:**',
          '- **Students:** Apne dashboard me **Attendance** aur **Marks / Results** tab se subject-wise marks aur daily attendance % dekh sakte hain.',
          '- **Teachers:** **Attendance** tab me Date + Class chunkar Present/Absent/Late/Leave mark karein, aur **Marks** tab me exam scores enter karein.',
          extra,
        ]
          .filter(Boolean)
          .join('\n');
      }
      const extra =
        stats && (stats.attendanceRate !== undefined || stats.avgMarksPercent !== undefined)
          ? `\n- **Your Live Summary:** Attendance: **${stats.attendanceRate ?? 0}%** | Avg Marks: **${stats.avgMarksPercent ?? 0}%**`
          : '';
      return [
        '**Attendance & Marks Overview:**',
        '- **Students:** Open the **Attendance** and **Marks** tabs in your Student Portal to track attendance % and subject-wise exam scores.',
        '- **Teachers:** Select a Date and Class/Batch in **Attendance** to mark Present, Absent, Late, or Leave, and record exam scores under **Marks**.',
        extra,
      ]
        .filter(Boolean)
        .join('\n');
    },
  },
  {
    id: 'assignments',
    keywords: ['assignment', 'assignments', 'homework', 'submission', 'submit', 'deadline'],
    priority: 6,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Assignments / Homework System:**',
            '- **Teachers:** Homework title, instructions, due date aur optional file attach karke class/batch ko assign kar sakte hain.',
            '- **Students:** **Assignments** tab me due date se pehle apna file/answer submit kar sakte hain aur teacher feedback dekh sakte hain.',
          ].join('\n')
        : [
            '**Assignments & Homework:**',
            '- **Teachers:** Create assignments with descriptions, attachments, and deadlines for specific classes or batches.',
            '- **Students:** View pending homework in the **Assignments** tab, upload your submission before the deadline, and check grades.',
          ].join('\n'),
  },
  {
    id: 'doubts',
    keywords: ['doubt', 'doubts', 'ask question', 'question', 'solution', 'mentor', 'query'],
    phrases: ['ask a doubt', 'doubt hub'],
    priority: 7,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Doubt Hub kaise use karein:**',
            '- Student Dashboard me **Doubt Hub** par jaayein.',
            '- Subject select karein, apna sawaal likhein (aur chahe to photo/PDF attach karein), aur submit karein.',
            '- Teacher reply karte hi aapko notification milegi aur verified solution aapke thread me dikhega.',
          ].join('\n')
        : [
            '**How to Ask a Doubt:**',
            '- Open the **Doubt Hub** tab in your Student Dashboard.',
            '- Choose the subject, type your question (with optional image/file attachment), and submit.',
            '- Once a teacher replies or marks a verified solution, you receive an instant notification.',
          ].join('\n'),
  },
  {
    id: 'school_profile',
    keywords: ['school profile', 'logo', 'principal', 'vice principal', 'branding', 'timings', 'school info', 'academy'],
    phrases: ['school profile & logo', 'set school profile', 'school name'],
    priority: 7,
    reply: (lang, ctx) => {
      if (lang === 'hinglish') {
        const currentInfo = ctx.academyName
          ? `\n- **Current School:** ${ctx.academyName}${ctx.academyCode ? ` (Code: **${ctx.academyCode}**)` : ''}${ctx.principalName ? ` | Principal: **${ctx.principalName}**` : ''}`
          : '';
        return [
          '**School Profile & Logo Settings:**',
          '- Teacher Dashboard ke **School Profile** section me jaakar School Name, Logo, Principal, Vice Principal, Timings, Address aur Contact details update kar sakte hain.',
          '- Yahi se aap control kar sakte hain ki students ko kaun-kaun se fields visible honge.',
          currentInfo,
        ]
          .filter(Boolean)
          .join('\n');
      }
      const currentInfo = ctx.academyName
        ? `\n- **Current School:** ${ctx.academyName}${ctx.academyCode ? ` (Code: **${ctx.academyCode}**)` : ''}${ctx.principalName ? ` | Principal: **${ctx.principalName}**` : ''}`
        : '';
      return [
        '**School Profile & Branding:**',
        '- Head Teachers can update School Name, Logo, Principal, Vice Principal, Timings, Affiliation, and Contact info under **School Profile**.',
        '- You can also toggle which details are visible to students.',
        currentInfo,
      ]
        .filter(Boolean)
        .join('\n');
    },
  },
  {
    id: 'password_reset',
    keywords: ['password', 'forgot', 'reset', 'change password', 'locked', 'error', 'cant login'],
    phrases: ['reset password', 'forgot password', 'change password'],
    priority: 7,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Password Reset / Change karne ka tarika:**',
            '- Login karne ke baad aap settings/profile menu se **Change Password** kar sakte hain.',
            '- Agar student password bhool gaya hai, to unke **Teacher / School Admin** Students section se naya temporary password set kar sakte hain.',
            '- Agar teacher password bhool gaye hain, to Platform Admin unka account reset kar sakte hain.',
          ].join('\n')
        : [
            '**How to Change or Reset a Password:**',
            '- Once logged in, use **Change Password** in your account menu to set a new password (min 6 characters).',
            '- If a student forgets their password, their **Teacher** can reset it from the Students directory.',
            '- Teachers who lose access can request a reset from the Platform Administrator.',
          ].join('\n'),
  },
  {
    id: 'leave_ptm_id',
    keywords: ['leave', 'ptm', 'meeting', 'id card', 'admit card', 'hall ticket', 'parent'],
    priority: 6,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Leave, PTM & ID/Admit Card Modules:**',
            '- **Leave & PTM:** Students leave request apply kar sakte hain aur upcoming Parent-Teacher Meetings dekh sakte hain; teachers unhe approve/manage karte hain.',
            '- **ID Card & Admit Card:** Printable Student ID Card aur Exam Admit Card modules agar Admin ne aapke school ke liye enable kiye hain to dashboard me dikhenge.',
          ].join('\n')
        : [
            '**Leave, PTM & ID/Admit Cards:**',
            '- **Student Leave & PTM:** Students can submit leave requests and view PTM schedules; teachers review and approve them.',
            '- **Printable ID & Admit Cards:** Available directly in your dashboard when enabled for your institution by Platform Admin.',
          ].join('\n'),
  },
  {
    id: 'live_stats',
    keywords: ['how many', 'kitne', 'count', 'total', 'stats', 'summary', 'my details', 'meri details'],
    phrases: ['how many students', 'kitne students', 'total students', 'total classes', 'my class'],
    priority: 6,
    reply: (lang, ctx) => {
      const stats = ctx.liveStats;
      if (!ctx.role) {
        return lang === 'hinglish'
          ? 'Live school aur account summary dekhne ke liye pehle apne **Teacher** ya **Student** account se login karein.'
          : 'Please log in to your **Teacher** or **Student** account to view live school and academic statistics.';
      }
      if (ctx.role.toUpperCase() === 'STUDENT') {
        return lang === 'hinglish'
          ? [
              `**Aapki Student Summary (${ctx.name || 'Student'}):**`,
              `- School: **${ctx.academyName || 'Academiq'}**`,
              ctx.className ? `- Class: **${ctx.className}**` : '',
              stats?.attendanceRate !== undefined ? `- Attendance: **${stats.attendanceRate}%**` : '',
              stats?.avgMarksPercent !== undefined ? `- Average Marks: **${stats.avgMarksPercent}%**` : '',
            ]
              .filter(Boolean)
              .join('\n')
          : [
              `**Your Student Summary (${ctx.name || 'Student'}):**`,
              `- School: **${ctx.academyName || 'Academiq'}**`,
              ctx.className ? `- Class: **${ctx.className}**` : '',
              stats?.attendanceRate !== undefined ? `- Attendance: **${stats.attendanceRate}%**` : '',
              stats?.avgMarksPercent !== undefined ? `- Average Marks: **${stats.avgMarksPercent}%**` : '',
            ]
              .filter(Boolean)
              .join('\n');
      }
      return lang === 'hinglish'
        ? [
            `**${ctx.academyName || 'School'} Live Summary:**`,
            `- Total Classes: **${stats?.classCount ?? 0}**`,
            `- Total Students: **${stats?.studentCount ?? 0}**`,
            `- Faculty Count: **${stats?.teacherCount ?? 0}**`,
            `- CBT Tests: **${stats?.testCount ?? 0}** | Notes: **${stats?.materialCount ?? 0}**`,
            ctx.academyCode ? `- School Code: **${ctx.academyCode}**` : '',
          ]
            .filter(Boolean)
            .join('\n')
        : [
            `**${ctx.academyName || 'School'} Live Summary:**`,
            `- Total Classes: **${stats?.classCount ?? 0}**`,
            `- Total Students: **${stats?.studentCount ?? 0}**`,
            `- Faculty Members: **${stats?.teacherCount ?? 0}**`,
            `- CBT Tests: **${stats?.testCount ?? 0}** | Study Materials: **${stats?.materialCount ?? 0}**`,
            ctx.academyCode ? `- School Code: **${ctx.academyCode}**` : '',
          ]
            .filter(Boolean)
            .join('\n');
    },
  },
  {
    id: 'features_overview',
    keywords: ['feature', 'features', 'platform', 'about', 'what can you do', 'kya kya hai', 'offline', 'api'],
    phrases: ['what features', 'in this platform', 'bina api', 'offline work'],
    priority: 5,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Academiq Platform ke Mukhya Features (100% Built-in & Fast):**',
            '- **Teacher Portal:** Classes & Batches, Student Enrollment, Daily Attendance, Study Notes (PDF/Docs/Links), Homework & Grading, CBT Online Tests, Doubt Hub, Announcements, aur School Branding.',
            '- **Student Portal:** Study Notes Library + Bookmarks, Timed CBT Exams, Attendance & Exam Marks Tracker, Doubt Hub, aur Instant Notifications.',
            '- **Smart Help Desk:** Yeh assistant bina kisi external paid API ke hamesha instant kaam karta hai!',
          ].join('\n')
        : [
            '**Key Features in Academiq:**',
            '- **Teacher Portal:** Class & Batch Management, Student Enrollment, Attendance Marking, Study Notes Library, Assignments, CBT Online Tests, Doubt Hub, Announcements, and School Branding.',
            '- **Student Portal:** Study Materials & Bookmarks, Timed CBT Exams, Attendance & Marks Tracking, Doubt Hub, and Real-time Notifications.',
            '- **Always-On Help Desk:** Built directly into the app with zero external API key required.',
          ].join('\n'),
  },
  {
    id: 'study_planner_pomodoro',
    keywords: ['pomodoro', 'focus timer', 'study planner', 'planner', 'checklist', 'countdown', 'exam date', 'study streak'],
    phrases: ['focus timer', 'study planner', 'daily checklist', '25 min timer'],
    priority: 9,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Personal Study Planner & 25-Min Focus Timer (Students):**',
            '- Student Dashboard me **Study Planner** tab kholein.',
            '- **Exam Targets:** Apne upcoming exams aur date add karein taaki countdown dikhe.',
            '- **Smart Daily Checklist:** Ek click me **Auto-Plan Today** dabayein — exam urgency, upcoming CBT tests aur weak subjects ke hisaab se checklist khud ban jayegi.',
            '- **Pomodoro Timer:** `25m Focus` / `5m Short Break` / `15m Long Break` chalayein; har complete session aapke **Study Streak** aur 7-day chart me add hota hai!',
          ].join('\n')
        : [
            '**Personal Study Planner & 25-Min Focus Timer (Students):**',
            '- Open the **Study Planner** tab in your Student Portal.',
            '- **Exam Countdown:** Add exam subjects and target dates to track remaining days.',
            '- **Smart Auto-Plan:** Generate your daily checklist automatically based on exam urgency, upcoming CBT tests, and marks.',
            '- **Focus Timer:** Run `25m Focus`, `5m Short Break`, or `15m Long Break` sessions to build your daily study streak and 7-day chart.',
          ].join('\n'),
  },
  {
    id: 'promotion_archives',
    keywords: ['promotion', 'promote', 'next class', 'archive', 'archives', 'alumni', 'graduated', 'retain', 'academic year'],
    phrases: ['promote class', 'academic year promotion', 'previous marks', 'old marks', 'archive record'],
    priority: 9,
    reply: (lang, ctx) => {
      const isStu = (ctx.role || '').toUpperCase() === 'STUDENT';
      if (lang === 'hinglish') {
        return isStu
          ? [
              '**Purane Session ke Marks aur Attendance (Archives):**',
              '- Jab aap next class me promote hote hain, to aapke purane session ke marks, attendance aur badges delete nahi hote.',
              '- Apne **Marks** ya **Attendance** tab me upar **Session Switcher** dropdown se purana academic year select karke PDF report card aur attendance record kabhi bhi dekh sakte hain.',
            ].join('\n')
          : [
              '**Academic Year Promotion Engine (Head Teachers & Admin):**',
              '- **Promotion** tab kholein aur class chunein (jaise `Class 9 → Class 10`, `All Eligible Classes`, ya `Class 12 → Graduated`).',
              '- Preview me har student ke liye **Promote**, **Retain**, ya **Graduate** decision check karein.',
              '- Execute karte hi system pehle purane marks, attendance, CBT results aur badges ko **Archive Vault** me safe store karta hai aur phir naye session ke liye class update karta hai.',
            ].join('\n');
      }
      return isStu
        ? [
            '**Archived Marks & Attendance Records (Students):**',
            '- When you are promoted to the next class, all previous marks, attendance logs, and badges stay safely preserved.',
            '- Use the **Session Switcher** dropdown inside **Marks** or **Attendance** to view past academic years and download archived PDF report cards.',
          ].join('\n')
        : [
            '**Academic Year Promotion Engine (Head Teachers & Admin):**',
            '- Open the **Promotion** workspace and choose a source class (`Class 9 → Class 10`, `All Eligible Classes`, or `Class 12 → Graduated`).',
            '- Review per-student **Promote / Retain / Graduate** decisions in the live preview.',
            '- Executing safely archives marks, attendance, test results, and badges into the **Archive Vault** before advancing classes.',
          ].join('\n');
    },
  },
  {
    id: 'community_gallery_badges',
    keywords: ['community', 'gallery', 'photos', 'badge', 'badges', 'leaderboard', 'topper', 'classmates', 'members'],
    phrases: ['class community', 'photo gallery', 'classmates directory', 'student badges'],
    priority: 8,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Class Community, Photo Gallery, Badges & Classmates:**',
            '- **Community:** Har class ka apna alag discussion & doubt space hai jahan students sirf apni class ki posts aur teachers ki replies dekh sakte hain.',
            '- **Photo Gallery:** Authorized teachers class-wise classroom ya event photos upload kar sakte hain.',
            '- **Badges & Leaderboard:** Teachers `90%+ Attendance`, `Timely Homework`, `Test Accuracy`, aur `Class Topper` badges assign kar sakte hain — badge history aur school-wide winners sabko dikhte hain.',
            '- **Classmates:** Students sirf apni hi class ke classmates ka name, photo aur badges dekh sakte hain.',
          ].join('\n')
        : [
            '**Class Community, Photo Gallery, Badges & Classmates:**',
            '- **Class Community:** Automatic class-isolated feed for notes, polls, and peer discussions overseen by teachers.',
            '- **Class Photo Gallery:** Authorized teachers can upload class-specific event and classroom albums.',
            '- **Badges & Leaderboard:** Teachers manage class badges (`90%+ Attendance`, `Timely Homework`, `Test Accuracy`, `Class Topper`) with holder history and school-wide honors.',
            '- **Classmates Directory:** Shows members belonging strictly to your own class.',
          ].join('\n'),
  },
  {
    id: 'offline_backup',
    keywords: ['backup', 'restore', 'vault', 'unpublished', 'export', 'import', 'sync'],
    phrases: ['backup file', 'offline mode', 'without internet', 'bina internet'],
    priority: 7,
    reply: (lang) =>
      lang === 'hinglish'
        ? [
            '**Offline Mode & Portable `.academiq` Backup:**',
            '- App unpublished ya offline hone par bhi browser local storage me seamlessly chalta hai aur Assistant **Manual Mode** par switch ho jaata hai.',
            '- Settings / Backup menu se aap `.academiq` JSON vault download karke kisi bhi doosre device par restore ya merge kar sakte hain.',
          ].join('\n')
        : [
            '**Offline Mode & Portable `.academiq` Backup:**',
            '- When offline or running on an unpublished static host, the portal continues working with local browser storage and switches this Assistant to **Manual Mode**.',
            '- You can export and restore your `.academiq` portable vault file anytime to sync data across devices.',
          ].join('\n'),
  },
  {
    id: 'academic_formulas',
    keywords: [
      'formula', 'formulas', 'pythagoras', 'quadratic', 'area', 'perimeter', 'newton', 'ohm',
      'photosynthesis', 'trigonometry', 'algebra', 'science', 'math', 'maths', 'physics', 'chemistry',
      'exam tips', 'study tips', 'padhai', 'volume', 'speed', 'interest',
    ],
    priority: 5,
    reply: (lang, _ctx) =>
      lang === 'hinglish'
        ? [
            '**Quick Study & Formula Reference:**',
            '- **Pythagoras Theorem:** `a² + b² = c²` (Right-angled triangle)',
            '- **Quadratic Formula:** `x = (-b ± √(b² - 4ac)) / (2a)`',
            '- **Circle:** Area = `πr²`, Circumference = `2πr`',
            '- **Simple Interest:** `SI = (P × R × T) / 100` | **Speed:** `Distance / Time`',
            '- **Percentage:** `(Obtained / Total) × 100`',
            '- **Newton 2nd Law:** `F = m × a` | **Ohm’s Law:** `V = I × R`',
            '- **Tip:** Aap mujhe direct calculation bhi de sakte hain jaise `15% of 480` ya `(24 * 5) + 30`!',
          ].join('\n')
        : [
            '**Quick Study & Formula Reference:**',
            '- **Pythagoras Theorem:** `a² + b² = c²` (Right triangle)',
            '- **Quadratic Formula:** `x = (-b ± √(b² - 4ac)) / (2a)`',
            '- **Circle:** Area = `πr²`, Circumference = `2πr`',
            '- **Simple Interest:** `SI = (P × R × T) / 100` | **Speed:** `Distance / Time`',
            '- **Percentage:** `(Obtained / Total) × 100`',
            '- **Newton’s 2nd Law:** `F = m × a` | **Ohm’s Law:** `V = I × R`',
            '- **Tip:** You can also send me math calculations directly like `15% of 480` or `(24 * 5) + 30`!',
          ].join('\n'),
  },
];

function scoreTopic(topic: KnowledgeTopic, lowerMsg: string, tokens: string[]): number {
  let score = 0;
  if (topic.phrases) {
    for (const phrase of topic.phrases) {
      if (lowerMsg.includes(phrase)) {
        score += 12 + (topic.priority || 1);
      }
    }
  }
  for (const kw of topic.keywords) {
    if (kw.includes(' ')) {
      if (lowerMsg.includes(kw)) {
        score += 9 + (topic.priority || 1);
      }
    } else if (tokens.includes(kw)) {
      score += 5 + (topic.priority || 1);
    } else if (kw.length >= 4 && lowerMsg.includes(kw)) {
      score += 3;
    }
  }
  return score;
}

export function generateSmartChatbotReply(params: {
  message: string;
  history?: SmartChatHistoryTurn[];
  context?: SmartChatContext;
}): string {
  const rawMessage = (params.message || '').trim();
  const ctx = params.context || {};
  const lang = detectLanguage(rawMessage, params.history);

  if (!rawMessage) {
    return lang === 'hinglish'
      ? 'Kripya apna sawaal likhein, main madad karne ke liye taiyaar hoon!'
      : 'Please enter a question and I will be glad to help!';
  }

  // 1. Check safe arithmetic / percentage calculator first
  const mathAnswer = evaluateSafeArithmetic(rawMessage);
  if (mathAnswer) {
    return lang === 'hinglish'
      ? `Calculation Result:\n- ${mathAnswer}`
      : `Calculation Result:\n- ${mathAnswer}`;
  }

  // 2. Normalize & score against built-in Knowledge Base
  const lower = rawMessage.toLowerCase();
  const tokens = lower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let bestTopic: KnowledgeTopic | null = null;
  let bestScore = 0;

  for (const topic of KNOWLEDGE_BASE) {
    const score = scoreTopic(topic, lower, tokens);
    if (score > bestScore) {
      bestScore = score;
      bestTopic = topic;
    }
  }

  // If user asks a follow-up like "hindi me batao" / "explain more" after previous topic
  if (bestTopic && bestTopic.id === 'language_switch' && params.history && params.history.length > 0) {
    const lastUserTurn = [...params.history]
      .reverse()
      .find((h) => h.role === 'user' && h.text.trim().toLowerCase() !== lower);
    if (lastUserTurn) {
      const prevLower = lastUserTurn.text.toLowerCase();
      const prevTokens = prevLower.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
      let prevBest: KnowledgeTopic | null = null;
      let prevScore = 0;
      for (const topic of KNOWLEDGE_BASE) {
        if (topic.id === 'language_switch' || topic.id === 'greeting') continue;
        const sc = scoreTopic(topic, prevLower, prevTokens);
        if (sc > prevScore) {
          prevScore = sc;
          prevBest = topic;
        }
      }
      if (prevBest && prevScore >= 5) {
        return prevBest.reply(lang, ctx);
      }
    }
  }

  if (bestTopic && bestScore >= 5) {
    return bestTopic.reply(lang, ctx);
  }

  // 3. Helpful fallback menu (never errors, always guides user in Manual Mode)
  const school = ctx.academyName || 'Academiq';
  if (lang === 'hinglish') {
    return [
      `Main **${school} Manual Assistant** hoon (Offline / Unpublished mode)! Open-ended AI sawaal live internet & published server par kaam karte hain, aur abhi main in topics par turant madad kar sakta hoon:`,
      '- **Account & Access:** `Teacher Sign Up`, `Student Login`, `Password Reset`',
      '- **Academic Tools:** `Add Students`, `Attendance`, `Marks`, `Study Notes`, `CBT Tests`, `Assignments`, `Doubt Hub`',
      '- **Smart Modules:** `Study Planner / Pomodoro`, `Class Promotion & Archives`, `Community`, `Gallery`, `Badges`',
      '- **Study & Maths:** `Formulas` ya direct calculation (jaise `25 * 12` ya `18% of 500`)',
      'Kripya inme se kisi topic ke saath apna sawaal poochein!',
    ].join('\n');
  }

  return [
    `I'm running in **${school} Manual Assistant** mode (Offline / Unpublished)! While open-ended questions require the published live server, I can guide you instantly on:`,
    '- **Access & Accounts:** `Teacher Sign Up`, `Student Login`, `Reset Password`',
    '- **Academic Modules:** `Add Students`, `Attendance`, `Marks`, `Study Notes`, `CBT Tests`, `Assignments`, `Doubt Hub`',
    '- **Smart Features:** `Study Planner & Pomodoro`, `Class Promotion & Archives`, `Community`, `Gallery`, `Badges`',
    '- **School & Math Help:** `School Profile & Logo`, `Formulas`, or quick math like `25 * 12` or `18% of 500`',
    'Try asking about any of these topics!',
  ].join('\n');
}
