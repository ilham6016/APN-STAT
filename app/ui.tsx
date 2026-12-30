"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Inbox, LoaderCircle, Trash2, X } from "lucide-react";
import type { Mutation } from "@/lib/classroom";

type ReportError = (message: string) => void;
export type Save = (mutation: Mutation, reportError?: ReportError) => Promise<boolean>;
export type SaveProps = { save: Save; busy: boolean };

export function useDetailPanel(id: string | undefined, select: (id: string) => void) {
  const ref = useRef<HTMLDivElement>(null);
  function reveal() {
    const panel = ref.current;
    if (!panel) return;
    panel.focus({ preventScroll: true });
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView({ block: "start", behavior: reduced ? "instant" : "smooth" });
  }
  useEffect(reveal, [id]);
  return { ref, open: (target: string) => target === id ? reveal() : select(target) };
}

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

export function ModalForm({ title, detail, busy, dismiss, submit, submitLabel, children, wide = false }: {
  title: string; detail?: string; busy: boolean; dismiss: () => void; submitLabel: string;
  submit: (data: FormData, reportError: ReportError) => Promise<boolean>;
  children?: ReactNode; wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const titleId = useId();
  const detailId = useId();
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function close() {
    dialog.current?.close();
    dismiss();
  }

  return <dialog ref={dialog} className={"editor-modal" + (wide ? " editor-modal-wide" : "")}
    aria-labelledby={titleId} aria-describedby={detail ? detailId : undefined} onCancel={event => {
      event.preventDefault();
      if (!busy && !pending.current) close();
    }}>
    <form className="editor-modal-form" onSubmit={async event => {
      const data = fields(event);
      if (busy || pending.current) return;
      pending.current = true;
      setError("");
      try {
        if (await submit(data, setError)) close();
      } finally {
        pending.current = false;
      }
    }}>
      <header className="editor-modal-header">
        <div><h2 id={titleId}>{title}</h2>
          {detail && <p id={detailId}>{detail}</p>}
        </div>
        <button type="button" className="icon-button" aria-label="ปิดหน้าต่าง" disabled={busy} onClick={close}><X size={20} /></button>
      </header>
      {children && <div className="editor-modal-body">{children}</div>}
      <footer className="editor-modal-footer">
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="button secondary" autoFocus disabled={busy} onClick={close}>ยกเลิก</button>
          <Submit busy={busy}>{submitLabel}</Submit>
        </div>
      </footer>
    </form>
  </dialog>;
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
