"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine, ArrowRight, ArrowUpRight, CalendarCheck, CalendarDays, ChartNoAxesColumnIncreasing,
  ChevronDown, ClipboardList, Clock3, GraduationCap, LayoutGrid, Plus, RefreshCw, Settings, SlidersHorizontal, Users,
} from "lucide-react";
import {
  attendanceLabels, attendanceStatuses, attendanceTotals, bangkokNow, enrolledAt, scoreItemType, submissionStatus, thaiDate,
  type ClassView, type DashboardData, type Mutation,
} from "@/lib/classroom";
import { refreshClassroom, saveClassroom } from "./actions";
import { AttendancePage } from "./attendance";
import { AssignmentsPage } from "./assignments";
import { GradesPage, StudentPage } from "./reports";
import { CreateClass, Roster } from "./roster";
import { Empty, Panel } from "./ui";

const navigation = [
  { page: "overview", label: "ภาพรวม", short: "ภาพรวม", icon: LayoutGrid },
  { page: "roster", label: "ทะเบียนนักเรียน", short: "นักเรียน", icon: Users },
  { page: "attendance", label: "เช็กชื่อ", short: "เช็กชื่อ", icon: CalendarCheck },
  { page: "assignments", label: "งานและการบ้าน", short: "งาน", icon: ClipboardList },
  { page: "grades", label: "คะแนนและเกรด", short: "คะแนน", icon: GraduationCap },
] as const;
type Page = (typeof navigation)[number]["page"] | "create" | "student";

