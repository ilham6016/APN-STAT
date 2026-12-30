"use client";

import { useState, type ReactNode } from "react";
import { ClipboardCheck, Download, Upload } from "lucide-react";
import { Field, Panel } from "./ui";

export function CsvImport<T>({ title, detail, template, templateText, prepare, describe, rowText, commit, close, busy }: {
  title: string; detail: string; template: string; templateText: string;
  prepare: (text: string) => T[]; describe: (rows: T[]) => string;
  rowText: (row: T) => ReactNode; commit: (rows: T[]) => Promise<boolean>;
  close: () => void; busy: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  async function inspect() {
    if (!file || reading) return;
    setReading(true);
    setError("");
    setPreview(null);
    try {
      if (file.size > 2_000_000) throw new Error("ขนาดไฟล์ CSV ต้องไม่เกิน 2 MB");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      setPreview(prepare(text));
    } catch (error) {
      setError(error instanceof TypeError ? "กรุณาบันทึกไฟล์เป็น CSV UTF-8 แล้วลองใหม่" :
        error instanceof Error ? error.message : "อ่านไฟล์ CSV ไม่สำเร็จ");
    } finally {
      setReading(false);
    }
  }

  return <Panel title={title} detail={detail} action={<button className="button secondary" onClick={close}>ปิด</button>}>
    <div className="panel-form csv-form">
      <div className="file-zone">
        <Upload size={21} />
        <Field label="เลือกไฟล์ CSV (UTF-8)">
          <input type="file" accept=".csv,text/csv" disabled={busy || reading} onChange={event => {
            setFile(event.target.files?.[0] ?? null); setPreview(null); setError("");
          }} />
        </Field>
        <a className="text-button" href={template}><Download size={16} /> {templateText}</a>
      </div>
      {error && <p className="inline-error" role="alert">{error}</p>}
      {preview && <div className="import-preview" role="status">
        <strong><ClipboardCheck size={17} /> {describe(preview)}</strong>
        <ul>{preview.slice(0, 6).map((row, index) => <li key={index}>{rowText(row)}</li>)}</ul>
        {preview.length > 6 && <p className="muted">และอีก {preview.length - 6} รายการ</p>}
      </div>}
      <div className="form-actions">
        <button className="button secondary" disabled={!file || busy || reading} onClick={inspect}>
          {reading ? "กำลังอ่านไฟล์" : "ตรวจไฟล์"}
        </button>
        {preview && <button className="button primary" disabled={busy || reading} onClick={async () => {
          if (await commit(preview)) close();
        }}>ยืนยันนำเข้า {preview.length} รายการ</button>}
      </div>
    </div>
  </Panel>;
}
