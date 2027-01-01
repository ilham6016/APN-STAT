"use client";

import { useId, useRef, useState } from "react";
import { ArrowRight, CalendarCheck, CalendarX2, ClipboardCheck, ClipboardList, Clock3, Download, GraduationCap, ListChecks, LockKeyhole, Plus, Trash2, TrendingDown, X } from "lucide-react";
import {
  attendanceLabels, attendanceRate, attendanceStatuses, attendanceTotals, calculateGrades, scoreItemType, submissionLabels,
  submissionStatus, thaiDate, type ClassView, type Student,
} from "@/lib/classroom";
import { Empty, Field, ModalForm, Panel, type SaveProps } from "./ui";
import { Gradebook } from "./gradebook";
import { BonusSelect } from "./bonus-select";

const gradeSections = [["book", "สมุดคะแนน"], ["summary", "สรุปเกรด"], ["rules", "เกณฑ์ตัดเกรด"]] as const;

export function GradesPage({ view, save, busy, openStudent, today }: SaveProps & {
  view: ClassView; openStudent: (id: string) => void; today: string;
}) {
  const [section, select] = useState<typeof gradeSections[number][0]>("book");
  return <>
    <div className="segmented" aria-label="เมนูคะแนนและเกรด">{gradeSections.map(([id, label]) =>
      <button key={id} type="button" aria-pressed={section === id} onClick={() => select(id)}>{label}</button>)}</div>
    <div className="section-stack" hidden={section !== "book"}><Gradebook {...{ view, save, busy, openStudent, today }} /></div>
    {section === "summary" && <GradeSummary {...{ view, save, busy, openStudent }} />}
    {section === "rules" && <GradeSettings key={view.room.revision} view={view} save={save} busy={busy} />}
  </>;
}

