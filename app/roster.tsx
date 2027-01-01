"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Download, Pencil, Plus, Search, Trash2, Upload, Users } from "lucide-react";
import type { ClassView, Student } from "@/lib/classroom";
import { enrolledAt, rosterAttendance, thaiDate } from "@/lib/classroom";
import { prepareRosterCsv } from "@/lib/classroom-csv";
import { CsvImport } from "./csv-import";
import { ConfirmDeletion, Empty, Field, fields, ModalForm, Panel, str, Submit, type SaveProps } from "./ui";

export function CreateClass({ save, busy, today }: SaveProps & { today: string }) {
  return <Panel title="สร้างชั้นเรียน">
    <form className="panel-form" onSubmit={event => {
      const form = fields(event);
      void save({ type: "createClass", name: str(form, "name"), code: str(form, "code"), room: str(form, "room"),
        year: Number(str(form, "year")), term: Number(str(form, "term")), start: str(form, "start"), end: str(form, "end") });
    }}>
      <div className="form-grid">
        <Field label="ชื่อรายวิชา"><input name="name" required placeholder="เช่น คณิตศาสตร์พื้นฐาน" /></Field>
        <Field label="รหัสวิชา"><input name="code" required placeholder="เช่น ค22101" /></Field>
        <Field label="ห้อง"><input name="room" required placeholder="เช่น ม.2/1" /></Field>
        <Field label="ปีการศึกษา (พ.ศ.)"><input name="year" type="number" min="2400" max="2800" required defaultValue={Number(today.slice(0, 4)) + 543} /></Field>
        <Field label="ภาคเรียน"><select name="term"><option>1</option><option>2</option><option>3</option></select></Field>
        <Field label="วันเริ่มภาคเรียน"><input name="start" required type="date" defaultValue={today} /></Field>
        <Field label="วันสิ้นสุดภาคเรียน"><input name="end" required type="date" /></Field>
      </div>
      <div className="form-actions"><Submit busy={busy}>สร้างชั้นเรียน</Submit></div>
    </form>
  </Panel>;
}

function studentFromForm(form: FormData) {
  return {
    name: str(form, "name"), code: str(form, "code"), number: Number(str(form, "number")),
    joined: str(form, "joined"), left: str(form, "left"),
  };
}

