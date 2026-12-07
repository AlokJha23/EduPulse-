export interface GeneratedQuestionItem {
  section: string;
  question_type: 'mcq';
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
  marks: number;
  positive_marks: number;
  negative_marks: number;
  explanation: string;
}

interface QuestionTemplate {
  subjects: string[];
  topics: string[];
  difficulty: 'easy' | 'medium' | 'hard';
  build: (idx: number) => Omit<GeneratedQuestionItem, 'section' | 'question_type' | 'marks' | 'positive_marks' | 'negative_marks'>;
}

function seededOffset(seed: number, salt: number, mod: number): number {
  const x = Math.abs(Math.sin(seed * 9301 + salt * 49297) * 233280);
  return Math.floor(x) % mod;
}

function shuffleOptionsWithAnswer(
  correctText: string,
  distractors: string[],
  seed: number
): {
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: 'A' | 'B' | 'C' | 'D';
} {
  const uniqueDistractors = Array.from(new Set(distractors.filter((d) => d !== correctText)));
  while (uniqueDistractors.length < 3) {
    uniqueDistractors.push(`None of the above (${uniqueDistractors.length + 1})`);
  }
  const pool = [correctText, uniqueDistractors[0], uniqueDistractors[1], uniqueDistractors[2]];
  const letters: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
  const rotate = seed % 4;
  const arranged = pool.map((_, i) => pool[(i + rotate) % 4]);
  const correctIdx = arranged.indexOf(correctText);
  return {
    option_a: arranged[0],
    option_b: arranged[1],
    option_c: arranged[2],
    option_d: arranged[3],
    correct_option: letters[correctIdx >= 0 ? correctIdx : 0],
  };
}

