import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { JWT } from "google-auth-library";
import { emptyDatabase, type Database } from "./classroom";
import { createDemo } from "./demo";
import { InputError } from "./mutations";

const tables = {
  Classes: ["id", "owner", "code", "name", "room", "year", "term", "start", "end", "closed", "revision", "lastMutation"],
  Enrollments: ["id", "classId", "code", "number", "name", "joined", "left"],
  Sessions: ["id", "classId", "date", "period", "closed"],
  Attendance: ["lessonId", "studentId", "status", "note"],
  Categories: ["id", "classId", "name", "weight"],
  Assignments: ["id", "classId", "type", "name", "detail", "assigned", "due", "categoryId", "maximum"],
  StudentWork: ["assignmentId", "studentId", "active", "received", "link", "score", "feedback", "note"],
  GradeRules: ["classId", "label", "minimum"],
  Bonuses: ["studentId", "classId", "points"],
} as const satisfies { [K in keyof Database]: readonly (keyof Database[K][number])[] };
type Table = keyof typeof tables;
type Cell = string | number | boolean | null;
type RecordRow = Record<string, Cell>;
type Layout = {
  sheets?: { properties: { title: string; sheetId: number } }[];
  namedRanges?: { name: string; namedRangeId: string }[];
};
type BatchRequest = Record<string, unknown>;
const names = Object.keys(tables) as Table[];
const lockName = "classroom_write_revision";
const demoDirectory = join(process.cwd(), ".demo");
const demoFile = join(demoDirectory, "classrooms.json");
const settingsDirectory = join(process.cwd(), ".classroom");
const settingsFile = join(settingsDirectory, "settings.json");
const sheetIdPattern = /^[A-Za-z0-9_-]{10,200}$/;
let credentials: JWT | undefined;

export function isDemo() {
  return process.env.DEMO_MODE === "true";
}

export function hasSheetCredentials() {
  return Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() && process.env.GOOGLE_PRIVATE_KEY?.trim());
}

export async function spreadsheetId() {
  try {
    const saved = JSON.parse(await readFile(settingsFile, "utf8")) as { spreadsheetId?: unknown };
    if (typeof saved?.spreadsheetId !== "string" || !sheetIdPattern.test(saved.spreadsheetId)) {
      throw new InputError("ไฟล์ตั้งค่า Google Sheets มีข้อมูลไม่ถูกต้อง");
    }
    return saved.spreadsheetId;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const fallback = process.env.GOOGLE_SHEET_ID?.trim() ?? "";
    return sheetIdPattern.test(fallback) ? fallback : "";
  }
}

export async function dataSource() {
  if (isDemo()) return "demo";
  return hasSheetCredentials() ? await spreadsheetId() : "";
}

export function parseSpreadsheetId(input: string) {
  const value = input.trim();
  if (sheetIdPattern.test(value)) return value;
  const url = URL.canParse(value) ? new URL(value) : null;
  const id = url?.protocol === "https:" && url.hostname === "docs.google.com" && !url.port
    ? /^\/spreadsheets\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]+)(?:\/|$)/.exec(url.pathname)?.[1]
    : undefined;
  if (!id || !sheetIdPattern.test(id)) throw new InputError("กรุณากรอก Google Sheet ID หรือวางลิงก์ Google Sheets ที่ถูกต้อง");
  return id;
}

async function sheets<T>(id: string, path: string, requests?: BatchRequest[]): Promise<T> {
  credentials ??= new JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  const result = await credentials.request<T>({
    url: "https://sheets.googleapis.com/v4/spreadsheets/" + encodeURIComponent(id) + path,
    method: requests ? "POST" : "GET",
    data: requests ? { requests } : undefined,
    timeout: 15000,
    retry: false,
  });
  return result.data;
}

