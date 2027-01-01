"use client";

import { useState } from "react";
import { ArrowRight, CalendarCheck, Check, Pencil, Save as SaveIcon, Trash2 } from "lucide-react";
import { attendanceLabels, attendanceStatuses, attendanceTotals, thaiDate, type Attendance, type ClassView, type Lesson } from "@/lib/classroom";
import { ConfirmDeletion, Empty, Field, fields, ModalForm, Panel, str, Submit, useDetailPanel, type SaveProps } from "./ui";

export function AttendancePage({ view, today, selected, select, save, busy }: SaveProps & {
  view: ClassView; today: string; selected: string; select: (id: string) => void;
}) {
  const { room, lessons } = view;
  const [date, setDate] = useState(today < room.start ? room.start : today > room.end ? room.end : today);
  const [deletion, setDeletion] = useState<{ lesson: Lesson; revision: number; count: number } | null>(null);
  const lesson = lessons.find(row => row.id === selected);
  const details = useDetailPanel(lesson?.id, select);
  const classFields = { classId: room.id, revision: room.revision };
  return <>
    {deletion && !room.closed && <ConfirmDeletion
      title={"ลบคาบ " + deletion.lesson.period + " วันที่ " + thaiDate(deletion.lesson.date) + "?"}
      detail={"คาบนี้และผลเช็กชื่อทั้งหมด " + deletion.count + " รายการจะถูกลบและเรียกคืนไม่ได้"}
      dismiss={() => setDeletion(null)}
      confirm={() => {
        setDeletion(null);
        void save({ type: "deleteLesson", classId: room.id, revision: deletion.revision, lessonId: deletion.lesson.id });
      }}
    />}
    {!room.closed && <Panel title="เช็กชื่อรายคาบ" detail="เลือกวันที่และคาบที่สอนเพื่อเช็กชื่อย้อนหลัง หากเคยบันทึกแล้ว ระบบจะเปิดผลเดิมให้แก้ไข">
      <form className="panel-form compact-form" onSubmit={async event => {
        const data = fields(event);
        const date = str(data, "date");
        const period = Number(str(data, "period"));
        const existing = lessons.find(row => row.date === date && row.period === period);
        if (existing) details.open(existing.id);
        else await save({ type: "openLesson", ...classFields, date, period });
      }}>
        <Field label="วันที่เรียน"><input name="date" type="date" required min={room.start} max={room.end}
          value={date} onChange={event => setDate(event.target.value)} /></Field>
        <Field label="คาบที่"><input name="period" type="number" min="1" max="30" defaultValue="1" required /></Field>
        <Submit busy={busy}><CalendarCheck size={17} /> {date && date < today ? "เช็กชื่อย้อนหลัง" : "เปิดคาบ"}</Submit>
      </form>
    </Panel>}
    {lesson && <div ref={details.ref} tabIndex={-1} className="scroll-target">
      <AttendanceEditor key={lesson.id + "/" + room.revision} view={view} lessonId={lesson.id} save={save} busy={busy} />
    </div>}
    <Panel title="ประวัติการเช็กชื่อ">
      {!lessons.length ? <Empty>ยังไม่มีคาบเรียน</Empty> : <div className="table-wrap"><table className="records lessons-table">
        <thead><tr><th>วันที่</th><th>คาบ</th><th>มา</th><th>สาย</th><th>ลา</th><th>ขาด</th><th>ยังไม่เช็ก</th><th>สถานะ</th><th>รายละเอียด</th></tr></thead>
        <tbody>{lessons.map(row => {
          const records = view.attendance.filter(item => item.lessonId === row.id);
          const counts = attendanceTotals(records);
          return <tr key={row.id} data-selected={row.id === selected}><td>{thaiDate(row.date)}</td><td data-label="คาบ">{row.period}</td><td data-label="มา">{counts.present}</td>
            <td data-label="สาย">{counts.late}</td><td data-label="ลา">{counts.leave}</td><td data-label="ขาด">{counts.absent}</td><td data-label="ยังไม่เช็ก">{counts.unchecked}</td>
            <td><span className={"badge " + (row.closed ? "green" : "amber")}>{row.closed ? "เช็กครบ" : "กำลังเช็ก"}</span></td>
            <td><div className="row-controls">
              <button className="text-button" onClick={() => details.open(row.id)}>เปิดคาบ <ArrowRight size={15} /></button>
              {!room.closed && <button type="button" className="icon-button destructive-icon" disabled={busy} title="ลบคาบเรียน"
                aria-label={"ลบคาบ " + row.period + " วันที่ " + thaiDate(row.date)}
                onClick={() => setDeletion({ lesson: row, revision: room.revision, count: records.length })}>
                <Trash2 size={16} />
              </button>}
            </div></td></tr>;
        })}</tbody>
      </table></div>}
    </Panel>
  </>;
}

