import Decimal from "decimal.js";
import { z } from "zod";

export const attendanceLabels = {
  unchecked: "ยังไม่เช็ก", present: "มา", late: "สาย", leave: "ลา", absent: "ขาด",
} as const;
export const attendanceStatuses = ["unchecked", "present", "late", "leave", "absent"] as const;
export const workTypes = ["งานในชั้นเรียน", "การบ้าน", "แบบทดสอบ", "สอบ", "อื่น ๆ"] as const;
export const scoreItemType = "คะแนนย่อย";
export const scoreRecordLabel = "รายการคะแนน";

export function scoreCategoryLabel(name: string) {
  switch (name.trim()) {
    case "งานในชั้นเรียน": return "คะแนนในชั้นเรียน";
    case "การบ้าน": return "คะแนนแบบฝึกหัด";
    case "งาน":
    case "งานและการบ้าน": return scoreRecordLabel;
    default: return name;
  }
}
export type AttendanceStatus = keyof typeof attendanceLabels;

export type Classroom = {
  id: string; owner: string; code: string; name: string; room: string; year: number;
  term: number; start: string; end: string; closed: boolean; revision: number; lastMutation: string;
};
export type Student = {
  id: string; classId: string; code: string; number: number; name: string;
  joined: string; left: string;
};
export type Lesson = { id: string; classId: string; date: string; period: number; closed: boolean };
export type Attendance = { lessonId: string; studentId: string; status: AttendanceStatus; note: string };
export type Category = { id: string; classId: string; name: string; weight: number };
export type Assignment = {
  id: string; classId: string; type: (typeof workTypes)[number] | typeof scoreItemType; name: string;
  detail: string; assigned: string; due: string; categoryId: string; maximum: number;
};
export type Work = {
  assignmentId: string; studentId: string; active: boolean; received: string; link: string;
  score: number | null; feedback: string; note: string;
};
export type ScoreEntry = Pick<Work, "assignmentId" | "studentId" | "score">;
export type Rule = { classId: string; label: string; minimum: number };
export type Database = {
  Bonuses: { studentId: string; classId: string; points: number }[];
  Classes: Classroom[]; Enrollments: Student[]; Sessions: Lesson[]; Attendance: Attendance[];
  Categories: Category[]; Assignments: Assignment[]; StudentWork: Work[]; GradeRules: Rule[];
};

export function emptyDatabase(): Database {
  return {
    Classes: [], Enrollments: [], Sessions: [], Attendance: [], Categories: [],
    Assignments: [], StudentWork: [], GradeRules: [], Bonuses: [],
  };
}

export function classroomView(db: Database, room: Classroom) {
  const students = db.Enrollments.filter(row => row.classId === room.id).sort((a, b) => a.number - b.number);
  const lessons = db.Sessions.filter(row => row.classId === room.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.period - a.period);
  const assignments = db.Assignments.filter(row => row.classId === room.id)
    .sort((a, b) => b.due.localeCompare(a.due));
  const lessonIds = new Set(lessons.map(row => row.id));
  const assignmentIds = new Set(assignments.map(row => row.id));
  return {
    room, students, lessons, assignments,
    bonuses: db.Bonuses.filter(row => row.classId === room.id),
    attendance: db.Attendance.filter(row => lessonIds.has(row.lessonId)),
    categories: db.Categories.filter(row => row.classId === room.id),
    work: db.StudentWork.filter(row => assignmentIds.has(row.assignmentId)),
    rules: db.GradeRules.filter(row => row.classId === room.id).sort((a, b) => b.minimum - a.minimum),
  };
}

export type ClassView = ReturnType<typeof classroomView>;
export type DashboardData = { rooms: ClassView[]; now: string; source: string };

export function workspaceDashboard(db: Database, source: string): DashboardData {
  return { source, now: bangkokNow(), rooms: db.Classes.map(room => classroomView(db, room)) };
}

export function bangkokNow() {
  const now = new Date();
  return new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

export function thaiDate(value: string) {
  return new Intl.DateTimeFormat("th-TH", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok",
  }).format(new Date(value.slice(0, 10) + "T00:00:00+07:00"));
}

export function enrolledAt(student: Student, date: string) {
  return student.joined <= date && (!student.left || date < student.left);
}

