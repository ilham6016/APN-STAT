import { hasSheetCredentials, isDemo, spreadsheetId } from "@/lib/store";
import { SettingsForm } from "./settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const demo = isDemo();
  const credentialsReady = hasSheetCredentials();
  let id = "";
  let couldRead = true;
  try {
    id = await spreadsheetId();
  } catch {
    couldRead = false;
  }
  return <main className="entry">
    <div className="entry-card settings-card">
      <span className="brand-mark" aria-hidden="true" />
      <h1>ตั้งค่า Google Sheets</h1>
      <p>เลือกว่าไฟล์ Google Sheets ใดจะเก็บข้อมูลชั้นเรียนของเครื่องนี้ หากเปลี่ยนชีต ระบบจะแสดงข้อมูลจากชีตที่เลือก</p>
      {demo && <p>ขณะนี้ใช้ข้อมูลทดลอง หากต้องการใช้ชีตจริงให้ตั้ง <code>DEMO_MODE=false</code> แล้วเริ่มเซิร์ฟเวอร์ใหม่</p>}
      {!credentialsReady && <p>เพิ่มอีเมลและคีย์ Service Account ใน <code>.env.local</code> และแชร์ชีตให้อีเมลนั้นเป็น Editor เพื่อเริ่มใช้งานชีตจริง</p>}
      {!couldRead && <p className="inline-error" role="alert">อ่านค่าที่บันทึกไว้ไม่ได้ กรอก ID แล้วบันทึกใหม่ได้</p>}
      <SettingsForm initialId={id} canOpen={demo || Boolean(id && credentialsReady)} />
    </div>
  </main>;
}