function GradeSummary({ view, save, busy, openStudent }: SaveProps & {
  view: ClassView; openStudent: (id: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const closing = !view.room.closed;
  const report = calculateGrades(view);
  const incomplete = report.students.filter(row => row.score === null).length;
  return <>
    {confirming && <ModalForm title={closing ? "ยืนยันปิดภาคเรียน" : "ยืนยันเปิดชั้นเรียนอีกครั้ง"}
      detail={closing ? "ระบบจะเก็บผลภาคเรียนนี้ไว้ และชั้นเรียนจะเปลี่ยนเป็นโหมดอ่านอย่างเดียวจนกว่าจะเปิดอีกครั้ง"
        : "หลังเปิดชั้นเรียนอีกครั้ง จะสามารถแก้ไขผลการเรียนและข้อมูลชั้นเรียนได้"}
      busy={busy} dismiss={() => setConfirming(false)} submitLabel={closing ? "ยืนยันปิดภาคเรียน" : "ยืนยันเปิดชั้นเรียน"}
      submit={(_data, reportError) => save({ type: "setClassClosed", classId: view.room.id,
        revision: view.room.revision, closed: closing }, reportError)} />}
    <Panel title="สรุปผลการเรียน" detail={"น้ำหนักรวม " + report.weight + "% · สรุปผลได้ " + (report.students.length - incomplete) +
      "/" + report.students.length + " คน"} action={<a className="button secondary" href={"/api/classes/" + view.room.id + "/csv"}>
        <Download size={17} /> ส่งออกผลการเรียน
      </a>}>
      {report.settingsIssue && <p className="inline-error panel-toolbar" role="alert">{report.settingsIssue}</p>}
      <GradeTable report={report} openStudent={openStudent} busy={busy} setBonus={view.room.closed ? undefined :
        (studentId, points) => save({ type: "setBonus", classId: view.room.id, revision: view.room.revision, studentId, points })} />
      <div className="panel-footer form-actions">
        {incomplete > 0 && <span className="muted">ตรวจคะแนนที่ขาดตามรายการในตารางก่อนปิดภาคเรียน</span>}
        <button className="button secondary" disabled={busy || (!view.room.closed &&
          Boolean(incomplete || report.settingsIssue || !report.students.length))} onClick={() => setConfirming(true)}>
          <LockKeyhole size={16} /> {view.room.closed ? "เปิดชั้นเรียนอีกครั้ง" : "ปิดภาคเรียน"}</button>
      </div>
    </Panel>
  </>;
}

function GradeTable({ report, openStudent, busy, setBonus }: {
  busy: boolean; setBonus?: (studentId: string, points: number) => Promise<boolean>;
  report: ReturnType<typeof calculateGrades>; openStudent: (id: string) => void;
}) {
  return !report.students.length ? <Empty>ยังไม่มีนักเรียนสำหรับสรุปคะแนน</Empty> : <div className="table-wrap"><table className="records summary-table">
    <thead><tr><th>เลขที่</th><th>นักเรียน</th>{report.students[0].categories.map(row => <th key={row.id}>{row.name}</th>)}
      <th>คะแนนเดิม / 100</th><th>คะแนนช่วย / 5</th><th>คะแนนรวม / 105</th><th>เกรด</th><th>รายการที่ต้องแก้</th></tr></thead>
    <tbody>{report.students.map(row => <tr key={row.student.id}>
      <td data-label="เลขที่">{row.student.number}</td>
      <td><button className="text-button" onClick={() => openStudent(row.student.id)}>{row.student.name}</button><small>{row.student.code}</small></td>
      {row.categories.map(category => <td key={category.id} data-label={category.name}>
        {category.weighted?.toFixed(2) ?? "—"}
        {category.missing > 0 && <small>ได้ {category.earned}/{category.gradedMaximum} · รอ {category.missing} งาน</small>}
      </td>)}
      <td data-label="คะแนนเดิม / 100">{row.base?.toFixed(2) ?? "—"}</td>
      <td data-label="คะแนนช่วย / 5"><BonusSelect name={row.student.name} points={row.bonus} disabled={busy}
        onChange={setBonus && (points => void setBonus(row.student.id, points))} /></td>
      <td data-label="รวม / 105"><strong>{row.score?.toFixed(2) ?? "ยังสรุปไม่ได้"}</strong></td>
      <td data-label="เกรด">{row.grade ? <span className="badge green">{row.grade}</span> : "—"}</td>
      <td className="report-issues" data-label="รายการที่ต้องแก้">{row.issues.length ? row.issues.join(" · ") : "—"}</td>
    </tr>)}</tbody>
  </table></div>;
}

function GradeSettings({ view, save, busy }: SaveProps & { view: ClassView }) {
  const [categories, setCategories] = useState(view.categories);
  const [rules, setRules] = useState(view.rules.map((row, index) => ({ ...row, key: index })));
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const locked = view.room.closed;
  const hasScores = view.work.some(row => row.score !== null);
  const proposed = calculateGrades({ ...view, categories, rules });
  const current = calculateGrades(view);
  function changed() { setPreview(false); setError(""); }
  function validate() {
    if (proposed.weight !== 100) return "น้ำหนักรวมต้องเท่ากับ 100%";
    if (categories.some(row => !row.name.trim()) ||
      new Set(categories.map(row => row.name.trim())).size !== categories.length) return "กรุณาระบุชื่อหมวดคะแนนที่ไม่ซ้ำกัน";
    if (!rules.some(row => row.minimum === 0) || rules.some(row => !row.label.trim()) ||
      new Set(rules.map(row => row.minimum)).size !== rules.length ||
      new Set(rules.map(row => row.label.trim())).size !== rules.length) return "ชื่อเกรดและคะแนนขั้นต่ำต้องไม่ซ้ำ และต้องมีเกณฑ์เริ่มที่ 0";
    return "";
  }
  return <Panel title="หมวดคะแนนและเกณฑ์ตัดเกรด" detail={"น้ำหนักรวม " + proposed.weight + "%"}>
    <form className="panel-form" onSubmit={event => {
      event.preventDefault();
      const issue = validate();
      if (issue) { setError(issue); return; }
      if (hasScores && !preview) { setPreview(true); return; }
      void save({ type: "saveSettings", classId: view.room.id, revision: view.room.revision, categories, rules, confirmed: preview });
    }}>
      <div className="settings-grid">
        <section><h3>หมวดคะแนน</h3>
          {categories.map((row, index) => <div className="setting-row" key={row.id}>
            <Field label="ชื่อหมวด"><input value={row.name} disabled={locked} required onChange={event => {
              changed(); setCategories(categories.map((item, i) => i === index ? { ...item, name: event.target.value } : item));
            }} /></Field>
            <Field label="น้ำหนัก (%)"><input value={row.weight} disabled={locked} required type="number" step="0.01" min="0" max="100" onChange={event => {
              changed(); setCategories(categories.map((item, i) => i === index ? { ...item, weight: Number(event.target.value) } : item));
            }} /></Field>
            {!locked && <button type="button" className="icon-button" aria-label={"ลบหมวด " + row.name} disabled={view.assignments.some(item => item.categoryId === row.id)}
              onClick={() => { changed(); setCategories(categories.filter(item => item.id !== row.id)); }}><Trash2 size={17} /></button>}
          </div>)}
          {!locked && <button type="button" className="button secondary" onClick={() => {
            changed(); setCategories([...categories, { id: crypto.randomUUID(), classId: view.room.id, name: "", weight: 0 }]);
          }}><Plus size={16} /> เพิ่มหมวด</button>}
        </section>
        <section><h3>ระดับเกรด</h3>
          {rules.map((row, index) => <div className="setting-row" key={row.key}>
            <Field label="เกรด"><input value={row.label} disabled={locked} required onChange={event => {
              changed(); setRules(rules.map((item, i) => i === index ? { ...item, label: event.target.value } : item));
            }} /></Field>
            <Field label="คะแนนขั้นต่ำ"><input value={row.minimum} disabled={locked} required type="number" step="0.01" min="0" max="100" onChange={event => {
              changed(); setRules(rules.map((item, i) => i === index ? { ...item, minimum: Number(event.target.value) } : item));
            }} /></Field>
            {!locked && <button type="button" className="icon-button" aria-label={"ลบเกรด " + row.label}
              onClick={() => { changed(); setRules(rules.filter(item => item.key !== row.key)); }}><Trash2 size={17} /></button>}
          </div>)}
          {!locked && <button type="button" className="button secondary" onClick={() => {
            changed(); setRules([...rules, { classId: view.room.id, label: "", minimum: 0, key: Math.max(0, ...rules.map(row => row.key)) + 1 }]);
          }}><Plus size={16} /> เพิ่มระดับเกรด</button>}
        </section>
      </div>
      {error && <p className="inline-error" role="alert">{error}</p>}
      {preview && <section className="preview-box"><h3>ตรวจผลจากเกณฑ์ใหม่ก่อนบันทึก</h3>
        <div className="table-wrap"><table><thead><tr><th>นักเรียน</th><th>ผลเดิม</th><th>ผลใหม่</th></tr></thead><tbody>
          {proposed.students.map((row, index) => <tr key={row.student.id}><td>{row.student.name}</td>
            <td>{resultLabel(current.students[index])}</td><td>{resultLabel(row)}</td></tr>)}
        </tbody></table></div>
      </section>}
      {!locked && <div className="form-actions">
        <button className="button primary" disabled={busy}>{preview ? "ยืนยันบันทึกเกณฑ์" : hasScores ? "ตรวจผลจากเกณฑ์ใหม่" : "บันทึกเกณฑ์"}</button>
      </div>}
    </form>
  </Panel>;
}

function resultLabel(row: ReturnType<typeof calculateGrades>["students"][number]) {
  return row.score === null ? "ยังสรุปไม่ได้ · " + row.issues.join(" · ") : row.score.toFixed(2) + " · เกรด " + row.grade;
}

const chartPercent = new Intl.NumberFormat("th-TH", { style: "percent", maximumFractionDigits: 1 });
const attendanceChartOrder = [...attendanceStatuses.slice(1), "unchecked"] as const;

function StudentCharts({ categories, totals, totalLessons }: {
  categories: ReturnType<typeof calculateGrades>["students"][number]["categories"];
  totals: ReturnType<typeof attendanceTotals>; totalLessons: number;
}) {
  return <div className="student-charts">
    <Panel title="คะแนนแยกตามหมวด" detail="เปอร์เซ็นต์จากรายการที่ลงคะแนนแล้ว">
      {!categories.length ? <Empty>ยังไม่มีหมวดคะแนน</Empty> :
        <ul className="student-chart-list">{categories.map(category => {
          const hasScore = category.gradedMaximum > 0;
          const ratio = hasScore ? category.earned / category.gradedMaximum : 0;
          return <li key={category.id} className="student-score-row">
            <div className="student-chart-label"><strong>{category.name}</strong>
              <span>{hasScore ? chartPercent.format(ratio) : "ยังไม่มีคะแนน"}</span>
            </div>
            {hasScore && <div className="bar" aria-hidden="true"><span className="category-fill" style={{ width: ratio * 100 + "%" }} /></div>}
            <div className="student-chart-note">
              {hasScore && <span>ได้ {category.earned}/{category.gradedMaximum} คะแนน</span>}
              {category.missing > 0 && <span>รอคะแนน {category.missing} รายการ</span>}
              {category.weighted !== null && <span>ถ่วงน้ำหนัก {category.weighted.toFixed(2)} คะแนน</span>}
            </div>
          </li>;
        })}</ul>}
    </Panel>
    <Panel title="กราฟการเข้าเรียน" detail={totalLessons ? totalLessons + " คาบที่มีรายชื่อในภาคเรียนนี้" : undefined}>
      {!totalLessons ? <Empty>ยังไม่มีข้อมูลการเข้าเรียน</Empty> : <div className="student-attendance-chart">
        <div className="bar" aria-hidden="true">{attendanceChartOrder.filter(status => totals[status] > 0).map(status =>
          <span key={status} className={status} style={{ width: totals[status] / totalLessons * 100 + "%" }} />)}</div>
        <ul className="student-chart-list">{attendanceChartOrder.map(status =>
          <li key={status} className="student-chart-label">
            <span><i className={status} aria-hidden="true" />{attendanceLabels[status]}</span>
            <strong>{totals[status]} คาบ</strong>
          </li>)}</ul>
      </div>}
    </Panel>
  </div>;
}

export function StudentPage({ view, student, now, openLesson, openAssignment, openGrades, openRoster, selectStudent }: {
  view: ClassView; student: Student; now: string; openLesson: (id: string) => void; openAssignment: (id: string) => void;
  openGrades: () => void; openRoster: () => void; selectStudent: (id: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const dialogTitle = useId();
  const attendance = view.attendance.filter(row => row.studentId === student.id);
  const totals = attendanceTotals(attendance);
  const report = calculateGrades(view).students.find(row => row.student.id === student.id)!;
  const works = new Map(view.work.filter(row => row.studentId === student.id).map(row => [row.assignmentId, row]));
  const attendanceByLesson = new Map(attendance.map(row => [row.lessonId, row]));
  const activeWork = view.assignments.flatMap(item => {
    const work = works.get(item.id);
    return work?.active ? [{ item, work }] : [];
  });
  const overdue = activeWork.filter(({ item, work }) =>
    item.type !== scoreItemType && submissionStatus(work, item.due, now) === "overdue");
  const lowScores = activeWork.filter(({ item, work }) => work.score !== null && work.score * 2 < item.maximum);
  const awaiting = activeWork.filter(({ item, work }) =>
    work.score === null && (item.type === scoreItemType ? item.assigned <= now.slice(0, 10) : Boolean(work.received)));
  const attendanceIssues = view.lessons.flatMap(lesson => {
    const row = attendanceByLesson.get(lesson.id);
    return row && (row.status === "late" || row.status === "absent") ? [{ lesson, row }] : [];
  });
  const followUps = overdue.length + lowScores.length + awaiting.length + attendanceIssues.length;
  const assignedWork = activeWork.filter(({ item }) => item.type !== scoreItemType);
  const submitted = assignedWork.filter(({ work }) => work.received).length;
  const { checked, attended, label } = attendanceRate(totals);
  const openItem = (item: ClassView["assignments"][number]) => {
    dialog.current?.close();
    if (item.type === scoreItemType) openGrades();
    else openAssignment(item.id);
  };

  return <>
    <Panel title={student.name} detail={"เลขที่ " + student.number + " · รหัส " + student.code} action={
      <button className="button primary" type="button" onClick={() => dialog.current?.showModal()}>
        <ListChecks size={18} /> สิ่งที่ควรติดตาม <span className="follow-up-count">{followUps}</span>
      </button>
    }>
      <div className="panel-toolbar student-nav">
        <button className="text-button" type="button" onClick={openRoster}>กลับทะเบียนนักเรียน</button>
        <label className="inline-field">ดูนักเรียน <select value={student.id} onChange={event => selectStudent(event.target.value)}>
          {view.students.map(row => <option value={row.id} key={row.id}>{row.number} · {row.name}</option>)}
        </select></label>
      </div>
      <dl className="student-metrics">
        <div><dt><CalendarCheck size={17} /> อัตราเข้าเรียน</dt><dd>{label}
          {checked > 0 && <small>มาและสาย {attended} จาก {checked} คาบที่เช็กแล้ว</small>}</dd></div>
        <div><dt><ClipboardList size={17} /> ส่งงานแล้ว</dt><dd>{submitted}/{assignedWork.length} <small>งานที่ได้รับ</small></dd></div>
        <div><dt><GraduationCap size={17} /> คะแนนรวม / 105 · ช่วย +{report.bonus}</dt><dd>{report.score === null ? "ยังสรุปไม่ได้" : report.score.toFixed(2)}
          {report.grade && <small>เกรด {report.grade}</small>}</dd></div>
      </dl>
      {report.issues.length > 0 && <div className="panel-toolbar"><strong>สาเหตุที่ยังสรุปผลไม่ได้</strong><span>{report.issues.join(" · ")}</span></div>}
    </Panel>
    <StudentCharts categories={report.categories} totals={totals} totalLessons={attendance.length} />
    <dialog ref={dialog} className="confirm-dialog follow-up-dialog" aria-labelledby={dialogTitle}>
      <div className="follow-up-heading">
        <div><h2 id={dialogTitle}>สิ่งที่ควรติดตาม</h2><p>{student.name} · {followUps} รายการ</p></div>
        <button className="icon-button" aria-label="ปิดสิ่งที่ควรติดตาม" onClick={() => dialog.current?.close()}><X size={19} /></button>
      </div>
      {!followUps && <p>ยังไม่พบรายการที่ควรติดตามจากข้อมูลที่บันทึกไว้</p>}
      {overdue.length > 0 && <section><h3><span className="follow-up-icon peach" aria-hidden="true"><Clock3 size={17} /></span>งานเลยกำหนดส่ง · {overdue.length}</h3><ul>
        {overdue.map(({ item }) => <li key={item.id}><div><strong>{item.name}</strong><small>กำหนดส่ง {thaiDate(item.due)} เวลา {item.due.slice(11)} น.</small></div>
          <button className="text-button" onClick={() => openItem(item)}>เปิดงาน <ArrowRight size={15} /></button></li>)}
      </ul></section>}
      {attendanceIssues.length > 0 && <section><h3><span className="follow-up-icon violet" aria-hidden="true"><CalendarX2 size={17} /></span>ขาดเรียนหรือมาสาย · {attendanceIssues.length}</h3><ul>
        {attendanceIssues.map(({ lesson, row }) => <li key={lesson.id}><div>
          <strong>{thaiDate(lesson.date)} · คาบ {lesson.period}</strong><small>{attendanceLabels[row.status]}{row.note && " · " + row.note}</small>
        </div><button className="text-button" onClick={() => { dialog.current?.close(); openLesson(lesson.id); }}>
          เปิดคาบ <ArrowRight size={15} /></button></li>)}
      </ul></section>}
      {lowScores.length > 0 && <section><h3><span className="follow-up-icon absent" aria-hidden="true"><TrendingDown size={17} /></span>คะแนนต่ำกว่าครึ่งหนึ่งของคะแนนเต็ม · {lowScores.length}</h3><ul>
        {lowScores.map(({ item, work }) => <li key={item.id}><div><strong>{item.name}</strong><small>ได้ {work.score}/{item.maximum} คะแนน</small></div>
          <button className="text-button" onClick={() => openItem(item)}>{item.type === scoreItemType ? "เปิดสมุดคะแนน" : "เปิดงาน"} <ArrowRight size={15} /></button></li>)}
      </ul></section>}
      {awaiting.length > 0 && <section><h3><span className="follow-up-icon blue" aria-hidden="true"><ClipboardCheck size={17} /></span>รายการที่ครูยังไม่ได้ลงคะแนน · {awaiting.length}</h3><ul>
        {awaiting.map(({ item }) => <li key={item.id}><strong>{item.name}</strong>
          <button className="text-button" onClick={() => openItem(item)}>{item.type === scoreItemType ? "เปิดสมุดคะแนน" : "เปิดงาน"} <ArrowRight size={15} /></button></li>)}
      </ul></section>}
    </dialog>
    <Panel title="รายการงานและคะแนนรายบุคคล">
      {!works.size ? <Empty>ยังไม่มีรายการสำหรับนักเรียนคนนี้</Empty> : <div className="table-wrap"><table className="records student-work">
        <thead><tr><th>รายการ</th><th>วันที่</th><th>สถานะ</th><th>คะแนน</th><th>ข้อเสนอแนะ</th><th>รายละเอียด</th></tr></thead>
        <tbody>{view.assignments.flatMap(assignment => {
          const row = works.get(assignment.id);
          if (!row) return [];
          const scoreOnly = assignment.type === scoreItemType;
          const status = submissionStatus(row, assignment.due, now);
          return [<tr key={assignment.id}><td>{assignment.name}{!row.active && <small>ออกจากรายชื่อผู้รับงาน</small>}</td>
            <td data-label="วันที่">{thaiDate(scoreOnly ? assignment.assigned : assignment.due)}</td><td data-label="สถานะ">{scoreOnly ? <span className="badge neutral">คะแนนย่อย</span> :
              <span className={"badge " + status}>{submissionLabels[status]}</span>}</td>
            <td data-label="คะแนน">{row.score === null ? row.received || scoreOnly ? "รอคะแนน" : "—" : row.score + "/" + assignment.maximum}</td>
            <td data-label="ข้อเสนอแนะ">{row.feedback || "—"}</td>
            <td>{!scoreOnly && <button className="text-button" onClick={() => openAssignment(assignment.id)}>เปิดงาน <ArrowRight size={15} /></button>}</td></tr>];
        })}</tbody>
      </table></div>}
    </Panel>
    <Panel title="ประวัติเข้าเรียน">
      {!attendance.length ? <Empty>ยังไม่มีผลเช็กชื่อ</Empty> : <div className="table-wrap"><table className="records student-lessons">
        <thead><tr><th>วันที่</th><th>คาบ</th><th>สถานะ</th><th>หมายเหตุ</th><th>รายละเอียด</th></tr></thead>
        <tbody>{view.lessons.flatMap(lesson => {
          const row = attendanceByLesson.get(lesson.id);
          return !row ? [] : [<tr key={lesson.id}><td>{thaiDate(lesson.date)}</td><td data-label="คาบ">{lesson.period}</td>
            <td><span className={"badge " + row.status}>{attendanceLabels[row.status]}</span></td><td data-label="หมายเหตุ">{row.note || "—"}</td>
            <td><button className="text-button" onClick={() => openLesson(lesson.id)}>เปิดคาบ <ArrowRight size={15} /></button></td></tr>];
        })}</tbody>
      </table></div>}
    </Panel>
  </>;
}