function values(cells: readonly Cell[]) {
  return { values: cells.map(value => ({
    userEnteredValue: value === null ? undefined :
      typeof value === "string" ? { stringValue: value } :
      typeof value === "number" ? { numberValue: value } : { boolValue: value },
  })) };
}

function updateCells(sheetId: number, index: number, rows: readonly (readonly Cell[])[]) {
  return { updateCells: {
    start: { sheetId, rowIndex: index, columnIndex: 0 },
    rows: rows.map(values), fields: "userEnteredValue",
  } };
}

function newLock(sheetId: number) {
  return { addNamedRange: { namedRange: {
    name: lockName,
    namedRangeId: randomUUID(),
    range: { sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 1 },
  } } };
}

async function workbook(id: string) {
  const layoutPath = "?fields=sheets(properties(title,sheetId)),namedRanges(name,namedRangeId)";
  let layout = await sheets<Layout>(id, layoutPath);
  const tabIds = () => new Map(layout.sheets?.map(({ properties }) => [properties.title, properties.sheetId]));
  const currentLock = () => layout.namedRanges?.find(range => range.name === lockName);
  if (names.some(name => !tabIds().has(name)) || !currentLock()) {
    const ids = tabIds();
    const requests: BatchRequest[] = [];
    for (const [index, name] of names.entries()) {
      if (ids.has(name)) continue;
      let sheetId = 42000 + index;
      while ([...ids.values()].includes(sheetId)) sheetId += names.length;
      ids.set(name, sheetId);
      requests.push(
        { addSheet: { properties: { title: name, sheetId, gridProperties: { frozenRowCount: 1 } } } },
        updateCells(sheetId, 0, [tables[name]]),
      );
    }
    if (!currentLock()) requests.push(newLock(ids.get("Classes")!));
    try {
      await sheets(id, ":batchUpdate", requests);
    } catch {
      // Another process may have initialized the workbook while this request was pending.
    }
    layout = await sheets<Layout>(id, layoutPath);
  }

  const ids = tabIds();
  const lock = currentLock();
  if (!lock || names.some(name => !ids.has(name))) throw new InputError("เตรียมชีตไม่สำเร็จ กรุณาตรวจสิทธิ์แก้ไขของ Service Account");
  const query = new URLSearchParams({ valueRenderOption: "UNFORMATTED_VALUE" });
  for (const name of names) query.append("ranges", name + "!A:" + String.fromCharCode(64 + tables[name].length));
  const { valueRanges } = await sheets<{ valueRanges: { values?: Cell[][] }[] }>(id, "/values:batchGet?" + query);
  const db = emptyDatabase();
  const rows = {} as Record<Table, Cell[][]>;
  for (const [tableIndex, name] of names.entries()) {
    const [header = [], ...records] = valueRanges[tableIndex].values ?? [];
    const fields = tables[name];
    if (fields.some((field, index) => header[index] !== field)) {
      throw new InputError("หัวคอลัมน์ของแท็บ " + name + " ไม่ตรงกับโครงสร้างระบบ");
    }
    rows[name] = records;
    Object.assign(db, { [name]: records.filter(row => row[0]).map(row => Object.fromEntries(
      fields.map((field, index) => [field, row[index] === undefined || row[index] === "" ?
        field === "score" ? null : "" : row[index]]),
    )) });
  }
  return { id, db, rows, ids, lock };
}

function rowKey(name: Table, row: readonly Cell[]) {
  const keySize = ["Attendance", "StudentWork", "GradeRules"].includes(name) ? 2 : 1;
  return JSON.stringify(row.slice(0, keySize));
}

