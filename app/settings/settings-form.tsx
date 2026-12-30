"use client";

import { useActionState, useState } from "react";
import { saveSheetSettings, type SheetSettingsResult } from "../actions";
import { Field, Submit } from "../ui";

export function SettingsForm({ initialId, canOpen }: { initialId: string; canOpen: boolean }) {
  const [result, action, pending] = useActionState<SheetSettingsResult, FormData>(saveSheetSettings, null);
  const [input, setInput] = useState(initialId);

  return <form className="sheet-form" action={action}>
    <Field label="Google Sheet ID หรือ URL">
      <input name="spreadsheet" value={input} onChange={event => setInput(event.target.value)} required
        placeholder="https://docs.google.com/spreadsheets/d/…" autoComplete="off" maxLength={2048} />
    </Field>
    {result && ("error" in result ? <div className="notice notice-error" role="alert">{result.error}</div> :
      <div className="notice" role="status">
        <span>{result.checked ? "เชื่อมต่อชีตและบันทึก ID แล้ว" : "บันทึก ID แล้ว จะใช้เมื่อเปิดใช้งาน Google Sheets"}</span>
      </div>)}
    <div className="form-actions">
      {(canOpen || (result && "checked" in result && result.checked)) &&
        <a className="button secondary" href="/">กลับหน้าชั้นเรียน</a>}
      <Submit busy={pending}>บันทึกการตั้งค่า</Submit>
    </div>
  </form>;
}
