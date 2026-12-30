"use client";

import { useEffect, useId, useRef, type FormEvent, type ReactNode } from "react";
import { Inbox, LoaderCircle, Trash2 } from "lucide-react";
import type { Mutation } from "@/lib/classroom";

export type Save = (mutation: Mutation) => Promise<boolean>;
export type SaveProps = { save: Save; busy: boolean };

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

export function Panel({ title, detail, action, children }: {
  title: string; detail?: string; action?: ReactNode; children: ReactNode;
}) {
  return <section className="panel">
    <div className="panel-heading"><div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>{action}</div>
    {children}
  </section>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty"><Inbox size={26} strokeWidth={1.6} /><p>{children}</p></div>;
}

export function Submit({ busy, children }: { busy: boolean; children: ReactNode }) {
  return <button className="button primary" disabled={busy}>
    {busy && <LoaderCircle className="spin" size={16} />}{children}
  </button>;
}

export function ConfirmDeletion({ title, detail, dismiss, confirm }: {
  title: string; detail: string; dismiss: () => void; confirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const detailId = useId();

  useEffect(() => { dialog.current?.showModal(); }, []);

  return <dialog ref={dialog} aria-labelledby={titleId} aria-describedby={detailId} className="confirm-dialog"
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="delete-mark"><Trash2 size={21} /></div>
    <h2 id={titleId}>{title}</h2>
    <p id={detailId}>{detail}</p>
    <div className="form-actions">
      <button type="button" className="button secondary" onClick={dismiss} autoFocus>ยกเลิก</button>
      <button type="button" className="button danger" onClick={confirm}>ยืนยันการลบ</button>
    </div>
  </dialog>;
}

export function fields(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

export function str(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}