export function submissionStatus(work: Work, due: string, now: string) {
  if (work.received) return work.received <= due ? "onTime" : "late";
  return now > due ? "overdue" : "pending";
}

export const submissionLabels = {
  onTime: "ส่งตรงเวลา", late: "ส่งล่าช้า", overdue: "ค้างส่ง", pending: "ยังไม่ส่ง",
};

export function attendanceTotals(records: Attendance[]) {
  const counts = { unchecked: 0, present: 0, late: 0, leave: 0, absent: 0 };
  for (const row of records) counts[row.status]++;
  return counts;
}

const percentFormat = new Intl.NumberFormat("th-TH", { style: "percent", maximumFractionDigits: 1 });

export function attendanceRate(totals: ReturnType<typeof attendanceTotals>) {
  const attended = totals.present + totals.late;
  const checked = attended + totals.leave + totals.absent;
  return { attended, checked, absent: totals.absent, leave: totals.leave,
    ratio: checked ? attended / checked : null,
    label: checked ? percentFormat.format(attended / checked) : "ยังไม่มีผลเช็กชื่อ" };
}

export function rosterAttendance(records: Attendance[]) {
  const groups = groupRows(records, row => row.studentId);
  return new Map(Array.from(groups, ([id, rows]) => [id, attendanceRate(attendanceTotals(rows))]));
}

export function calculateGrades(view: ClassView) {
  const bonuses = new Map(view.bonuses.map(row => [row.studentId, row.points]));
  const weight = view.categories.reduce((sum, category) => sum.plus(category.weight), new Decimal(0));
  const settingsIssue = !weight.equals(100) ? "น้ำหนักรวมต้องเท่ากับ 100%" :
    !view.rules.some(rule => rule.minimum === 0) ? "ยังไม่ได้กำหนดช่วงเกรด" : "";
  const workByStudent = groupRows(view.work.filter(row => row.active), row => row.studentId);
  const assignments = new Map(view.assignments.map(row => [row.id, row]));

  const students = view.students.map(student => {
    const assigned = (workByStudent.get(student.id) ?? []).flatMap(work => {
      const assignment = assignments.get(work.assignmentId);
      return assignment ? [{ work, assignment }] : [];
    });
    const byCategory = groupRows(assigned, row => row.assignment.categoryId);
    // Keep the total as an exact fraction of hundredths until the final rounding.
    let totalNumerator = 0n;
    let totalDenominator = 1n;
    const issues: string[] = settingsIssue ? [settingsIssue] : [];
    const categories = view.categories.map(category => {
      const rows = byCategory.get(category.id) ?? [];
      let earned = new Decimal(0);
      let maximum = new Decimal(0);
      let gradedMaximum = new Decimal(0);
      let missing = 0;
      for (const { assignment, work } of rows) {
        maximum = maximum.plus(assignment.maximum);
        if (work.score === null) {
          missing++;
        } else {
          earned = earned.plus(work.score);
          gradedMaximum = gradedMaximum.plus(assignment.maximum);
        }
      }
      const label = scoreCategoryLabel(category.name);
      if (missing) issues.push(label + " รอคะแนน " + missing + " รายการ");
      if (category.weight > 0 && maximum.isZero()) issues.push(label + " ยังไม่มีรายการคะแนนสำหรับนักเรียน");
      if (!maximum.isZero() && category.weight > 0) {
        const denominator = BigInt(maximum.times(100).toFixed(0));
        const numerator = BigInt(earned.times(100).toFixed(0)) *
          BigInt(new Decimal(category.weight).times(100).toFixed(0));
        totalNumerator = totalNumerator * denominator + numerator * totalDenominator;
        totalDenominator *= denominator;
      }
      return {
        id: category.id, name: label, earned: earned.toNumber(), maximum: maximum.toNumber(),
        gradedMaximum: gradedMaximum.toNumber(), missing,
        weighted: missing || maximum.isZero() ? null : earned.div(maximum).times(category.weight).toNumber(),
      };
    });
    const bonus = bonuses.get(student.id) ?? 0;
    const baseCents = Number((2n * totalNumerator + totalDenominator) / (2n * totalDenominator));
    const base = issues.length ? null : baseCents / 100;
    const score = issues.length ? null : (baseCents + bonus * 100) / 100;
    const grade = score === null ? "" :
      [...view.rules].sort((a, b) => b.minimum - a.minimum).find(rule => score >= rule.minimum)?.label ?? "";
    return { student, categories, base, bonus, score, grade, issues };
  });
  return { weight: weight.toNumber(), settingsIssue, students };
}