const QUESTION_TEMPLATES: QuestionTemplate[] = [
  // MATHEMATICS — Dynamic Parametric Generators
  {
    subjects: ['math', 'mathematics', 'maths', 'quant', 'aptitude'],
    topics: ['percentage', 'profit', 'loss', 'discount', 'arithmetic'],
    difficulty: 'easy',
    build: (seed) => {
      const pct = [10, 15, 20, 25, 30, 40][seed % 6];
      const base = (2 + (seed % 9)) * 100;
      const ans = (pct / 100) * base;
      const opts = shuffleOptionsWithAnswer(
        String(ans),
        [String(ans + 20), String(Math.max(5, ans - 15)), String(ans * 2)],
        seed
      );
      return {
        question_text: `What is ${pct}% of ${base}?`,
        ...opts,
        explanation: `${pct}% of ${base} = (${pct} / 100) × ${base} = ${ans}.`,
      };
    },
  },
  {
    subjects: ['math', 'mathematics', 'maths'],
    topics: ['algebra', 'linear', 'equation', 'polynomial'],
    difficulty: 'medium',
    build: (seed) => {
      const a = 2 + (seed % 6);
      const x = 3 + ((seed + 2) % 8);
      const b = 4 + (seed % 7);
      const c = a * x + b;
      const opts = shuffleOptionsWithAnswer(
        `x = ${x}`,
        [`x = ${x + 1}`, `x = ${Math.max(1, x - 2)}`, `x = ${x + 3}`],
        seed + 1
      );
      return {
        question_text: `Solve for x in the linear equation: ${a}x + ${b} = ${c}`,
        ...opts,
        explanation: `Subtract ${b} from both sides: ${a}x = ${c - b}. Divide by ${a}: x = ${x}.`,
      };
    },
  },
  {
    subjects: ['math', 'mathematics', 'maths'],
    topics: ['quadratic', 'algebra', 'roots', 'polynomial'],
    difficulty: 'hard',
    build: (seed) => {
      const r1 = 2 + (seed % 5);
      const r2 = r1 + 2;
      const sum = r1 + r2;
      const prod = r1 * r2;
      const opts = shuffleOptionsWithAnswer(
        `${r1} and ${r2}`,
        [`${r1 + 1} and ${r2 + 1}`, `${r1 - 1} and ${r2}`, `${sum} and ${prod}`],
        seed + 2
      );
      return {
        question_text: `Find the roots of the quadratic equation: x² - ${sum}x + ${prod} = 0`,
        ...opts,
        explanation: `Factorizing x² - ${sum}x + ${prod} = (x - ${r1})(x - ${r2}) = 0 gives roots x = ${r1} and x = ${r2}.`,
      };
    },
  },
  {
    subjects: ['math', 'mathematics', 'maths'],
    topics: ['geometry', 'triangle', 'pythagoras', 'circle', 'mensuration', 'area'],
    difficulty: 'medium',
    build: (seed) => {
      const triples = [
        [3, 4, 5],
        [5, 12, 13],
        [6, 8, 10],
        [8, 15, 17],
        [9, 12, 15],
      ];
      const [a, b, c] = triples[seed % triples.length];
      const opts = shuffleOptionsWithAnswer(
        `${c} cm`,
        [`${c + 2} cm`, `${a + b} cm`, `${Math.max(2, c - 3)} cm`],
        seed
      );
      return {
        question_text: `In a right-angled triangle with legs ${a} cm and ${b} cm, what is the length of the hypotenuse?`,
        ...opts,
        explanation: `By Pythagoras Theorem, hypotenuse = √(${a}² + ${b}²) = √(${a * a + b * b}) = ${c} cm.`,
      };
    },
  },
  {
    subjects: ['math', 'mathematics', 'maths'],
    topics: ['circle', 'area', 'perimeter', 'mensuration', 'geometry'],
    difficulty: 'easy',
    build: (seed) => {
      const r = [7, 14, 21, 3.5][seed % 4];
      const area = Math.round((22 / 7) * r * r);
      const opts = shuffleOptionsWithAnswer(
        `${area} cm²`,
        [`${Math.round(2 * (22 / 7) * r)} cm²`, `${area + 22} cm²`, `${Math.max(10, area - 44)} cm²`],
        seed + 3
      );
      return {
        question_text: `Calculate the area of a circle of radius ${r} cm (take π = 22/7).`,
        ...opts,
        explanation: `Area of circle = πr² = (22/7) × ${r} × ${r} = ${area} cm².`,
      };
    },
  },
  {
    subjects: ['math', 'mathematics', 'maths'],
    topics: ['trigonometry', 'sin', 'cos', 'tan', 'angle'],
    difficulty: 'medium',
    build: (seed) => {
      const items = [
        { q: 'What is the value of sin(30°) + cos(60°)?', a: '1', d: ['0', '√3/2', '1/2'], e: 'sin(30°) = 1/2 and cos(60°) = 1/2, so 1/2 + 1/2 = 1.' },
        { q: 'What is the value of tan(45°)?', a: '1', d: ['0', '√3', '1/√3'], e: 'Since sin(45°) = cos(45°), tan(45°) = 1.' },
        { q: 'For any angle θ, sin²θ + cos²θ equals:', a: '1', d: ['0', '2', 'tan²θ'], e: 'By the fundamental Pythagorean identity, sin²θ + cos²θ = 1.' },
      ];
      const pick = items[seed % items.length];
      return {
        question_text: pick.q,
        ...shuffleOptionsWithAnswer(pick.a, pick.d, seed),
        explanation: pick.e,
      };
    },
  },
  {
    subjects: ['math', 'mathematics', 'maths'],
    topics: ['ratio', 'speed', 'time', 'distance', 'average'],
    difficulty: 'medium',
    build: (seed) => {
      const speed = [40, 50, 60, 75, 80][seed % 5];
      const hours = 2 + (seed % 4);
      const dist = speed * hours;
      return {
        question_text: `A train travels at a uniform speed of ${speed} km/h. How much distance will it cover in ${hours} hours?`,
        ...shuffleOptionsWithAnswer(
          `${dist} km`,
          [`${dist + speed} km`, `${Math.max(10, dist - 30)} km`, `${Math.round(dist / 2)} km`],
          seed
        ),
        explanation: `Distance = Speed × Time = ${speed} km/h × ${hours} h = ${dist} km.`,
      };
    },
  },

  // SCIENCE / PHYSICS / CHEMISTRY / BIOLOGY
  {
    subjects: ['science', 'physics'],
    topics: ['motion', 'force', 'newton', 'laws', 'gravitation', 'mechanics'],
    difficulty: 'easy',
    build: (seed) => {
      const m = 2 + (seed % 7);
      const a = 3 + ((seed + 1) % 6);
      const f = m * a;
      return {
        question_text: `If an object of mass ${m} kg accelerates at ${a} m/s², what net force acts on it?`,
        ...shuffleOptionsWithAnswer(`${f} N`, [`${m + a} N`, `${f + 4} N`, `${Math.max(1, f - 3)} N`], seed),
        explanation: `According to Newton's Second Law, F = m × a = ${m} × ${a} = ${f} N.`,
      };
    },
  },
  {
    subjects: ['science', 'physics'],
    topics: ['electricity', 'ohm', 'current', 'voltage', 'circuit', 'light', 'optics'],
    difficulty: 'medium',
    build: (seed) => {
      const r = [2, 4, 5, 10][seed % 4];
      const i = 2 + (seed % 5);
      const v = i * r;
      return {
        question_text: `Using Ohm’s Law, what voltage is required to drive a current of ${i} A through a ${r} Ω resistor?`,
        ...shuffleOptionsWithAnswer(`${v} V`, [`${i + r} V`, `${v * 2} V`, `${Math.max(1, v - 2)} V`], seed + 1),
        explanation: `Ohm's Law states V = I × R = ${i} A × ${r} Ω = ${v} V.`,
      };
    },
  },
  {
    subjects: ['science', 'physics'],
    topics: ['si unit', 'units', 'energy', 'power', 'work', 'light'],
    difficulty: 'easy',
    build: (seed) => {
      const items = [
        { q: 'What is the SI unit of electrical resistance?', a: 'Ohm (Ω)', d: ['Volt (V)', 'Ampere (A)', 'Watt (W)'], e: 'Electrical resistance is measured in Ohms (Ω).' },
        { q: 'What is the SI unit of Work and Energy?', a: 'Joule (J)', d: ['Newton (N)', 'Pascal (Pa)', 'Hertz (Hz)'], e: 'Both work and energy have the SI unit Joule (J).' },
        { q: 'The speed of light in vacuum is approximately:', a: '3 × 10⁸ m/s', d: ['3 × 10⁶ m/s', '3 × 10⁵ m/s', '1.5 × 10⁸ m/s'], e: 'Light travels in vacuum at ~2.998 × 10⁸ m/s (3 × 10⁸ m/s).' },
      ];
      const pick = items[seed % items.length];
      return {
        question_text: pick.q,
        ...shuffleOptionsWithAnswer(pick.a, pick.d, seed),
        explanation: pick.e,
      };
    },
  },
  {
    subjects: ['science', 'chemistry'],
    topics: ['acid', 'base', 'ph', 'periodic', 'atom', 'molecule', 'reaction', 'chemical'],
    difficulty: 'easy',
    build: (seed) => {
      const items = [
        { q: 'What is the pH value of a neutral aqueous solution at 25°C?', a: '7', d: ['0', '14', '5'], e: 'On the 0–14 pH scale, 7 represents neutral (pure water).' },
        { q: 'Which gas is released when an acid reacts with a reactive metal like Zinc?', a: 'Hydrogen (H₂)', d: ['Oxygen (O₂)', 'Nitrogen (N₂)', 'Carbon dioxide (CO₂)'], e: 'Zn + 2HCl → ZnCl₂ + H₂↑ (Hydrogen gas).' },
        { q: 'What is the chemical formula of Calcium Carbonate (limestone)?', a: 'CaCO₃', d: ['CaO', 'Ca(OH)₂', 'CaCl₂'], e: 'Calcium Carbonate consists of Ca²⁺ and CO₃²⁻ ions, forming CaCO₃.' },
        { q: 'Which subatomic particle carries a negative electrical charge?', a: 'Electron', d: ['Proton', 'Neutron', 'Positron'], e: 'Electrons carry a -1 elementary charge, protons +1, and neutrons 0.' },
      ];
      const pick = items[seed % items.length];
      return {
        question_text: pick.q,
        ...shuffleOptionsWithAnswer(pick.a, pick.d, seed),
        explanation: pick.e,
      };
    },
  },
  {
    subjects: ['science', 'biology'],
    topics: ['cell', 'photosynthesis', 'respiration', 'plant', 'human', 'nutrition', 'organ'],
    difficulty: 'easy',
    build: (seed) => {
      const items = [
        { q: 'Which cell organelle is known as the "powerhouse of the cell"?', a: 'Mitochondria', d: ['Ribosome', 'Golgi apparatus', 'Lysosome'], e: 'Mitochondria generate ATP via cellular respiration.' },
        { q: 'During photosynthesis, plants convert light energy into chemical energy using which green pigment?', a: 'Chlorophyll', d: ['Hemoglobin', 'Carotene', 'Melanin'], e: 'Chlorophyll inside chloroplasts absorbs sunlight for photosynthesis.' },
        { q: 'Which component of blood is responsible for transporting oxygen from the lungs to tissues?', a: 'Red Blood Cells (RBCs)', d: ['White Blood Cells', 'Platelets', 'Plasma enzymes'], e: 'Hemoglobin inside Red Blood Cells binds and carries oxygen.' },
        { q: 'Which chamber of the human heart pumps oxygenated blood to the entire body via the aorta?', a: 'Left Ventricle', d: ['Right Atrium', 'Right Ventricle', 'Left Atrium'], e: 'The Left Ventricle has thick muscular walls to pump oxygenated blood systemically.' },
      ];
      const pick = items[seed % items.length];
      return {
        question_text: pick.q,
        ...shuffleOptionsWithAnswer(pick.a, pick.d, seed),
        explanation: pick.e,
      };
    },
  },

  // ENGLISH GRAMMAR
  {
    subjects: ['english', 'grammar', 'literature'],
    topics: ['tense', 'grammar', 'noun', 'verb', 'preposition', 'voice', 'vocabulary'],
    difficulty: 'easy',
    build: (seed) => {
      const items = [
        { q: 'Choose the grammatically correct sentence in Present Perfect tense:', a: 'She has completed her assignment.', d: ['She have completed her assignment.', 'She is complete her assignment.', 'She had completing her assignment.'], e: 'Singular subject "She" takes "has" + past participle ("completed").' },
        { q: 'Identify the correct passive voice of: "The teacher praised the student."', a: 'The student was praised by the teacher.', d: ['The student is praised by the teacher.', 'The student had praising by the teacher.', 'The teacher was praised by the student.'], e: 'Simple past active ("praised") becomes "was/were + past participle" in passive voice.' },
        { q: 'Fill in the blank with the right preposition: "He is proficient ___ mathematics."', a: 'in', d: ['on', 'at', 'over'], e: 'The standard idiomatic preposition with "proficient" is "in".' },
        { q: 'Which word is a synonym for "Diligent"?', a: 'Hardworking', d: ['Careless', 'Idle', 'Reluctant'], e: '"Diligent" means showing steady, earnest, hardworking effort.' },
      ];
      const pick = items[seed % items.length];
      return {
        question_text: pick.q,
        ...shuffleOptionsWithAnswer(pick.a, pick.d, seed),
        explanation: pick.e,
      };
    },
  },

  // COMPUTER SCIENCE / IT
  {
    subjects: ['computer', 'cs', 'it', 'coding', 'programming', 'informatics'],
    topics: ['binary', 'network', 'cpu', 'database', 'sql', 'python', 'html', 'os'],
    difficulty: 'medium',
    build: (seed) => {
      const dec = 10 + (seed % 15);
      const bin = dec.toString(2);
      return {
        question_text: `What is the binary representation of the decimal number ${dec}?`,
        ...shuffleOptionsWithAnswer(
          bin,
          [(dec + 1).toString(2), (dec - 1).toString(2), (dec + 3).toString(2)],
          seed
        ),
        explanation: `Dividing ${dec} repeatedly by 2 gives remainders forming binary ${bin}.`,
      };
    },
  },
  {
    subjects: ['computer', 'cs', 'it', 'coding', 'programming'],
    topics: ['memory', 'ram', 'rom', 'http', 'sql', 'python', 'algorithm'],
    difficulty: 'easy',
    build: (seed) => {
      const items = [
        { q: 'Which type of computer memory is volatile and loses its data when power is turned off?', a: 'RAM', d: ['ROM', 'SSD', 'Hard Disk'], e: 'RAM (Random Access Memory) is volatile temporary memory.' },
        { q: 'What does HTTP stand for on the World Wide Web?', a: 'HyperText Transfer Protocol', d: ['High Transmission Text Process', 'Hyperlink Terminal Transport Protocol', 'Host Transfer Text Program'], e: 'HTTP stands for HyperText Transfer Protocol.' },
        { q: 'Which SQL command is used to retrieve records from a database table?', a: 'SELECT', d: ['INSERT', 'UPDATE', 'DELETE'], e: 'SELECT queries and returns rows from one or more tables.' },
      ];
      const pick = items[seed % items.length];
      return {
        question_text: pick.q,
        ...shuffleOptionsWithAnswer(pick.a, pick.d, seed),
        explanation: pick.e,
      };
    },
  },

  // SOCIAL SCIENCE / HISTORY / GEOGRAPHY / CIVICS
  {
    subjects: ['social', 'history', 'geography', 'civics', 'gk', 'general'],
    topics: ['constitution', 'india', 'revolution', 'river', 'climate', 'democracy', 'solar'],
    difficulty: 'easy',
    build: (seed) => {
      const items = [
        { q: 'On which date did the Constitution of India come into effect?', a: '26 January 1950', d: ['15 August 1947', '26 November 1949', '2 October 1950'], e: 'India became a sovereign democratic republic on 26 January 1950.' },
        { q: 'Which atmospheric layer contains the ozone shield that absorbs harmful ultraviolet radiation?', a: 'Stratosphere', d: ['Troposphere', 'Mesosphere', 'Exosphere'], e: 'The ozone layer lies predominantly in the lower Stratosphere.' },
        { q: 'Which planet in our solar system is known for having the most prominent ring system?', a: 'Saturn', d: ['Mars', 'Venus', 'Mercury'], e: 'Saturn’s wide rings of ice and rock are the most prominent in the solar system.' },
      ];
      const pick = items[seed % items.length];
      return {
        question_text: pick.q,
        ...shuffleOptionsWithAnswer(pick.a, pick.d, seed),
        explanation: pick.e,
      };
    },
  },
];

