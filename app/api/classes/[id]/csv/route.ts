import { calculateGrades, classroomView, scoreCategoryLabel } from "@/lib/classroom";
import { encodeCsv, rawScoreCsv, rosterCsv } from "@/lib/classroom-csv";
import { dataSource, readDatabase } from "@/lib/store";

export async function GET(request: Request, context: RouteContext<"/api/classes/[id]/csv">) {
  try {
    const source = await dataSource();
    if (!source) return new Response("ระบบยังตั้งค่าไม่ครบ", { status: 503 });
    const { id } = await context.params;
    const db = await readDatabase(source);
    const room = db.Classes.find(row => row.id === id);
    if (!room) return new Response("ไม่พบชั้นเรียน", { status: 404 });
    const view = classroomView(db, room);
    const kind = new URL(request.url).searchParams.get("kind");
    if (kind === "students" || kind === "student-template") {
      return csvResponse(rosterCsv(view, kind === "student-template"), kind === "students" ? "students.csv" : "students-template.csv");
    }
    if (kind === "scores") return csvResponse(rawScoreCsv(view), "classroom-scores.csv");
    if (kind !== null) return new Response("ไม่รู้จักประเภทไฟล์", { status: 400 });
    const grades = calculateGrades(view);
    const lines = [
      ["รหัสนักเรียน", "เลขที่", "ชื่อ–สกุล", ...view.categories.map(row => scoreCategoryLabel(row.name)),
        "คะแนนเดิม / 100", "คะแนนช่วย / 5", "คะแนนรวม / 105", "เกรด", "รายการที่ต้องแก้"],
      ...grades.students.map(row => [
        row.student.code, String(row.student.number), row.student.name,
        ...row.categories.map(category => category.weighted?.toFixed(2) ?? ""),
        row.base?.toFixed(2) ?? "", String(row.bonus), row.score?.toFixed(2) ?? "", row.grade, row.issues.join(" | "),
      ]),
    ];
    return csvResponse(encodeCsv(lines), "classroom-grades.csv");
  } catch {
    return new Response("ส่งออกข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง", { status: 503 });
  }
}

function csvResponse(body: string, filename: string) {
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + filename + '"',
      "Cache-Control": "private, no-store",
    },
  });
}
