import { randomUUID } from "node:crypto";
import { bangkokNow, emptyDatabase } from "./classroom";
import { applyMutation } from "./mutations";

export function createDemo() {
  const db = emptyDatabase();
  const today = bangkokNow().slice(0, 10);
  const shift = (days: number) => {
    const value = new Date(today + "T00:00:00Z");
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  };
  const classId = randomUUID();
  const year = Number(today.slice(0, 4)) + 543;
  applyMutation(db, {
    type: "createClass", code: "ค22101", name: "คณิตศาสตร์พื้นฐาน", room: "ม.2/1",
    year, term: 1, start: shift(-35), end: shift(60),
  }, classId);
  const room = db.Classes[0];
  const names = [
    "กานต์พิชชา วัฒนะ", "จิรภัทร ศรีสุข", "ชนากานต์ แก้วใส", "ณัฐวุฒิ ใจดี",
    "ธนภัทร มั่นคง", "ปณิตา แสงทอง", "พิมพ์ชนก พูนผล", "ศุภกร บุญมา",
  ];
  applyMutation(db, {
    type: "addStudents", classId, revision: room.revision,
    students: names.map((name, index) => ({
      name, code: String(22001 + index), number: index + 1, joined: room.start, left: "",
    })),
  }, randomUUID());
  for (const offset of [-8, -5, -2]) {
    applyMutation(db, {
      type: "openLesson", classId, revision: room.revision, date: shift(offset), period: 1,
    }, randomUUID());
  }
  for (const [index, lesson] of db.Sessions.entries()) {
    applyMutation(db, {
      type: "saveAttendance", classId, revision: room.revision, lessonId: lesson.id, close: true,
      rows: db.Attendance.filter(row => row.lessonId === lesson.id).map((row, studentIndex) => ({
        studentId: row.studentId, note: "", status: studentIndex === index ? "late" :
          studentIndex === index + 4 ? index === 2 ? "absent" : "leave" : "present",
      })),
    }, randomUUID());
  }
  const titles = ["ใบงานเรื่องจำนวนตรรกยะ", "การบ้านบทที่ 2", "แบบทดสอบท้ายบท"];
  for (const [index, category] of db.Categories.entries()) {
    applyMutation(db, {
      type: "addAssignment", classId, revision: room.revision, name: titles[index],
      typeName: index === 0 ? "งานในชั้นเรียน" : index === 1 ? "การบ้าน" : "แบบทดสอบ",
      detail: "", assigned: shift(-12 + index), due: shift(2 - 3 * index) + "T16:00",
      categoryId: category.id, maximum: [50, 20, 100][index],
    }, randomUUID());
  }
  for (const [index, item] of db.Assignments.entries()) {
    applyMutation(db, {
      type: "saveWork", classId, revision: room.revision, assignmentId: item.id,
      rows: db.StudentWork.filter(row => row.assignmentId === item.id).map((row, studentIndex) => ({
        ...row,
        received: studentIndex < 6 ? shift(-5 + index) + "T15:30" : "",
        score: studentIndex < 4 ? [45, 16, 72][index] - studentIndex : null,
      })),
    }, randomUUID());
  }
  return db;
}
