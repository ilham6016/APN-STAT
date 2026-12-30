import { Settings2 } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { Dashboard } from "./dashboard";
import { dataSource, readDatabase } from "@/lib/store";
import { workspaceDashboard } from "@/lib/classroom";
import { InputError } from "@/lib/mutations";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  let data;
  try {
    const source = await dataSource();
    if (source) data = workspaceDashboard(await readDatabase(source), source);
  } catch (error) {
    return <Entry title="เปิดข้อมูลชั้นเรียนไม่สำเร็จ">
      <p role="alert">{error instanceof InputError ? error.message : "กรุณาตรวจการเชื่อมต่อ Google Sheets แล้วลองใหม่"}</p>
      <div className="actions">
        <a className="button primary" href="/settings"><Settings2 size={17} /> ตั้งค่า Google Sheets</a>
        <a className="button secondary" href="/">ลองใหม่</a>
      </div>
    </Entry>;
  }
  if (!data) redirect("/settings");
  const room = typeof query.class === "string" ? data.rooms.find(view => view.room.id === query.class) : undefined;
  const student = typeof query.student === "string" ? query.student : "";
  if ((query.class && !room) || (student && !room?.students.some(row => row.id === student))) notFound();
  return <Dashboard initial={data} initialRoom={room?.room.id} initialStudent={student} />;
}

function Entry({ title, children }: { title: string; children: React.ReactNode }) {
  return <main className="entry">
    <div className="entry-card">
      <span className="brand-mark" aria-hidden="true" />
      <h1>{title}</h1>
      {children}
    </div>
  </main>;
}