function buildStructuredTopicFallback(
  subject: string,
  topic: string,
  className: string,
  difficulty: 'easy' | 'medium' | 'hard',
  idx: number
): Omit<GeneratedQuestionItem, 'section' | 'question_type' | 'marks' | 'positive_marks' | 'negative_marks'> {
  const cleanTopic = topic.trim();
  const cleanSubject = subject.trim();
  const patterns = [
    {
      q: `(${className}) Which statement best describes a foundational principle of "${cleanTopic}" in ${cleanSubject}?`,
      a: `It connects core definitions in ${cleanTopic} with step-by-step problem solving.`,
      d: [
        `It applies only outside ${cleanSubject} without measurable principles.`,
        `It ignores experimental or logical verification.`,
        `It is unrelated to ${className} curriculum concepts.`,
      ],
      e: `Reviewing core definitions and worked examples in ${cleanTopic} (${difficulty} level) builds conceptual mastery.`,
    },
    {
      q: `(${className}) When solving ${difficulty}-level problems on "${cleanTopic}" (${cleanSubject}), what is the recommended first step?`,
      a: `Identify the given quantities/conditions and relate them to the standard ${cleanTopic} principle.`,
      d: [
        `Skip verifying units or assumptions and guess the final value.`,
        `Change the problem conditions arbitrarily before starting.`,
        `Avoid checking whether the solution satisfies the original condition.`,
      ],
      e: `Listing given values and selecting the right rule in ${cleanTopic} prevents common exam errors.`,
    },
    {
      q: `(${className}) Which practice most effectively improves accuracy on "${cleanTopic}" in ${cleanSubject} CBT assessments?`,
      a: `Practicing varied conceptual and application questions with error analysis.`,
      d: [
        `Memorizing a single answer without understanding the underlying reason.`,
        `Skipping revision of weak sub-topics after mock tests.`,
        `Attempting questions without reading all four options carefully.`,
      ],
      e: `Active recall and reviewing explanations in ${cleanTopic} steadily boosts test accuracy.`,
    },
    {
      q: `(${className}) What is the primary purpose of verifying results after applying a ${cleanTopic} method?`,
      a: `To confirm dimensional/logical consistency and rule out calculation mistakes.`,
      d: [
        `To remove key intermediate steps from the answer.`,
        `To ignore boundary cases and exceptions.`,
        `To ensure the answer cannot be checked by others.`,
      ],
      e: `Cross-checking boundary conditions ensures reliable answers in ${cleanSubject}.`,
    },
  ];

  const pick = patterns[idx % patterns.length];
  return {
    question_text: pick.q,
    ...shuffleOptionsWithAnswer(pick.a, pick.d, idx + seededOffset(idx + 1, 7, 4)),
    explanation: pick.e,
  };
}