function groupRows<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

export function scoreKey(studentId: string, assignmentId: string) {
  return studentId + ":" + assignmentId;
}

const id = z.uuid();
const bonusEntry = z.object({ studentId: id, points: z.number().min(0).max(5).multipleOf(0.5) });
const required = z.string().trim().min(1).max(160);
const note = z.string().trim().max(1000);
const date = z.iso.date();
const time = z.string().regex(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/)
  .refine(value => date.safeParse(value.slice(0, 10)).success);
const score = z.number().min(0).max(100000).multipleOf(0.01);
export const studentInput = z.object({
  code: required, number: z.number().int().min(1).max(9999), name: required,
  joined: date, left: z.union([z.literal(""), date]),
});
export type StudentInput = z.infer<typeof studentInput>;
const settingFields = {
  categories: z.array(z.object({ id, name: required, weight: score.max(100) })).min(1).max(30),
  rules: z.array(z.object({ label: required, minimum: score.max(100) })).min(1).max(30),
};
const classFields = { classId: id, revision: z.number().int().nonnegative() };
export const mutationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("createClass"), code: required, name: required, room: required,
    year: z.number().int().min(2400).max(2800), term: z.number().int().min(1).max(3), start: date, end: date,
  }),
  z.object({ type: z.literal("addStudents"), ...classFields, students: z.array(studentInput).min(1).max(150) }),
  z.object({ type: z.literal("importStudents"), ...classFields, students: z.array(studentInput).min(1).max(500) }),
  z.object({ type: z.literal("editStudent"), ...classFields, studentId: id, student: studentInput }),
  z.object({ type: z.literal("deleteStudent"), ...classFields, studentId: id }),
  z.object({ type: z.literal("setBonus"), ...classFields, ...bonusEntry.shape }),
  z.object({ type: z.literal("openLesson"), ...classFields, date, period: z.number().int().min(1).max(30) }),
  z.object({ type: z.literal("editLesson"), ...classFields, lessonId: id, date, period: z.number().int().min(1).max(30) }),
  z.object({ type: z.literal("deleteLesson"), ...classFields, lessonId: id }),
  z.object({
    type: z.literal("saveAttendance"), ...classFields, lessonId: id, close: z.boolean(),
    rows: z.array(z.object({ studentId: id, status: z.enum(attendanceStatuses), note })),
  }),
  z.object({
    type: z.literal("addAssignment"), ...classFields, name: required, typeName: z.enum(workTypes),
    detail: note, assigned: date, due: time, categoryId: id, maximum: score.positive(),
  }),
  z.object({
    type: z.literal("addScoreItem"), ...classFields, name: required,
    assigned: date, categoryId: id, maximum: score.positive(),
  }),
  z.object({
    type: z.literal("editScoreItem"), ...classFields, assignmentId: id, name: required, maximum: score.positive(),
  }),
  z.object({ type: z.literal("deleteScoreItem"), ...classFields, assignmentId: id }),
  z.object({
    type: z.literal("saveScores"), ...classFields,
    rows: z.array(z.object({ studentId: id, assignmentId: id, score: score.nullable() })).max(6000),
    bonuses: z.array(bonusEntry).max(6000).optional(),
  }).refine(data => data.rows.length > 0 || Boolean(data.bonuses?.length)),
  z.object({
    type: z.literal("saveWork"), ...classFields, assignmentId: id,
    rows: z.array(z.object({
      studentId: id, active: z.boolean(), received: z.union([z.literal(""), time]), score: score.nullable(),
      link: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(1000)]), feedback: note, note,
    })),
  }),
  z.object({ type: z.literal("saveSettings"), ...classFields, ...settingFields, confirmed: z.boolean() }),
  z.object({ type: z.literal("setClassClosed"), ...classFields, closed: z.boolean() }),
]);
export type Mutation = z.infer<typeof mutationSchema>;
