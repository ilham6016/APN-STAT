"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { scoreItemType, scoreKey, type Assignment, type ClassView, type ScoreEntry } from "@/lib/classroom";
import { prepareScoreCsv } from "@/lib/classroom-csv";
import { CsvImport } from "./csv-import";
import { ConfirmDeletion, Empty, Field, fields, Panel, str, Submit, type SaveProps } from "./ui";

export function Gradebook({ view, save, busy, today, openStudent }: SaveProps & {
  view: ClassView; today: string; openStudent: (id: string) => void;
}) {
  const { room, students, categories, assignments, work } = view;
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [editor, setEditor] = useState<string | null>(null);
  const [deletion, setDeletion] = useState<{ item: Assignment; revision: number } | null>(null);
  const [upload, setUpload] = useState(false);
  const [draft, setDraft] = useState<Record<string, { value: string; row: ScoreEntry }>>({});
  const [draftRevision, setDraftRevision] = useState(room.revision);
  const [error, setError] = useState("");
  const editorRef = useRef<HTMLFormElement>(null);
  const category = categories.find(row => row.id === categoryId) ?? categories[0];
  const items = assignments.filter(row => row.categoryId === category?.id)
    .sort((a, b) => a.assigned.localeCompare(b.assigned) || a.name.localeCompare(b.name, "th"));
  const records = new Map(work.filter(row => row.active).map(row => [scoreKey(row.studentId, row.assignmentId), row]));
  const byItem = new Map(assignments.map(row => [row.id, row]));
  const editedItem = editor ? byItem.get(editor) : undefined;
  const csv = "/api/classes/" + room.id + "/csv?kind=scores";
  const changes = Object.values(draft);
  const stale = changes.length > 0 && draftRevision !== room.revision;
  const assigned = today < room.start ? room.start : today > room.end ? room.end : today;
  const classFields = { classId: room.id, revision: room.revision };

  useEffect(() => {
    if (editor) editorRef.current?.scrollIntoView({ block: "nearest" });
  }, [editor]);

  function setScore(key: string, row: ScoreEntry, value: string) {
    setError("");
    if (!changes.length) setDraftRevision(room.revision);
    setDraft(current => {
      const next = { ...current };
      if (value === (row.score === null ? "" : String(row.score))) delete next[key];
      else next[key] = { row, value };
      return next;
    });
  }

  async function saveScores() {
    const rows: ScoreEntry[] = [];
    for (const { row, value } of changes) {
      const score = value === "" ? null : Number(value);
      const item = byItem.get(row.assignmentId);
      if (!item || (score !== null && (!/^\d+(?:\.\d{1,2})?$/.test(value) || score > item.maximum))) {
        setError("กรุณากรอกคะแนนตั้งแต่ 0 ถึงคะแนนเต็ม ใช้ทศนิยมได้ไม่เกินสองตำแหน่ง" + (item ? " · " + item.name : ""));
        return;
      }
      rows.push({ studentId: row.studentId, assignmentId: row.assignmentId, score });
    }
    if (rows.length && await save({ type: "saveScores", ...classFields, rows })) setDraft({});
  }

  return <>
    {deletion && <ConfirmDeletion
      title={"ลบรายการ “" + deletion.item.name + "”?"}
      detail="คะแนนของนักเรียนทุกคนในรายการนี้จะถูกลบ ระบบจะคำนวณผลการเรียนใหม่ และเรียกคืนรายการที่ลบแล้วไม่ได้"
      dismiss={() => setDeletion(null)} confirm={() => {
        setDeletion(null);
        void save({ type: "deleteScoreItem", classId: room.id, revision: deletion.revision, assignmentId: deletion.item.id });
      }}
    />}
    {upload && !room.closed && <CsvImport key={room.revision}
      title="นำเข้าคะแนนจาก CSV" detail="ใช้ไฟล์คะแนนดิบของห้องนี้ แก้คอลัมน์ score แล้วอัปโหลดกลับ ช่องว่างจะคงคะแนนเดิมไว้"
      template={csv} templateText="ดาวน์โหลดไฟล์คะแนนสำหรับกรอก" prepare={text => prepareScoreCsv(text, view)}
      describe={rows => "พร้อมอัปเดตคะแนน " + rows.length + " รายการ"}
      rowText={row => row.student + " · " + row.item + " · " + (row.previous ?? "—") + " → " + row.data.score}
      commit={rows => save({ type: "saveScores", ...classFields, rows: rows.map(row => row.data) })}
      close={() => setUpload(false)} busy={busy}
    />}
    <Panel title="สมุดคะแนนรายหมวด" detail="รวมคะแนนจากงานและรายการคะแนนย่อยในตารางเดียว"
      action={<div className="actions">
        <a className="button secondary" href={csv}><Download size={17} /> ส่งออกคะแนนดิบ</a>
        {!room.closed && <button className="button secondary" disabled={busy || changes.length > 0 || !work.some(row => row.active)}
          onClick={() => { setEditor(null); setUpload(!upload); window.scrollTo({ top: 0 }); }}><Upload size={17} /> นำเข้าคะแนน</button>}
        {!room.closed && <button className="button primary" disabled={!category || busy || changes.length > 0}
          onClick={() => { setUpload(false); setEditor(editor === "new" ? null : "new"); }}><Plus size={17} /> เพิ่มคะแนนย่อย</button>}
      </div>}>
      {categories.length > 0 && <div className="category-rail" aria-label="เลือกหมวดคะแนน">
        {categories.map(row => <button type="button" key={row.id} aria-pressed={row.id === category?.id}
          className="category-pill" onClick={() => { setCategoryId(row.id); setEditor(null); }}>{row.name}<span>{row.weight}%</span></button>)}
      </div>}
      {(editor === "new" || editedItem) && !room.closed && category && <form ref={editorRef} key={editor} className="panel-form form-divider scroll-target" onSubmit={async event => {
        const form = fields(event);
        const itemFields = { ...classFields, name: str(form, "name"), maximum: Number(str(form, "maximum")) };
        if (await save(editedItem
          ? { type: "editScoreItem", ...itemFields, assignmentId: editedItem.id }
          : { type: "addScoreItem", ...itemFields, categoryId: category.id, assigned: str(form, "date") })) setEditor(null);
      }}>
        <h3>{editedItem ? "แก้ไขรายการคะแนนย่อย" : "เพิ่มรายการคะแนนย่อยในหมวด " + category.name}</h3>
        <div className="form-grid">
          <Field label="ชื่อรายการคะแนน"><input name="name" defaultValue={editedItem?.name} placeholder="เช่น การมีส่วนร่วมครั้งที่ 1" maxLength={160} required /></Field>
          <Field label="คะแนนเต็ม"><input name="maximum" type="number" min="0.01" max="100000" step="0.01" defaultValue={editedItem?.maximum ?? 10} required /></Field>
          {!editedItem && <Field label="วันที่ประเมิน"><input name="date" type="date" min={room.start} max={room.end} defaultValue={assigned} required /></Field>}
        </div>
        <div className="form-actions"><button type="button" className="button secondary" onClick={() => setEditor(null)}>ยกเลิก</button>
          <Submit busy={busy}>{editedItem ? "บันทึกการแก้ไข" : "สร้างรายการคะแนน"}</Submit></div>
      </form>}
      {!items.length ? <Empty>
        {students.length ? "หมวดนี้ยังไม่มีรายการคะแนน กดเพิ่มคะแนนย่อยเพื่อเริ่มกรอก" : "เพิ่มนักเรียนในทะเบียนเพื่อเริ่มบันทึกคะแนน"}
      </Empty> : <div className="table-wrap gradebook-scroll" tabIndex={0} role="region" aria-label={"ตารางคะแนน " + category?.name}>
        <table className="gradebook-table">
          <thead><tr><th scope="col">นักเรียน</th>{items.map(item => <th scope="col" key={item.id}>
            {item.name}<small>{item.type === scoreItemType ? "คะแนนย่อย" : item.type} · เต็ม {item.maximum}</small>
            {!room.closed && item.type === scoreItemType && <div className="row-controls">
              <button type="button" aria-label={"แก้ไขรายการ " + item.name} title="แก้ชื่อและคะแนนเต็ม"
                className="icon-button" disabled={busy || changes.length > 0}
                onClick={() => { setUpload(false); setEditor(item.id); }}><Pencil size={16} /></button>
              <button type="button" aria-label={"ลบรายการ " + item.name} title="ลบรายการคะแนนย่อย"
                className="icon-button destructive-icon" disabled={busy || changes.length > 0}
                onClick={() => setDeletion({ item, revision: room.revision })}><Trash2 size={16} /></button>
            </div>}
          </th>)}<th scope="col">คะแนนที่กรอก</th></tr></thead>
          <tbody>{!students.length && <tr><td colSpan={items.length + 2}>ยังไม่มีนักเรียนสำหรับกรอกคะแนน</td></tr>}
          {students.map(student => {
            let earned = 0;
            let maximum = 0;
            let empty = 0;
            const cells = items.map(item => {
              const key = scoreKey(student.id, item.id);
              const row = records.get(key);
              if (!row) return <td key={key} className="muted" aria-label="ไม่ได้รับการประเมิน">—</td>;
              const value = draft[key]?.value ?? (row.score === null ? "" : String(row.score));
              const valid = /^\d+(?:\.\d{1,2})?$/.test(value) && Number(value) <= item.maximum;
              if (valid) {
                earned += Math.round(Number(value) * 100);
                maximum += Math.round(item.maximum * 100);
              } else empty++;
              return <td key={key}>{room.closed ? value || "—" :
                <input type="text" inputMode="decimal" className="gradebook-input" maxLength={10} value={value}
                  disabled={busy || stale || Boolean(editor) || upload}
                  data-dirty={Boolean(draft[key])} aria-invalid={Boolean(value && !valid)}
                  aria-label={"คะแนน " + student.name + " · " + item.name} placeholder="—"
                  onChange={event => setScore(key, row, event.target.value.trim())} />}</td>;
            });
            return <tr key={student.id}><th scope="row"><button className="text-button" onClick={() => openStudent(student.id)}>{student.name}</button>
              <small>เลขที่ {student.number} · {student.code}</small></th>
              {cells}<td><strong>{earned / 100}/{maximum / 100}</strong>
                {empty > 0 && <small>รอคะแนน {empty} รายการ</small>}</td></tr>;
          })}</tbody>
        </table>
      </div>}
      {!room.closed && <div className="panel-footer gradebook-footer">
        {error || stale ? <p className="inline-error" role="alert">{stale ? "ข้อมูลในชีตเปลี่ยนแล้ว กดคืนค่าก่อนแก้เพื่อเริ่มจากคะแนนล่าสุด" : error}</p> :
          <p className="muted">{changes.length ? changes.length + " คะแนนที่ยังไม่บันทึก" : "ช่องว่างคือรอคะแนน  ·  กรอก 0 เมื่อต้องการให้ศูนย์"}</p>}
        <div className="actions">
          {changes.length > 0 && <button className="button secondary" disabled={busy} onClick={() => { setDraft({}); setError(""); }}>คืนค่าก่อนแก้</button>}
          <button className="button primary" type="button" disabled={busy || stale || !changes.length} onClick={saveScores}>
            {busy ? "กำลังบันทึก…" : "บันทึกคะแนน"}
          </button>
        </div>
      </div>}
    </Panel>
  </>;
}
