"use server";

import { z } from "zod";
import { type DashboardData, mutationSchema, workspaceDashboard } from "@/lib/classroom";
import { applyMutation, InputError } from "@/lib/mutations";
import { dataSource, parseSpreadsheetId, readDatabase, saveSpreadsheetId, updateDatabase } from "@/lib/store";

export type SaveResult = { data: DashboardData } | { error: string };

export async function saveClassroom(input: unknown, requestId: string, source: string): Promise<SaveResult> {
  const parsed = mutationSchema.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(requestId).success) {
    const field = parsed.error?.issues[0]?.path.join(".");
    return { error: "กรุณาตรวจข้อมูลที่กรอก" + (field ? " (" + field + ")" : "") };
  }
  if (parsed.data.type === "addAssignment" || parsed.data.type === "saveWork") {
    return { error: "ระบบยกเลิกส่วนงานและการบ้านแล้ว กรุณาโหลดหน้าใหม่และใช้สมุดคะแนน" };
  }
  try {
    const db = await updateDatabase(source, database => applyMutation(database, parsed.data, requestId));
    return { data: workspaceDashboard(db, source) };
  } catch (error) {
    if (error instanceof InputError) return { error: error.message };
    return { error: "บันทึกข้อมูลไม่สำเร็จ กรุณากดบันทึกอีกครั้ง" };
  }
}

export async function refreshClassroom(): Promise<SaveResult> {
  try {
    const source = await dataSource();
    if (!source) return { error: "กรุณาตั้งค่า Google Sheets ก่อน" };
    return { data: workspaceDashboard(await readDatabase(source), source) };
  } catch {
    return { error: "อ่านข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง" };
  }
}

export type SheetSettingsResult = { id: string; checked: boolean } | { error: string } | null;

export async function saveSheetSettings(_previous: SheetSettingsResult, form: FormData): Promise<SheetSettingsResult> {
  const input = form.get("spreadsheet");
  if (typeof input !== "string" || input.length > 2048) return { error: "กรุณากรอก Google Sheet ID หรือ URL ที่ถูกต้อง" };
  try {
    const id = parseSpreadsheetId(input);
    return { id, checked: await saveSpreadsheetId(id) };
  } catch (error) {
    return { error: error instanceof InputError ? error.message : "บันทึกการตั้งค่าไม่สำเร็จ กรุณาตรวจสิทธิ์เขียนโฟลเดอร์โปรเจกต์" };
  }
}
