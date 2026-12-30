import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import {
  bangkokNow, calculateGrades, classroomView, enrolledAt, scoreItemType, scoreKey,
  type Database, type Mutation, type Student, type Work,
} from "./classroom";

export class InputError extends Error {}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new InputError(message);
}

export const defaultCategories = [
  { name: "งานในชั้นเรียน", weight: 30 },
  { name: "การบ้าน", weight: 20 },
  { name: "สอบ", weight: 50 },
];
export const defaultRules = [
  { label: "4", minimum: 80 }, { label: "3.5", minimum: 75 },
  { label: "3", minimum: 70 }, { label: "2.5", minimum: 65 },
  { label: "2", minimum: 60 }, { label: "1.5", minimum: 55 },
  { label: "1", minimum: 50 }, { label: "0", minimum: 0 },
];

export function applyMutation(db: Database, mutation: Mutation, requestId: string) {
  if (mutation.type === "createClass") {
    if (db.Classes.some(room => room.id === requestId)) return;
    const { code, name, room, year, term, start, end } = mutation;
    check(start <= end, "วันสิ้นสุดต้องตรงกับหรืออยู่หลังวันเริ่มเทอม");
    check(!db.Classes.some(row => row.code === code &&
      row.room === room && row.year === year && row.term === term), "มีวิชา ห้อง และภาคเรียนนี้แล้ว");
    db.Classes.push({ id: requestId, owner: "local", code, name, room, year, term, start, end,
      closed: false, revision: 0, lastMutation: requestId });
    db.Categories.push(...defaultCategories.map(row => ({ ...row, id: randomUUID(), classId: requestId })));
    db.GradeRules.push(...defaultRules.map(row => ({ ...row, classId: requestId })));
    return;
  }

  const room = db.Classes.find(row => row.id === mutation.classId);
  check(room, "ไม่พบชั้นเรียนในชีตที่ใช้งาน");
  if (room.lastMutation === requestId) return;
  check(room.revision === mutation.revision, "ข้อมูลถูกแก้จากอีกหน้าต่าง กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก");
  check(!room.closed || mutation.type === "setClassClosed", "ชั้นเรียนปิดแล้ว กรุณาเปิดชั้นเรียนก่อนแก้ไข");
  const view = classroomView(db, room);
  const withinTerm = (date: string) => date >= room.start && date <= room.end;

  switch (mutation.type) {
    case "importStudents":
    case "addStudents":
    case "editStudent": {
      const editing = mutation.type === "editStudent";
      const importing = mutation.type === "importStudents";
      const current = editing ? view.students.find(row => row.id === mutation.studentId) : undefined;
      check(!editing || current, "ไม่พบนักเรียนในชั้นเรียนนี้");
      const existing = new Map(view.students.map(row => [row.code, row]));
      const codes = new Set(importing ? [] : view.students.filter(row => row.id !== current?.id).map(row => row.code));
      const rows = editing ? [mutation.student] : mutation.students;
      for (const [index, row] of rows.entries()) {
        check(!codes.has(row.code), "แถว " + (index + 1) + " มีรหัสนักเรียนซ้ำ " + row.code);
        check(withinTerm(row.joined), "แถว " + (index + 1) + " มีวันเข้าเรียนนอกภาคเรียน");
        check(!row.left || row.left > row.joined, "วันที่ย้ายออกต้องอยู่หลังวันเข้าเรียน");
        codes.add(row.code);
        const match = importing ? existing.get(row.code) : current;
        if (match) {
          Object.assign(match, row);
        } else {
          const student = { ...row, id: randomUUID(), classId: room.id };
          db.Enrollments.push(student);
          for (const item of view.assignments) {
            if (item.type === scoreItemType && enrolledAt(student, item.assigned)) db.StudentWork.push(newWork(item.id, student));
          }
        }
      }
      break;
    }
    case "editLesson": {
      const lesson = view.lessons.find(row => row.id === mutation.lessonId);
      check(lesson, "ไม่พบคาบเรียนนี้");
      check(withinTerm(mutation.date), "วันที่เช็กชื่อต้องอยู่ในภาคเรียน");
      check(!view.lessons.some(row => row.id !== lesson.id && row.date === mutation.date && row.period === mutation.period),
        "มีคาบเรียนในวันและลำดับคาบนี้แล้ว");
      lesson.date = mutation.date;
      lesson.period = mutation.period;
      break;
    }
    case "deleteLesson": {
      const { lessonId } = mutation;
      check(view.lessons.some(row => row.id === lessonId), "ไม่พบคาบเรียนในชั้นเรียนนี้");
      db.Sessions = db.Sessions.filter(row => row.id !== lessonId);
      db.Attendance = db.Attendance.filter(row => row.lessonId !== lessonId);
      break;
    }
    case "openLesson": {
      check(withinTerm(mutation.date), "วันที่เช็กชื่อต้องอยู่ในภาคเรียน");
      if (view.lessons.some(row => row.date === mutation.date && row.period === mutation.period)) return;
      const students = view.students.filter(row => enrolledAt(row, mutation.date));
      check(students.length > 0, "ยังไม่มีนักเรียนที่ลงทะเบียนในวันที่เลือก");
      const lessonId = randomUUID();
      db.Sessions.push({ id: lessonId, classId: room.id, date: mutation.date, period: mutation.period, closed: false });
      db.Attendance.push(...students.map(row => ({ lessonId, studentId: row.id, status: "unchecked" as const, note: "" })));
      break;
    }
    case "deleteStudent": {
      const { studentId } = mutation;
      check(view.students.some(row => row.id === studentId), "ไม่พบนักเรียนในชั้นเรียนนี้");
      db.Enrollments = db.Enrollments.filter(row => row.id !== studentId);
      db.Bonuses = db.Bonuses.filter(row => row.studentId !== studentId);
      db.Attendance = db.Attendance.filter(row => row.studentId !== studentId);
      db.StudentWork = db.StudentWork.filter(row => row.studentId !== studentId);
      break;
    }
    case "saveAttendance": {
      const lesson = view.lessons.find(row => row.id === mutation.lessonId);
      check(lesson, "ไม่พบคาบเรียนนี้");
      const records = view.attendance.filter(row => row.lessonId === lesson.id);
      const input = new Map(mutation.rows.map(row => [row.studentId, row]));
      check(input.size === mutation.rows.length && records.length === input.size &&
        records.every(row => input.has(row.studentId)), "รายชื่อนักเรียนในคาบไม่ตรงกับข้อมูลล่าสุด");
      check(!mutation.close || mutation.rows.every(row => row.status !== "unchecked"), "กรุณาเช็กชื่อให้ครบก่อนปิดคาบ");
      for (const record of records) Object.assign(record, input.get(record.studentId));
      lesson.closed = mutation.close;
      break;
    }
    case "addAssignment":
    case "addScoreItem": {
      const isAssignment = mutation.type === "addAssignment";
      check(withinTerm(mutation.assigned), "วันที่ของรายการต้องอยู่ในภาคเรียน");
      check(!isAssignment || mutation.due.slice(0, 10) >= mutation.assigned, "กำหนดส่งต้องไม่อยู่ก่อนวันที่สั่ง");
      check(view.categories.some(row => row.id === mutation.categoryId), "ไม่พบหมวดคะแนน");
      const { name, assigned, categoryId, maximum } = mutation;
      const students = view.students.filter(row => enrolledAt(row, assigned));
      check(isAssignment || students.length > 0, "ยังไม่มีนักเรียนที่ลงทะเบียนในวันที่ของรายการ");
      const assignmentId = randomUUID();
      db.Assignments.push({ id: assignmentId, classId: room.id, name, assigned, categoryId, maximum,
        type: isAssignment ? mutation.typeName : scoreItemType, detail: isAssignment ? mutation.detail : "",
        due: isAssignment ? mutation.due : "" });
      db.StudentWork.push(...students.map(row => newWork(assignmentId, row)));
      break;
    }
    case "setBonus":
    case "saveScores": {
      const items = new Map(view.assignments.map(row => [row.id, row]));
      const students = new Map(view.students.map(row => [row.id, row]));
      const records = new Map(view.work.filter(row => row.active).map(row => [scoreKey(row.studentId, row.assignmentId), row]));
      const seen = new Set<string>();
      const scoreRows = mutation.type === "saveScores" ? mutation.rows : [];
      const bonusRows = mutation.type === "setBonus" ? [mutation] : mutation.bonuses ?? [];
      const bonusIds = new Set(bonusRows.map(row => row.studentId));
      check(bonusIds.size === bonusRows.length, "พบคะแนนช่วยซ้ำสำหรับนักเรียนคนเดียวกัน");
      for (const studentId of bonusIds) check(students.has(studentId), "ไม่พบนักเรียนในชั้นเรียนนี้");
      const updates = scoreRows.map(row => {
        const key = scoreKey(row.studentId, row.assignmentId);
        const item = items.get(row.assignmentId);
        const student = students.get(row.studentId);
        const record = records.get(key);
        check(!seen.has(key), "ไฟล์มีคู่รหัสนักเรียนและรายการคะแนนซ้ำ");
        check(item && student && record, "ไม่พบรายการคะแนนของนักเรียนในห้องนี้");
        check(row.score === null || row.score <= item.maximum, student.name + " · " + item.name + " มีคะแนนเกินคะแนนเต็ม");
        seen.add(key);
        return { record, score: row.score };
      });
      for (const update of updates) update.record.score = update.score;
      if (bonusRows.length) {
        db.Bonuses = db.Bonuses.filter(row => !bonusIds.has(row.studentId));
        for (const { studentId, points } of bonusRows) {
          if (points) db.Bonuses.push({ studentId, classId: room.id, points });
        }
      }
      break;
    }
    case "editScoreItem":
    case "deleteScoreItem": {
      const item = view.assignments.find(row => row.id === mutation.assignmentId && row.type === scoreItemType);
      check(item, "ไม่พบรายการคะแนนย่อยในชั้นเรียนนี้");
      if (mutation.type === "deleteScoreItem") {
        db.Assignments = db.Assignments.filter(row => row.id !== item.id);
        db.StudentWork = db.StudentWork.filter(row => row.assignmentId !== item.id);
      } else {
        const highest = view.work.reduce((max, row) =>
          row.assignmentId === item.id ? Math.max(max, row.score ?? 0) : max, 0);
        check(mutation.maximum >= highest, "คะแนนเต็มต้องไม่ต่ำกว่าคะแนนสูงสุดที่บันทึกไว้ (" + highest + ")");
        item.name = mutation.name;
        item.maximum = mutation.maximum;
      }
      break;
    }
    case "saveWork": {
      const assignment = view.assignments.find(row => row.id === mutation.assignmentId);
      check(assignment && assignment.type !== scoreItemType, "ไม่พบงานนี้ในชั้นเรียน");
      const studentMap = new Map(view.students.map(row => [row.id, row]));
      const records = new Map(view.work.filter(row => row.assignmentId === assignment.id).map(row => [row.studentId, row]));
      check(new Set(mutation.rows.map(row => row.studentId)).size === mutation.rows.length, "รายชื่อนักเรียนซ้ำ");
      const now = bangkokNow();
      for (const row of mutation.rows) {
        const student = studentMap.get(row.studentId);
        check(student, "ไม่พบนักเรียนในชั้นเรียน");
        check(row.score === null || row.score <= assignment.maximum, student.name + " มีคะแนนเกินคะแนนเต็ม");
        check(!row.received || (row.received <= now && row.received.slice(0, 10) >= assignment.assigned),
          student.name + " มีเวลารับก่อนวันที่สั่งหรือหลังเวลาปัจจุบัน");
        const current = records.get(row.studentId);
        if (current && !row.active) {
          current.active = false;
        } else if (current) {
          Object.assign(current, row);
        } else if (row.active) {
          db.StudentWork.push({ assignmentId: assignment.id, ...row });
        }
      }
      break;
    }
    case "saveSettings": {
      const { categories, rules } = mutation;
      check(new Set(categories.map(row => row.id)).size === categories.length &&
        new Set(categories.map(row => row.name)).size === categories.length, "ชื่อหมวดคะแนนหรือรหัสหมวดซ้ำ");
      check(!categories.some(row => db.Categories.some(existing => existing.id === row.id && existing.classId !== room.id)),
        "รหัสหมวดคะแนนซ้ำกับชั้นเรียนอื่น");
      check(view.assignments.every(row => categories.some(category => category.id === row.categoryId)),
        "ลบหมวดที่มีงานอยู่ไม่ได้");
      check(categories.reduce((sum, row) => sum.plus(row.weight), new Decimal(0)).equals(100), "น้ำหนักรวมต้องเท่ากับ 100%");
      check(rules.some(row => row.minimum === 0) &&
        new Set(rules.map(row => row.minimum)).size === rules.length &&
        new Set(rules.map(row => row.label)).size === rules.length, "ชื่อเกรดและคะแนนขั้นต่ำต้องไม่ซ้ำ และต้องมีเกณฑ์เริ่มที่ 0");
      check(mutation.confirmed || !view.work.some(row => row.score !== null), "ตรวจผลจากเกณฑ์ใหม่และกดยืนยันก่อนบันทึก");
      db.Categories = [...db.Categories.filter(row => row.classId !== room.id),
        ...categories.map(row => ({ ...row, classId: room.id }))];
      db.GradeRules = [...db.GradeRules.filter(row => row.classId !== room.id),
        ...rules.map(row => ({ ...row, classId: room.id }))];
      break;
    }
    case "setClassClosed": {
      if (mutation.closed) {
        const result = calculateGrades(view);
        check(!result.settingsIssue, result.settingsIssue);
        check(result.students.length > 0, "เพิ่มนักเรียนก่อนปิดชั้นเรียน");
        const incomplete = result.students.filter(row => row.score === null);
        check(!incomplete.length, "ยังมีนักเรียนสรุปผลไม่ได้ " + incomplete.length + " คน");
      }
      room.closed = mutation.closed;
      break;
    }
  }
  room.revision++;
  room.lastMutation = requestId;
}

export function newWork(assignmentId: string, student: Student): Work {
  return { assignmentId, studentId: student.id, active: true, received: "", link: "", score: null, feedback: "", note: "" };
}