export function Dashboard({ initial, initialRoom, initialStudent }: {
  initial: DashboardData; initialRoom?: string; initialStudent: string;
}) {
  const defaultView = initial.rooms.find(view => view.room.id === initialRoom) ??
    initial.rooms.find(view => !view.room.closed) ?? initial.rooms[0];
  const [data, setData] = useState(initial);
  const [roomId, setRoomId] = useState(defaultView?.room.id ?? "");
  const [year, setYear] = useState(String(defaultView?.room.year ?? ""));
  const [term, setTerm] = useState(String(defaultView?.room.term ?? ""));
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState<Page>(initialStudent ? "student" : "overview");
  const [studentId, setStudentId] = useState(initialStudent);
  const [lessonId, setLessonId] = useState("");
  const [assignmentId, setAssignmentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [now, setNow] = useState(initial.now);
  const previousRequest = useRef<{ signature: string; id: string } | null>(null);
  const saving = useRef(false);
  const roomOptions = data.rooms.filter(view => (!year || view.room.year === Number(year)) && (!term || view.room.term === Number(term)));
  const view = roomOptions.find(item => item.room.id === roomId) ?? roomOptions[0];
  const student = view?.students.find(row => row.id === studentId);
  const years = Array.from(new Set(data.rooms.map(row => row.room.year))).sort((a, b) => b - a);
  const header = page === "create" ? "เปิดชั้นเรียนใหม่" : page === "student" ? "ผลรายบุคคล" : page === "overview" ? "ภาพรวมชั้นเรียน" :
    navigation.find(row => row.page === page)?.label ?? "ชั้นเรียนของฉัน";

  useEffect(() => {
    const timer = window.setInterval(() => setNow(bangkokNow()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!feedback || feedback.error) return;
    const timer = window.setTimeout(() => setFeedback(null), 3200);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  function navigate(target: Page) {
    setPage(target);
    setFeedback(null);
    window.scrollTo({ top: 0 });
  }
  function openStudent(id: string) { setStudentId(id); navigate("student"); }
  function openLesson(id: string) { setLessonId(id); navigate("attendance"); }
  function openAssignment(id: string) { setAssignmentId(id); navigate("assignments"); }
  function selectRoom(id: string) {
    setRoomId(id); setLessonId(""); setAssignmentId(""); setStudentId(""); navigate("overview");
  }

  async function save(mutation: Mutation, reportError?: (message: string) => void) {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setFeedback(null);
    const signature = JSON.stringify(mutation);
    if (previousRequest.current?.signature !== signature) previousRequest.current = { signature, id: crypto.randomUUID() };
    const id = previousRequest.current.id;
    try {
      const result = await saveClassroom(mutation, id, data.source);
      if ("error" in result) {
        if (reportError) reportError(result.error);
        else setFeedback({ text: result.error, error: true });
        return false;
      }
      previousRequest.current = null;
      setData(result.data);
      setNow(result.data.now);
      if (mutation.type === "createClass") {
        setYear(String(mutation.year)); setTerm(String(mutation.term)); selectRoom(id);
      }
      if (mutation.type === "openLesson") {
        const lesson = result.data.rooms.find(row => row.room.id === mutation.classId)?.lessons
          .find(row => row.date === mutation.date && row.period === mutation.period);
        if (lesson) setLessonId(lesson.id);
      }
      if (mutation.type === "deleteLesson") {
        setLessonId(current => current === mutation.lessonId ? "" : current);
      }
      if (mutation.type === "addAssignment") {
        const created = result.data.rooms.find(row => row.room.id === mutation.classId)?.assignments
          .find(row => !view?.assignments.some(item => item.id === row.id));
        if (created) setAssignmentId(created.id);
      }
      setFeedback({ text: "บันทึกข้อมูลแล้ว", error: false });
      return true;
    } catch {
      const text = "การเชื่อมต่อขัดข้อง ข้อมูลที่กรอกยังอยู่ กดบันทึกอีกครั้งได้";
      if (reportError) reportError(text);
      else setFeedback({ text, error: true });
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function refresh() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const result = await refreshClassroom();
      if ("error" in result) setFeedback({ text: result.error, error: true });
      else {
        if (result.data.source !== data.source) {
          window.location.assign("/");
          return;
        }
        setData(result.data);
        setNow(result.data.now);
        setFeedback({ text: "โหลดข้อมูลล่าสุดแล้ว", error: false });
      }
    } catch {
      setFeedback({ text: "โหลดข้อมูลไม่สำเร็จ กรุณาลองอีกครั้ง", error: true });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <div className="app-shell">
    <a href="#content" className="skip-link">ข้ามไปยังเนื้อหา</a>
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark" aria-hidden="true" />
        <strong>สมุดชั้นเรียน</strong>{data.source === "demo" && <small>ทดลอง</small>}
      </div>
      <div className="class-selector">
        <label htmlFor="room-select">ชั้นเรียนของฉัน</label>
        <div className="class-select-control">
          <span className="class-glyph"><GraduationCap size={19} /></span>
          <select id="room-select" value={view?.room.id ?? ""} onChange={event => selectRoom(event.target.value)}>
            {!roomOptions.length && <option value="">ยังไม่มีชั้นเรียน</option>}
            {roomOptions.map(({ room }) => <option value={room.id} key={room.id}>{room.name} · {room.room}{room.closed ? " · ปิดแล้ว" : ""}</option>)}
          </select>
          <ChevronDown size={15} className="select-chevron" />
        </div>
        <button type="button" aria-label="เลือกปีการศึกษาและภาคเรียน" className="icon-button filter-toggle"
          aria-expanded={showFilters} aria-controls="term-filters" onClick={() => setShowFilters(!showFilters)}>
          <SlidersHorizontal size={19} />
        </button>
        <div id="term-filters" className="term-filters">
          <select aria-label="ปีการศึกษา" value={year} onChange={event => { setYear(event.target.value); selectRoom(""); }}>
            <option value="">ทุกปี</option>{years.map(value => <option key={value}>{value}</option>)}
          </select>
          <select aria-label="ภาคเรียน" value={term} onChange={event => { setTerm(event.target.value); selectRoom(""); }}>
            <option value="">ทุกเทอม</option>{[1, 2, 3].map(value => <option value={value} key={value}>เทอม {value}</option>)}
          </select>
        </div>
      </div>
      <nav className="navigation" aria-label="เมนูชั้นเรียน">
        {navigation.map(({ page: target, label, short, icon: Icon }) => <button key={target} type="button" aria-label={label}
          onClick={() => {
            if (target !== page) { setAssignmentId(""); setLessonId(""); }
            navigate(target);
          }} disabled={!view}
          aria-current={(page === "student" ? "roster" : page) === target ? "page" : undefined}><Icon size={20} /><span className="nav-full">{label}</span>
          <span className="nav-short" aria-hidden="true">{short}</span></button>)}
      </nav>
      <div className="sidebar-footer">
        <button className={"button new-class " + (page === "create" ? "active" : "")} aria-label="เพิ่มชั้นเรียน" title="เพิ่มชั้นเรียน" onClick={() => navigate("create")}><Plus size={20} /><span>เพิ่มชั้นเรียน</span></button>
        <a className="workspace-settings" href="/settings" aria-label="ตั้งค่า Google Sheets" title="ตั้งค่า Google Sheets"><Settings size={19} /><span>ตั้งค่า Google Sheets</span></a>
      </div>
    </aside>
    <main className="main" id="content">
      <header className="topbar">
        <div className="page-title">
          <h1>{header}</h1>
          {view && page !== "overview" && page !== "create" && <p>{view.room.name} · {view.room.room}
            {view.room.closed && <span className="badge neutral">ปิดภาคเรียนแล้ว</span>}</p>}
        </div>
        <div className="header-meta"><span className="date-chip"><CalendarDays size={16} /> {thaiDate(now.slice(0, 10))}</span>
          <button className="icon-button refresh-button" disabled={busy} onClick={refresh} aria-label="โหลดข้อมูลล่าสุด" title="โหลดข้อมูลล่าสุด"><RefreshCw size={17} className={busy ? "spin" : ""} /></button>
        </div>
      </header>
      <div className="content">
        {feedback && <div className={"notice save-toast " + (feedback.error ? "notice-error" : "")} role={feedback.error ? "alert" : "status"}>
          {feedback.text}
          {feedback.error && <button className="text-button" onClick={refresh} disabled={busy}>โหลดข้อมูลล่าสุด</button>}
          <button className="icon-button toast-close" aria-label="ปิดข้อความ" onClick={() => setFeedback(null)}>×</button>
        </div>}
        <div className="motion-page" key={page + "/" + (view?.room.id ?? "")}>
        {page === "create" ? <CreateClass save={save} busy={busy} today={now.slice(0, 10)} /> : !view ?
          <Panel title="ชั้นเรียนของฉัน" action={<button className="button primary" onClick={() => navigate("create")}><Plus size={17} /> สร้างชั้นเรียน</button>}>
            <Empty>{data.rooms.length ? "ไม่มีชั้นเรียนในภาคเรียนที่เลือก" : "เริ่มต้นด้วยการสร้างชั้นเรียนของคุณ"}</Empty>
          </Panel> : <>
            {page === "overview" ? <Overview view={view} now={now} navigate={navigate} openLesson={openLesson} openAssignment={openAssignment} /> : <>
              <div className="section-stack" key={view.room.id}>
                {page === "roster" && <Roster view={view} save={save} busy={busy} today={now.slice(0, 10)} openStudent={openStudent} />}
                {page === "attendance" && <AttendancePage view={view} save={save} busy={busy} today={now.slice(0, 10)} selected={lessonId} select={setLessonId} />}
                {page === "assignments" && <AssignmentsPage view={view} save={save} busy={busy} now={now} selected={assignmentId} select={setAssignmentId} />}
                {page === "grades" && <GradesPage view={view} save={save} busy={busy} openStudent={openStudent} today={now.slice(0, 10)} />}
                {page === "student" && student && <StudentPage key={student.id} view={view} student={student} now={now}
                  openLesson={openLesson} openAssignment={openAssignment} selectStudent={openStudent}
                  openGrades={() => navigate("grades")} openRoster={() => navigate("roster")} />}
              </div>
            </>}
          </>}
        </div>
      </div>
      <footer className="main-footer">สมุดชั้นเรียน <span>·</span> เวลาในระบบเป็นเวลาไทย</footer>
    </main>
  </div>;
}

function Overview({ view, now, navigate, openLesson, openAssignment }: {
  view: ClassView; now: string; navigate: (page: Page) => void;
  openLesson: (id: string) => void; openAssignment: (id: string) => void;
}) {
  const { room, lessons, attendance, students, work } = view;
  const assignments = view.assignments.filter(row => row.type !== scoreItemType);
  const dueById = new Map(assignments.map(row => [row.id, row.due]));
  const active = work.filter(row => row.active && dueById.has(row.assignmentId));
  const received = active.filter(row => row.received).length;
  const submittedPercent = active.length ? Math.round(received / active.length * 100) : 0;
  const overdue = active.filter(row => submissionStatus(row, dueById.get(row.assignmentId) ?? now, now) === "overdue");
  const awaiting = active.filter(row => row.received && row.score === null);
  const latest = lessons[0];
  const recent = lessons.slice(0, 5).map(lesson => ({
    lesson, rows: attendance.filter(row => row.lessonId === lesson.id),
  }));
  const counts = attendanceTotals(recent.flatMap(row => row.rows));
  const checked = counts.present + counts.late + counts.leave + counts.absent;
  const attendancePercent = checked ? Math.round((counts.present + counts.late) / checked * 100) : null;
  const stats = [
    { label: "นักเรียนปัจจุบัน", value: students.filter(row => enrolledAt(row, now.slice(0, 10))).length, unit: "คน", icon: Users, tone: "violet", target: "roster" },
    { label: "คาบที่บันทึก", value: lessons.length, unit: "คาบ", icon: CalendarCheck, tone: "mint", target: "attendance" },
    { label: "รายการค้างส่ง", value: overdue.length, unit: "รายการ", icon: Clock3, tone: "peach", target: "assignments" },
    { label: "ส่งแล้วรอตรวจ", value: awaiting.length, unit: "รายการ", icon: ClipboardList, tone: "blue", target: "assignments" },
  ] as const;
  return <div className="section-stack">
    <section className="class-banner">
      <div className="banner-detail">
        <div className="banner-meta">
          <span className={"term-badge" + (room.closed ? " closed" : "")}><i />{room.closed ? "ปิดภาคเรียนแล้ว" : "เปิดภาคเรียน"}</span>
          <span>เทอม {room.term}/{room.year}</span>
        </div>
        <h2>{room.name}</h2>
        <p><span>{room.code} · {room.room}</span><span><CalendarDays size={15} /> {thaiDate(room.start)} – {thaiDate(room.end)}</span></p>
        <div className="actions">
          {room.closed ? <button className="button banner-primary" onClick={() => navigate("grades")}><ArrowDownToLine size={17} /> ดูผลภาคเรียน</button> :
            <button className="button banner-primary" onClick={() => navigate("attendance")}><CalendarCheck size={17} /> เช็กชื่อรายคาบ</button>}
          <button className="button banner-secondary" onClick={() => navigate("assignments")}>งานและการบ้าน <ArrowRight size={16} /></button>
        </div>
      </div>
    </section>
    <section className="stats" aria-label="ภาพรวมตัวเลข">
      {stats.map(({ label, value, unit, icon: Icon, tone, target }) => <button className="stat" key={label} onClick={() => navigate(target)}>
        <span className={"metric-icon " + tone}><Icon size={22} /></span><ArrowUpRight className="stat-arrow" size={17} />
        <div className="stat-label">{label}</div><strong>{value} <small>{unit}</small></strong>
      </button>)}
    </section>
    <div className="overview-grid">
      <Panel title="การเข้าเรียนล่าสุด" detail={recent.length ? "แยกตามสถานะ " + recent.length + " คาบล่าสุด" : undefined}
        action={attendancePercent === null ? <span className="section-icon"><ChartNoAxesColumnIncreasing size={20} /></span> :
          <div className="chart-kpi"><strong>{attendancePercent}%</strong><small>มาและสาย</small></div>}>
        {!recent.length ? <Empty>ยังไม่มีผลเช็กชื่อ</Empty> : <div className="attendance-chart">
          {recent.map(({ lesson, rows }) => {
            const totals = attendanceTotals(rows);
            const order = ["present", "late", "leave", "absent", "unchecked"] as const;
            return <button key={lesson.id} className="chart-row" onClick={() => openLesson(lesson.id)}
              aria-label={thaiDate(lesson.date) + " คาบ " + lesson.period + " " + order.map(status => attendanceLabels[status] + " " + totals[status]).join(" ")}>
              <span>{thaiDate(lesson.date)}<small>คาบ {lesson.period}</small></span>
              <span className="bar">{order.map(status => totals[status] > 0 && <span key={status} className={status}
                style={{ width: 100 * totals[status] / rows.length + "%" }} title={attendanceLabels[status] + " " + totals[status]} />)}</span>
              <strong>{rows.length}</strong>
            </button>;
          })}
          <div className="chart-legend">{attendanceStatuses.slice(1).map(status => <span key={status}><i className={status} />{attendanceLabels[status]}</span>)}
            <span><i className="unchecked" />ยังไม่เช็ก</span>
          </div>
        </div>}
        {latest && <div className="panel-link"><button className="text-button" onClick={() => navigate("attendance")}>ดูประวัติการเช็กชื่อ <ArrowRight size={15} /></button></div>}
      </Panel>
      <Panel title="งานที่ต้องติดตาม" detail="เรียงตามกำหนดส่ง" action={active.length ?
        <div className="chart-kpi submissions"><strong>{submittedPercent}%</strong><small>ส่งแล้ว {received}/{active.length} รายการ</small></div> :
        <span className="section-icon"><ClipboardList size={20} /></span>}>
        {active.length > 0 && <div className="bar submission-bar" aria-hidden="true"><span style={{ width: submittedPercent + "%" }} /></div>}
        {assignments.length ? <div className="task-list">{[...assignments].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4).map(item => {
          const lateCount = overdue.filter(row => row.assignmentId === item.id).length;
          const waiting = awaiting.filter(row => row.assignmentId === item.id).length;
          return <button className="task-row" key={item.id} onClick={() => openAssignment(item.id)}>
            <span className="soft-icon"><ClipboardList size={18} /></span>
            <span className="task-title"><strong>{item.name}</strong><small>{thaiDate(item.due)} · {item.due.slice(11)} น.</small></span>
            {lateCount ? <span className="badge overdue">ค้าง {lateCount}</span> :
              waiting ? <span className="badge amber">รอตรวจ {waiting}</span> : <ArrowRight size={16} />}
          </button>;
        })}</div> : <Empty>ยังไม่มีงานที่มอบหมาย</Empty>}
        <div className="panel-link"><button className="text-button" onClick={() => navigate("assignments")}>ดูงานทั้งหมด <ArrowRight size={15} /></button></div>
      </Panel>
    </div>
  </div>;
}