export function Roster({ view, save, busy, today, openStudent }: SaveProps & {
  view: ClassView; today: string; openStudent: (id: string) => void;
}) {
  const { room, students } = view;
  const rates = useMemo(() => rosterAttendance(view.attendance), [view.attendance]);
  const [editor, setEditor] = useState<"new" | "bulk" | Student | null>(null);
  const [deletion, setDeletion] = useState<{ student: Student; revision: number } | null>(null);
  const [bulk, setBulk] = useState("");
  const [preview, setPreview] = useState<ReturnType<typeof studentFromForm>[] | null>(null);
  const [error, setError] = useState("");
  const [upload, setUpload] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("attendance");
  const [belowOnly, setBelowOnly] = useState(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const current = typeof editor === "object" ? editor : null;
  const classFields = { classId: room.id, revision: room.revision };
  const joining = today < room.start ? room.start : today > room.end ? room.end : today;
  const csv = "/api/classes/" + room.id + "/csv";
  const query = search.trim().toLocaleLowerCase("th");
  const shown = students.filter(row => {
    const ratio = rates.get(row.id)?.ratio;
    if (belowOnly && (ratio == null || ratio >= 0.8)) return false;
    return (row.name + " " + row.code + " " + row.number).toLocaleLowerCase("th").includes(query);
  });
  if (sortBy === "attendance") {
    shown.sort((a, b) => {
      const first = rates.get(a.id)?.ratio ?? 2;
      const second = rates.get(b.id)?.ratio ?? 2;
      return first - second || a.number - b.number;
    });
  }

  useEffect(() => {
    if (editor === "bulk" && editorRef.current) {
      editorRef.current.scrollIntoView({ block: "start",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }, [editor]);

  function previewImport() {
    setError("");
    setPreview(null);
    const codes = new Set(students.map(row => row.code));
    const rows = [];
    for (const [index, line] of bulk.split(/\r?\n/).entries()) {
      if (!line.trim()) continue;
      const columns = line.trim().split(line.includes("\t") ? "\t" : ",").map(value => value.trim());
      const [code, number, name] = columns;
      if (columns.length !== 3 || !code || !/^\d+$/.test(number) || Number(number) < 1 || Number(number) > 9999 || !name) {
        setError("แถว " + (index + 1) + " ต้องมีรหัสนักเรียน เลขที่ และชื่อ–สกุล");
        return;
      }
      if (codes.has(code)) {
        setError("แถว " + (index + 1) + " มีรหัสนักเรียนซ้ำ " + code);
        return;
      }
      codes.add(code);
      rows.push({ code, number: Number(number), name, joined: joining, left: "" });
    }
    if (!rows.length || rows.length > 150) {
      setError("กรุณาวางรายชื่อ 1–150 คนต่อครั้ง");
      return;
    }
    setPreview(rows);
  }

  return <>
    {deletion && <ConfirmDeletion
      title={"ลบ “" + deletion.student.name + "” จากทะเบียน?"}
      detail={"รหัสนักเรียน " + deletion.student.code + " รวมถึงประวัติเช็กชื่อ การส่งงาน และคะแนนของนักเรียนคนนี้ในห้องนี้จะถูกลบและเรียกคืนไม่ได้"}
      dismiss={() => setDeletion(null)} confirm={async () => {
        setDeletion(null);
        const saved = await save({ type: "deleteStudent", classId: room.id, revision: deletion.revision, studentId: deletion.student.id });
        if (saved && current?.id === deletion.student.id) setEditor(null);
      }}
    />}
    {upload && !room.closed && <CsvImport key={room.revision}
      title="นำเข้ารายชื่อนักเรียน" detail="ระบบเพิ่มรายชื่อใหม่ และอัปเดตรายชื่อเดิมตามรหัสนักเรียนในห้องนี้"
      template={csv + "?kind=student-template"} templateText="ดาวน์โหลดเทมเพลต"
      prepare={text => prepareRosterCsv(text, view, joining)} busy={busy} close={() => setUpload(false)}
      describe={rows => "เพิ่ม " + rows.filter(row => !row.existing).length + " คน · อัปเดต " + rows.filter(row => row.existing).length + " คน"}
      rowText={row => row.data.code + " · " + row.data.name + (row.existing ? " (อัปเดต)" : " (เพิ่มใหม่)")}
      commit={rows => save({ type: "importStudents", ...classFields, students: rows.map(row => row.data) })}
    />}
    <Panel title="ทะเบียนนักเรียน" detail={students.length + " คนในทะเบียน"} action={<div className="actions">
      <a className="button secondary" href={csv + "?kind=students"}><Download size={17} /> ส่งออกนักเรียน</a>
      {!room.closed && <>
        <button className="button secondary" onClick={() => { setEditor(null); setUpload(!upload); window.scrollTo({ top: 0 }); }}>
          <Upload size={16} /> นำเข้า CSV
        </button>
        <button className="button secondary" onClick={() => { setUpload(false); setEditor("bulk"); setPreview(null); setError(""); }}>วางรายชื่อ</button>
        <button className="button primary" onClick={() => { setUpload(false); setEditor("new"); }}><Plus size={17} /> เพิ่มนักเรียน</button>
      </>}
    </div>}>
      {!!students.length && <div className="panel-toolbar">
        <label className="search-control"><Search size={17} /><input aria-label="ค้นหานักเรียน" placeholder="ค้นหาชื่อ รหัส หรือเลขที่"
          type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label className="inline-field">เรียงตาม <select value={sortBy} onChange={event => setSortBy(event.target.value)}>
          <option value="attendance">อัตราเข้าเรียน น้อยไปมาก</option><option value="number">เลขที่</option>
        </select></label>
        <label className="checkbox"><input type="checkbox" checked={belowOnly} onChange={event => setBelowOnly(event.target.checked)} /> เข้าเรียนต่ำกว่า 80%</label>
        {(query || belowOnly) && <span className="muted" role="status">พบ {shown.length} จาก {students.length} คน</span>}
      </div>}
      {!shown.length ? <Empty>{students.length ? "ไม่พบนักเรียนที่ตรงกับเงื่อนไข" : "ยังไม่มีนักเรียนในชั้นเรียนนี้"}</Empty> : <div className="table-wrap"><table className="records roster-table">
        <thead><tr><th>เลขที่</th><th>รหัสนักเรียน</th><th>ชื่อ–สกุล</th><th>วันที่เข้าเรียน</th><th>สถานะ</th><th>อัตราเข้าเรียน</th><th>จัดการ</th></tr></thead>
        <tbody>{shown.map(student => {
          const rate = rates.get(student.id);
          return <tr key={student.id}>
          <td data-label="เลขที่">{student.number}</td><td data-label="รหัส">{student.code}</td>
          <td><button className="text-button" onClick={() => openStudent(student.id)}>{student.name}</button></td>
          <td data-label="วันที่เข้าเรียน">{thaiDate(student.joined)}</td>
          <td><span className={"badge " + (enrolledAt(student, today) ? "green" : "neutral")}>
            {student.joined > today ? "รอเข้าเรียน" : student.left && student.left <= today ? "ย้ายออก" : "กำลังเรียน"}
          </span></td>
          <td data-label="อัตราเข้าเรียน">{rate?.checked ? <><strong>{rate.label}</strong>
            <small>มาและสาย {rate.attended}/{rate.checked} คาบที่เช็กแล้ว</small></> : "ยังไม่มีผลเช็กชื่อ"}
            <small>ขาด {rate?.absent ?? 0} ครั้ง · ลา {rate?.leave ?? 0} ครั้ง</small></td>
          <td>{!room.closed && <div className="row-controls">
            <button type="button" aria-label={"แก้ไข " + student.name} title="แก้ไขนักเรียน" className="icon-button"
              disabled={busy} onClick={() => setEditor(student)}><Pencil size={16} /></button>
            <button type="button" aria-label={"ลบนักเรียน " + student.name} title="ลบนักเรียน" className="icon-button destructive-icon"
              disabled={busy} onClick={() => setDeletion({ student, revision: room.revision })}><Trash2 size={16} /></button>
          </div>}</td>
        </tr>;
        })}</tbody>
      </table></div>}
    </Panel>
    {editor === "bulk" && !room.closed && <div ref={editorRef} className="scroll-target"><Panel title="นำเข้ารายชื่อ" action={
      <button className="button secondary" onClick={() => setEditor(null)}>ปิด</button>
    }>
      <div className="panel-form">
        <Field label="วางรหัสนักเรียน เลขที่ และชื่อ–สกุล คั่นด้วยแท็บหรือจุลภาค โดยไม่ใส่หัวตาราง">
          <textarea rows={5} value={bulk} placeholder="22001,1,กานต์พิชชา วัฒนะ" onChange={event => {
            setBulk(event.target.value); setPreview(null); setError("");
          }} />
        </Field>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {preview && <div className="import-preview">
          <strong><Users size={16} /> พบ {preview.length} คน · เข้าเรียน {thaiDate(joining)}</strong>
          <ol>{preview.map(row => <li key={row.code}>{row.code} · เลขที่ {row.number} · {row.name}</li>)}</ol>
        </div>}
        <div className="form-actions">
          <button className="button secondary" onClick={previewImport}>ตรวจรายชื่อ</button>
          {preview && <button className="button primary" disabled={busy} onClick={async () => {
            if (await save({ type: "addStudents", ...classFields, students: preview })) {
              setEditor(null); setBulk(""); setPreview(null);
            }
          }}><Check size={17} /> ยืนยันเพิ่มรายชื่อ</button>}
        </div>
      </div>
    </Panel></div>}
    {(editor === "new" || current) && !room.closed && <ModalForm key={current?.id ?? "new"}
      title={current ? "แก้ไขข้อมูลนักเรียน" : "เพิ่มนักเรียน"} detail={room.name + " · " + room.room}
      busy={busy} dismiss={() => setEditor(null)} submitLabel="บันทึกทะเบียน" submit={(data, reportError) => {
        const student = studentFromForm(data);
        return save(current ? { type: "editStudent", ...classFields, studentId: current.id, student } :
          { type: "addStudents", ...classFields, students: [student] }, reportError);
      }}>
        <div className="form-grid">
          <Field label="รหัสนักเรียน"><input name="code" defaultValue={current?.code} required /></Field>
          <Field label="เลขที่"><input name="number" type="number" min="1" max="9999" defaultValue={current?.number ?? Math.max(0, ...students.map(row => row.number)) + 1} required /></Field>
          <Field label="ชื่อ–สกุล"><input name="name" defaultValue={current?.name} required /></Field>
          <Field label="วันเข้าเรียน"><input name="joined" type="date" min={room.start} max={room.end} defaultValue={current?.joined ?? joining} required /></Field>
          <Field label="วันย้ายออก (วันแรกที่ไม่อยู่ในห้อง)"><input name="left" type="date" defaultValue={current?.left} /></Field>
        </div>
    </ModalForm>}
  </>;
}
