"use client";

import { useState } from "react";
import { ArrowRight, ClipboardList, Link2, Plus } from "lucide-react";
import {
  type Assignment, type ClassView, type Work, scoreItemType, submissionLabels, submissionStatus, thaiDate, workTypes,
} from "@/lib/classroom";
import { Empty, Field, ModalForm, Panel, str, Submit, useDetailPanel, type SaveProps } from "./ui";

function workBadge(row: Work, assignment: Assignment, now: string) {
  const status = submissionStatus(row, assignment.due, now);
  return <span className={"badge " + status}>{submissionLabels[status]}</span>;
}

export function AssignmentsPage({ view, now, selected, select, save, busy }: SaveProps & {
  view: ClassView; now: string; selected: string; select: (id: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const assignments = view.assignments.filter(row => row.type !== scoreItemType);
  const assignment = assignments.find(row => row.id === selected);
  const details = useDetailPanel(assignment?.id, select);
  const today = now.slice(0, 10);
  const assigned = today < view.room.start ? view.room.start : today > view.room.end ? view.room.end : today;
  return <>
    <Panel title="รายการงาน" detail={assignments.length + " งานในภาคเรียน"} action={!view.room.closed &&
      <button className="button primary" disabled={busy} onClick={() => setCreating(true)}><Plus size={17} /> สร้างงาน</button>}>
      {creating && !view.room.closed && <ModalForm title="สร้างงานหรือการบ้าน" wide
        busy={busy} dismiss={() => setCreating(false)} submitLabel="บันทึกงาน"
        submit={(form, reportError) => save({
          type: "addAssignment", classId: view.room.id, revision: view.room.revision, name: str(form, "name"),
          typeName: str(form, "type") as (typeof workTypes)[number], detail: str(form, "detail"), assigned: str(form, "assigned"),
          due: str(form, "due"), categoryId: str(form, "category"), maximum: Number(str(form, "maximum")),
        }, reportError)}>
        <div className="form-grid">
          <Field label="ชื่องาน"><input name="name" required /></Field>
          <Field label="ประเภท"><select name="type">{workTypes.map(type => <option key={type}>{type}</option>)}</select></Field>
          <Field label="วันที่สั่ง"><input name="assigned" type="date" min={view.room.start} max={view.room.end} required defaultValue={assigned} /></Field>
          <Field label="กำหนดส่ง (เวลาไทย)"><input name="due" type="datetime-local" required defaultValue={assigned + "T16:00"} /></Field>
          <Field label="หมวดคะแนน"><select name="category" required>{view.categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></Field>
          <Field label="คะแนนเต็ม"><input type="number" name="maximum" min="0.01" max="100000" step="0.01" required defaultValue={10} /></Field>
        </div>
        <Field label="คำชี้แจง"><textarea rows={2} name="detail" maxLength={1000} /></Field>
      </ModalForm>}
      {!assignments.length ? <Empty>ยังไม่มีงานหรือการบ้านในชั้นเรียนนี้</Empty> : <div className="table-wrap"><table className="records assignments-table">
        <thead><tr><th>งาน</th><th>กำหนดส่ง</th><th>ส่งแล้ว</th><th>ค้างส่ง</th><th>รอตรวจ</th><th>รายละเอียด</th></tr></thead>
        <tbody>{assignments.map(item => {
          const work = view.work.filter(row => row.assignmentId === item.id && row.active);
          const submitted = work.filter(row => row.received);
          const overdue = work.filter(row => submissionStatus(row, item.due, now) === "overdue").length;
          return <tr key={item.id} data-selected={item.id === selected}>
            <td><div className="table-title"><span className="soft-icon"><ClipboardList size={17} /></span><div><strong>{item.name}</strong><small>{item.type} · {item.maximum} คะแนน</small></div></div></td>
            <td data-label="กำหนดส่ง">{thaiDate(item.due)} · {item.due.slice(11)} น.</td><td data-label="ส่งแล้ว">{submitted.length}/{work.length}</td>
            <td data-label="ค้างส่ง">{overdue ? <span className="badge overdue">{overdue} คน</span> : "—"}</td>
            <td data-label="รอตรวจ">{submitted.filter(row => row.score === null).length}</td>
            <td><button className="text-button" onClick={() => details.open(item.id)}>เปิดงาน <ArrowRight size={15} /></button></td>
          </tr>;
        })}</tbody>
      </table></div>}
    </Panel>
    {assignment && <div ref={details.ref} tabIndex={-1} className="scroll-target">
      <WorkEditor key={assignment.id + "/" + view.room.revision} {...{ view, assignment, now, save, busy }} />
    </div>}
  </>;
}

function WorkEditor({ view, assignment, now, save, busy }: SaveProps & {
  view: ClassView; assignment: Assignment; now: string;
}) {
  const [filter, setFilter] = useState("all");
  const [editingRecipients, setEditingRecipients] = useState(false);
  const [rows, setRows] = useState(() => {
    const existing = new Map(view.work.filter(row => row.assignmentId === assignment.id).map(row => [row.studentId, row]));
    return view.students.map(student => existing.get(student.id) ?? {
      assignmentId: assignment.id, studentId: student.id, active: false, received: "", score: null, link: "", feedback: "", note: "",
    });
  });
  const assignments = new Map(view.students.map(row => [row.id, row]));
  const shown = rows.filter(row => editingRecipients || (row.active && (
    filter === "all" || (filter === "overdue" && submissionStatus(row, assignment.due, now) === "overdue") ||
    (filter === "review" && row.received && row.score === null) || (filter === "graded" && row.score !== null)
  )));
  function update(id: string, changes: Partial<Work>) {
    setRows(current => current.map(row => row.studentId === id ? { ...row, ...changes } : row));
  }
  return <Panel title={assignment.name} detail={assignment.type + " · " + assignment.maximum + " คะแนนเต็ม"}
    action={!view.room.closed && <button className="button secondary" onClick={() => setEditingRecipients(!editingRecipients)}>
      {editingRecipients ? "กลับไปบันทึกงาน" : "ปรับรายชื่อผู้รับงาน"}
    </button>}>
    <form onSubmit={event => {
      event.preventDefault();
      void save({ type: "saveWork", classId: view.room.id, revision: view.room.revision, assignmentId: assignment.id, rows });
    }}>
      <div className="panel-toolbar">
        <div className="muted">กำหนดส่ง {thaiDate(assignment.due)} เวลา {assignment.due.slice(11)} น.{assignment.detail && <p>{assignment.detail}</p>}</div>
        {!editingRecipients && <label className="inline-field">แสดง <select value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="all">ผู้รับงานทั้งหมด</option><option value="overdue">ค้างส่ง</option>
          <option value="review">ส่งแล้วรอตรวจ</option><option value="graded">ตรวจแล้ว</option>
        </select></label>}
      </div>
      {shown.length ? <div className="table-wrap"><table className="records work-table">
        <thead><tr><th>นักเรียน</th>{editingRecipients ? <th>มอบหมายงาน</th> : <><th>สถานะการส่ง</th><th>เวลารับจริง (เวลาไทย)</th><th>คะแนน</th><th>รายละเอียดการตรวจ</th></>}</tr></thead>
        <tbody>{shown.map(row => {
          const student = assignments.get(row.studentId)!;
          return <tr key={row.studentId}>
            <td><strong>{student.name}</strong><small>เลขที่ {student.number}</small></td>
            {editingRecipients ? <td><label className="checkbox"><input type="checkbox" checked={row.active}
              onChange={event => update(row.studentId, { active: event.target.checked })} /> รับงานนี้</label></td> : <>
              <td>{workBadge(row, assignment, now)}<small>{row.score !== null ? "ตรวจแล้ว" : row.received ? "รอตรวจ" : "ยังไม่มีคะแนน"}</small></td>
              <td data-label="เวลารับจริง (เวลาไทย)">{view.room.closed ? row.received.replace("T", " ") || "—" : <div className="work-date">
                <input aria-label={"เวลารับงาน " + student.name} type="datetime-local" value={row.received}
                  min={assignment.assigned + "T00:00"} max={now} onChange={event => update(row.studentId, { received: event.target.value })} />
                {!row.received && <button type="button" className="text-button" onClick={() => update(row.studentId, { received: now })}>รับตอนนี้</button>}
              </div>}</td>
              <td data-label="คะแนน">{view.room.closed ? row.score ?? "—" : <input aria-label={"คะแนน " + student.name} className="score-input" type="number" min="0" max={assignment.maximum} step="0.01"
                value={row.score ?? ""} onChange={event => update(row.studentId, { score: event.target.value === "" ? null : Number(event.target.value) })} />}</td>
              <td><details><summary>ดูรายละเอียด</summary>
                <div className="work-extra">
                  {view.room.closed ? <>
                    {row.link && <a href={row.link} target="_blank" rel="noreferrer"><Link2 size={14} /> ลิงก์หลักฐาน</a>}
                    <p>{row.note}</p><p>{row.feedback}</p>
                  </> : <>
                    <Field label="ลิงก์หลักฐาน"><input type="url" value={row.link} onChange={event => update(row.studentId, { link: event.target.value })} /></Field>
                    <Field label="หมายเหตุการรับ"><input value={row.note} onChange={event => update(row.studentId, { note: event.target.value })} /></Field>
                    <Field label="ข้อเสนอแนะ"><textarea rows={2} value={row.feedback} onChange={event => update(row.studentId, { feedback: event.target.value })} /></Field>
                  </>}
                </div>
              </details></td>
            </>}
          </tr>;
        })}</tbody>
      </table></div> : <Empty>ไม่มีนักเรียนในรายการนี้</Empty>}
      {!view.room.closed && <div className="form-actions panel-footer"><Submit busy={busy}>บันทึก{editingRecipients ? "รายชื่อผู้รับงาน" : "การส่งและคะแนน"}</Submit></div>}
    </form>
  </Panel>;
}
