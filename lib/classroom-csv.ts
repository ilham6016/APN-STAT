import { scoreCategoryLabel, scoreKey, scoreRecordLabel, studentInput, type ClassView, type ScoreEntry, type StudentInput } from "./classroom";

export const studentColumns = ["student_code", "number", "full_name", "joined", "left"];
const scoreColumns = ["student_code", "score_item_id", "category", "item", "max_score", "score", "ประเภท"];
const spreadsheetFormula = /^[\s]*[=+@-]|^[\t\r\n]/u;

export function encodeCsv(rows: (string | number)[][]) {
  return "\ufeff" + rows.map(row => row.map(value => {
    const text = String(value);
    const safe = typeof value === "string" && (spreadsheetFormula.test(text) || text.startsWith("'")) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n") + "\r\n";
}

function textCell(value: string) {
  const original = value.slice(1);
  return value.startsWith("'") && (original.startsWith("'") || spreadsheetFormula.test(original)) ? original : value;
}

function records(input: string) {
  const text = input.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let field = "";
  let mode: "plain" | "quoted" | "closed" = "plain";
  let line = 1;
  let rowLine = 1;
  for (let i = 0; i <= text.length; i++) {
    const char = text[i] ?? "\n";
    if (mode === "quoted") {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        mode = "closed";
      } else {
        field += char;
        if (char === "\n") line++;
      }
      continue;
    }
    if (char === "," || char === "\n") {
      cells.push(field);
      field = "";
      mode = "plain";
      if (char === "\n") {
        if (cells.some(cell => cell.trim())) rows.push({ line: rowLine, cells });
        cells = [];
        rowLine = ++line;
      }
    } else if (char === '"' && mode === "plain" && !field) {
      mode = "quoted";
    } else if (char === '"' || mode === "closed") {
      throw new Error("แถว " + line + " ใช้เครื่องหมายคำพูดใน CSV ไม่ถูกต้อง");
    } else {
      field += char;
    }
  }
  if (mode === "quoted") throw new Error("แถว " + rowLine + " มีช่องข้อความที่ยังปิดเครื่องหมายคำพูดไม่ครบ");
  return rows;
}

function withHeader(input: string, required: string[]) {
  const [header, ...rows] = records(input);
  const columns = header?.cells.map(value => value.trim().toLowerCase()) ?? [];
  if (new Set(columns).size !== columns.length || !required.every(name => columns.includes(name))) {
    throw new Error("หัวคอลัมน์ไม่ตรงกับเทมเพลต กรุณาดาวน์โหลดไฟล์จากหน้าของระบบ");
  }
  const keys = new Map(columns.map((value, index) => [value, index]));
  return rows.map(({ line, cells }) => {
    if (cells.length !== columns.length) throw new Error("แถว " + line + " มีจำนวนคอลัมน์ไม่ตรงกับหัวตาราง");
    return { line, has: (name: string) => keys.has(name), get: (name: string) => textCell(cells[keys.get(name) ?? -1] ?? "").trim() };
  });
}

export function rosterCsv(view: ClassView, template: boolean) {
  return encodeCsv([studentColumns, ...(template ? [] : view.students.map(row => [
    row.code, row.number, row.name, row.joined, row.left,
  ]))]);
}

export function prepareRosterCsv(input: string, view: ClassView, defaultDate: string) {
  const rows = withHeader(input, studentColumns.slice(0, 3));
  if (!rows.length || rows.length > 500) throw new Error("ไฟล์ต้องมีรายชื่อนักเรียน 1–500 คนต่อครั้ง");
  const existing = new Map(view.students.map(row => [row.code, row]));
  const seen = new Set<string>();
  return rows.map(({ line, get, has }): { data: StudentInput; existing: boolean } => {
    const code = get("student_code");
    const current = existing.get(code);
    const ordinal = get("number");
    const parsed = studentInput.safeParse({
      code, name: get("full_name"), number: /^\d+$/.test(ordinal) ? Number(ordinal) : 0,
      joined: get("joined") || current?.joined || defaultDate, left: has("left") ? get("left") : current?.left ?? "",
    });
    if (!parsed.success) throw new Error("แถว " + line + " กรุณาตรวจรหัส เลขที่ ชื่อ และวันที่รูปแบบ YYYY-MM-DD");
    const { joined, left } = parsed.data;
    if (joined < view.room.start || joined > view.room.end || (left && left <= joined)) {
      throw new Error("แถว " + line + " วันที่เข้าเรียนนอกภาคเรียน หรือวันย้ายออกไม่อยู่หลังวันเข้าเรียน");
    }
    if (seen.has(code)) throw new Error("แถว " + line + " มีรหัสนักเรียนซ้ำ " + code);
    seen.add(code);
    return { data: parsed.data, existing: Boolean(current) };
  });
}

export function rawScoreCsv(view: ClassView) {
  const items = new Map(view.assignments.map(row => [row.id, row]));
  const categories = new Map(view.categories.map(row => [row.id, scoreCategoryLabel(row.name)]));
  const students = new Map(view.students.map(row => [row.id, row.code]));
  return encodeCsv([scoreColumns, ...view.work.filter(row => row.active).flatMap(row => {
    const item = items.get(row.assignmentId);
    const code = students.get(row.studentId);
    return item && code ? [[code, item.id, categories.get(item.categoryId) ?? "", item.name, item.maximum,
      row.score ?? "", scoreRecordLabel]] : [];
  })]);
}

export function prepareScoreCsv(input: string, view: ClassView) {
  const rows = withHeader(input, ["student_code", "score_item_id", "score"]);
  const items = new Map(view.assignments.map(row => [row.id, row]));
  const students = new Map(view.students.map(row => [row.code, row]));
  const assigned = new Map(view.work.filter(row => row.active).map(row => [scoreKey(row.studentId, row.assignmentId), row]));
  const seen = new Set<string>();
  const updates: { data: ScoreEntry; student: string; item: string; previous: number | null }[] = [];
  for (const { line, get } of rows) {
    const value = get("score");
    if (!value) continue;
    const item = items.get(get("score_item_id"));
    const student = students.get(get("student_code"));
    const key = student && item && scoreKey(student.id, item.id);
    const record = key ? assigned.get(key) : undefined;
    if (!student || !item || !record || !key) throw new Error("แถว " + line + " ไม่พบรายการคะแนนของนักเรียนในห้องนี้");
    if (seen.has(key)) throw new Error("แถว " + line + " มีรายการคะแนนซ้ำ");
    seen.add(key);
    const score = Number(value);
    if (!/^\d+(?:\.\d{1,2})?$/.test(value) || score > item.maximum) {
      throw new Error("แถว " + line + " คะแนนของ " + student.name + " ต้องอยู่ระหว่าง 0–" + item.maximum);
    }
    if (score === record.score) continue;
    updates.push({ data: { studentId: student.id, assignmentId: item.id, score }, student: student.name,
      item: item.name, previous: record.score });
  }
  if (!updates.length) throw new Error("ไม่พบคะแนนใหม่ในไฟล์ ช่องว่างจะคงคะแนนเดิมไว้");
  if (updates.length > 6000) throw new Error("นำเข้าคะแนนที่เปลี่ยนแปลงได้ครั้งละไม่เกิน 6,000 รายการ");
  return updates;
}