function AttendanceEditor({ view, lessonId, save, busy }: SaveProps & { view: ClassView; lessonId: string }) {
  const lesson = view.lessons.find(row => row.id === lessonId)!;
  const initial = new Map(view.attendance.filter(row => row.lessonId === lessonId).map(row => [row.studentId, row]));
  const [rows, setRows] = useState(() => view.students.flatMap(student => {
    const row = initial.get(student.id);
    return row ? [row] : [];
  }));
  const [editing, setEditing] = useState(!lesson.closed);
  const [editingDetails, setEditingDetails] = useState(false);
  const students = new Map(view.students.map(row => [row.id, row]));
  const counts = attendanceTotals(rows);
  const dirty = rows.some(row => row.status !== initial.get(row.studentId)?.status || row.note !== initial.get(row.studentId)?.note);
  const editable = editing && !editingDetails && !view.room.closed;
  function update(studentId: string, changes: Partial<Attendance>) {
    setRows(current => current.map(row => row.studentId === studentId ? { ...row, ...changes } : row));
  }
  function submit(close: boolean) {
    void save({ type: "saveAttendance", classId: view.room.id, revision: view.room.revision, lessonId, rows, close });
  }
  return <Panel title={"เช็กชื่อ · " + thaiDate(lesson.date) + " · คาบ " + lesson.period}
    action={!view.room.closed && <div className="actions">
      <button type="button" className="button secondary" disabled={busy || dirty}
        title={dirty ? "บันทึกผลเช็กชื่อก่อนแก้รายละเอียดคาบ" : undefined}
        onClick={() => setEditingDetails(true)}><Pencil size={16} /> แก้ไขรายละเอียดคาบ</button>
      {editable ? <button className="button secondary" onClick={() => setRows(current => current.map(row => ({ ...row, status: "present" })))}><Check size={17} /> มาทั้งห้อง</button> :
        <button className="button secondary" onClick={() => setEditing(true)}>แก้ไขผลเช็กชื่อ</button>}
    </div>}>
    {editingDetails && <ModalForm title="แก้ไขรายละเอียดคาบ"
      detail="เมื่อเปลี่ยนวันหรือคาบ ระบบจะเก็บรายชื่อและผลเช็กชื่อของคาบนี้ไว้"
      busy={busy} dismiss={() => setEditingDetails(false)} submitLabel="บันทึกรายละเอียดคาบ"
      submit={(data, reportError) => save({ type: "editLesson", classId: view.room.id, revision: view.room.revision,
        lessonId, date: str(data, "date"), period: Number(str(data, "period")) }, reportError)}>
      <div className="form-grid">
        <Field label="วันที่ของคาบ"><input name="date" type="date" required min={view.room.start} max={view.room.end} defaultValue={lesson.date} /></Field>
        <Field label="ลำดับคาบ"><input name="period" type="number" min="1" max="30" required defaultValue={lesson.period} /></Field>
      </div>
    </ModalForm>}
    <div className="status-strip">{attendanceStatuses.map(status => <span key={status} className={"badge " + status}>
      {attendanceLabels[status]} <strong>{counts[status]}</strong></span>)}</div>
    <div className="attendance-list">
      {rows.map(row => <div className="attendance-row" key={row.studentId}>
        <div className="student-cell"><span>{students.get(row.studentId)?.number}</span><strong>{students.get(row.studentId)?.name}</strong></div>
        {editable ? <div className="attendance-options" role="group" aria-label={"สถานะ " + students.get(row.studentId)?.name}>
          {attendanceStatuses.map(status => <button key={status} type="button" className={row.status === status ? status + " chosen" : ""}
            aria-pressed={row.status === status} onClick={() => update(row.studentId, { status })}>{attendanceLabels[status]}</button>)}
        </div> : <span className={"badge " + row.status}>{attendanceLabels[row.status]}</span>}
        {editable ? <input aria-label={"หมายเหตุ " + students.get(row.studentId)?.name} placeholder="หมายเหตุ" value={row.note}
          onChange={event => update(row.studentId, { note: event.target.value })} /> : <span className="muted">{row.note}</span>}
      </div>)}
    </div>
    {editable && <div className="form-actions panel-footer">
      <button className="button secondary" disabled={busy} onClick={() => submit(false)}><SaveIcon size={16} /> บันทึกระหว่างเช็ก</button>
      <button className="button primary" disabled={busy || counts.unchecked > 0} onClick={() => submit(true)}><Check size={16} /> บันทึกและปิดคาบ</button>
    </div>}
  </Panel>;
}