export function generateSmartQuestionsOffline(params: {
  topic: string;
  subject: string;
  class_name?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  count?: number;
  positive_marks?: number;
  negative_marks?: number;
}): GeneratedQuestionItem[] {
  const subject = String(params.subject || 'General').trim();
  const topic = String(params.topic || 'Core Concepts').trim();
  const className = String(params.class_name || 'Class 10').trim();
  const difficulty: 'easy' | 'medium' | 'hard' =
    params.difficulty === 'easy' || params.difficulty === 'hard' ? params.difficulty : 'medium';
  const count = Math.min(Math.max(Number(params.count) || 5, 1), 15);
  const posMarks = Number(params.positive_marks) || 4;
  const negMarks = params.negative_marks !== undefined ? Number(params.negative_marks) : 1;

  const lowerSub = subject.toLowerCase();
  const lowerTopic = topic.toLowerCase();

  // Score templates by subject + topic + difficulty relevance
  const scored = QUESTION_TEMPLATES.map((tpl) => {
    let score = 0;
    if (tpl.subjects.some((s) => lowerSub.includes(s) || s.includes(lowerSub))) {
      score += 10;
    }
    if (tpl.topics.some((t) => lowerTopic.includes(t) || t.includes(lowerTopic))) {
      score += 12;
    }
    if (tpl.difficulty === difficulty) {
      score += 3;
    }
    return { tpl, score };
  })
    .filter((item) => item.score >= 10)
    .sort((a, b) => b.score - a.score);

  const results: GeneratedQuestionItem[] = [];
  const usedTexts = new Set<string>();
  const baseSeed = Date.now() % 10000;

  for (let i = 0; i < count; i++) {
    let generated: Omit<
      GeneratedQuestionItem,
      'section' | 'question_type' | 'marks' | 'positive_marks' | 'negative_marks'
    > | null = null;

    if (scored.length > 0) {
      for (let attempt = 0; attempt < scored.length * 2; attempt++) {
        const candidate = scored[(i + attempt) % scored.length].tpl.build(baseSeed + i * 3 + attempt);
        if (!usedTexts.has(candidate.question_text)) {
          generated = candidate;
          break;
        }
      }
    }

    if (!generated) {
      generated = buildStructuredTopicFallback(subject, topic, className, difficulty, i);
    }

    usedTexts.add(generated.question_text);
    results.push({
      section: subject,
      question_type: 'mcq',
      ...generated,
      marks: posMarks,
      positive_marks: posMarks,
      negative_marks: negMarks,
    });
  }

  return results;
}