async function saveWorkbook(state: Awaited<ReturnType<typeof workbook>>, db: Database) {
  const requests: BatchRequest[] = [];
  for (const name of names) {
    const sheetId = state.ids.get(name)!;
    const fields = tables[name];
    const after = new Map(db[name].map(row => {
      const record = row as RecordRow;
      const cells = fields.map(field => record[field]);
      return [rowKey(name, cells), cells];
    }));
    const changed: [number, Cell[]][] = [];
    for (const [index, row] of state.rows[name].entries()) {
      if (!row[0]) continue;
      const padded = fields.map((field, column) => row[column] === undefined || row[column] === "" ?
        field === "score" ? null : "" : row[column]);
      const key = rowKey(name, padded);
      const next = after.get(key);
      if (!next || next.some((cell, column) => cell !== padded[column])) {
        changed.push([index + 1, next ?? fields.map(() => null)]);
      }
      after.delete(key);
    }
    for (let index = 0; index < changed.length;) {
      const [start, row] = changed[index++];
      const block = [row];
      while (index < changed.length && changed[index][0] === start + block.length) block.push(changed[index++][1]);
      requests.push(updateCells(sheetId, start, block));
    }
    if (after.size) requests.push({ appendCells: {
      sheetId, rows: [...after.values()].map(values), fields: "userEnteredValue",
    } });
  }
  if (!requests.length) return;
  // The revision is consumed in the same atomic batch as the data updates.
  requests.unshift({ deleteNamedRange: { namedRangeId: state.lock.namedRangeId } }, newLock(state.ids.get("Classes")!));
  try {
    await sheets(state.id, ":batchUpdate", requests);
  } catch (error) {
    const layout = await sheets<Layout>(state.id, "?fields=namedRanges(name,namedRangeId)").catch(() => null);
    const latest = layout?.namedRanges?.find(range => range.name === lockName);
    if (latest && latest.namedRangeId !== state.lock.namedRangeId) {
      throw new InputError("ข้อมูลในชีตเปลี่ยนระหว่างบันทึก ลองบันทึกอีกครั้งเพื่อตรวจผลล่าสุด");
    }
    throw error;
  }
}

async function loadDemo() {
  try {
    return { Bonuses: [], ...JSON.parse(await readFile(demoFile, "utf8")) } as Database;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const db = createDemo();
    await saveDemo(db);
    return db;
  }
}

async function saveDemo(db: Database) {
  await mkdir(demoDirectory, { recursive: true });
  const temporary = join(demoDirectory, "pending.json");
  await writeFile(temporary, JSON.stringify(db, null, 2));
  await rename(temporary, demoFile);
}

const processState = globalThis as typeof globalThis & { classroomQueue?: Promise<unknown> };
function serialize<T>(operation: () => Promise<T>) {
  const result = (processState.classroomQueue ?? Promise.resolve()).then(operation, operation);
  processState.classroomQueue = result;
  return result;
}

export function saveSpreadsheetId(id: string) {
  return serialize(async () => {
    const checked = !isDemo() && hasSheetCredentials();
    if (checked) {
      try {
        await workbook(id);
      } catch (error) {
        if (error instanceof InputError) throw error;
        throw new InputError("เปิดชีตไม่ได้ กรุณาตรวจ ID การเปิดใช้ Sheets API และสิทธิ์ Editor ของ Service Account");
      }
    }
    await mkdir(settingsDirectory, { recursive: true });
    const temporary = join(settingsDirectory, "pending.json");
    await writeFile(temporary, JSON.stringify({ spreadsheetId: id }, null, 2) + "\n");
    await rename(temporary, settingsFile);
    return checked;
  });
}

export async function readDatabase(source: string) {
  return source === "demo" ? serialize(loadDemo) : (await workbook(source)).db;
}

export async function updateDatabase(source: string, change: (db: Database) => void) {
  return serialize(async () => {
    if (!source || source !== await dataSource()) {
      throw new InputError("ชีตที่ใช้งานเปลี่ยนแล้ว กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก");
    }
    if (source === "demo") {
      const db = await loadDemo();
      change(db);
      await saveDemo(db);
      return db;
    }
    const state = await workbook(source);
    change(state.db);
    await saveWorkbook(state, state.db);
    return state.db;
  });
}
