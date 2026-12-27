"use client";

/* Shared pieces for the console's forms.
 *
 * These started inside taxonomy-form.tsx. Promotions and staff are still to come
 * and were going to need the same field, checkbox, picture and footer, so they
 * live here once instead of being copied a fourth time.
 */

import * as A from "./api";

export function slugify(s: string) {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: any }) {
  return (
    <label className="field" style={{ display: "block", marginBottom: 14 }}>
      <span style={{ display: "block", fontWeight: 700, fontSize: 12.5, marginBottom: 3 }}>{label}</span>
      {hint ? (
        <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", marginBottom: 6, whiteSpace: "normal" }}>
          {hint}
        </span>
      ) : null}
      {children}
    </label>
  );
}

export function Check({ label, hint, checked, onChange }:
  { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: 12, cursor: "pointer" }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}
        style={{ marginTop: 3, width: 16, height: 16, flex: "0 0 auto" }} />
      <span>
        <b style={{ display: "block", fontSize: 12.5 }}>{label}</b>
        <span style={{ display: "block", fontSize: 11.5, color: "var(--muted)", whiteSpace: "normal" }}>{hint}</span>
      </span>
    </label>
  );
}

/** A picture field: shows the current one, offers the library, accepts a path.
 *
 *  When a file is uploaded the stored value is the PATH, not the absolute URL the
 *  upload returns. The upload answers with the host that happened to serve it, and
 *  a banner validator that only accepts a local path or HTTPS rejects that URL
 *  outright — measured, not assumed. A path is also what lets storage move later
 *  without orphans.
 */
export function Picture({ value, assets, onChange, label = "Picture", hint, accept = "image" }:
  { value: string; assets: any[]; onChange: (v: string) => void; label?: string; hint?: string; accept?: "image" | "video" }) {
  return (
    <Field label={label} hint={hint ?? "Pick from the library, upload a file, or paste a path."}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
        {value ? <img src={A.photo(value)} alt="" style={{ width: 46, height: 46, objectFit: "cover", borderRadius: 6 }} />
              : <div style={{ width: 46, height: 46, borderRadius: 6, background: "var(--line-soft, #eee)" }} />}
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder="/uploads/…" style={{ flex: 1 }} />
        {value ? <button type="button" className="mini" onClick={() => onChange("")}>Clear</button> : null}
      </div>
      <label className="mini" style={{ display: "inline-block", cursor: "pointer", marginBottom: 8 }}>
        Upload a {accept === "video" ? "video" : "picture"}
        <input type="file" accept={accept === "video" ? "video/*" : "image/*"} style={{ display: "none" }}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              const res = await A.uploadPhoto(file);
              const url = String(res?.asset?.url || "");
              /* keep the path portion — see the note above */
              onChange(url ? (url.startsWith("http") ? new URL(url).pathname : url) : "");
            } catch (err: any) {
              window.alert(err?.message || "Upload failed.");
            }
            e.target.value = "";
          }} />
      </label>
      {assets.length ? (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxHeight: 132, overflowY: "auto" }}>
          {assets.slice(0, 24).map((a: any) => {
            const raw = a.url || a.path || "";
            if (!raw) return null;
            const path = raw.startsWith("http") ? (() => { try { return new URL(raw).pathname; } catch { return raw; } })() : raw;
            return (
              <button key={a.id || path} type="button" onClick={() => onChange(path)}
                title={a.label || a.alt || path}
                style={{ padding: 0, border: path === value ? "2px solid var(--ink, #111)" : "1px solid var(--line, #ddd)",
                  borderRadius: 6, overflow: "hidden", background: "none", cursor: "pointer", lineHeight: 0 }}>
                <img src={A.photo(raw)} alt="" style={{ width: 40, height: 40, objectFit: "cover" }} />
              </button>
            );
          })}
        </div>
      ) : (
        <span style={{ fontSize: 11.5, color: "var(--muted)" }}>
          The library is empty — upload a file above to start it.
        </span>
      )}
    </Field>
  );
}

export function Foot({ busy, editing, onClose, onSubmit, label }:
  { busy: boolean; editing: boolean; onClose: () => void; onSubmit: () => void; label: string }) {
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 18 }}>
      <button className="btn dark" style={{ flex: 1 }} disabled={busy} onClick={onSubmit}>
        {busy ? "Saving…" : editing ? "Save changes" : label}
      </button>
      <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
    </div>
  );
}

export function Pills<T extends string>({ value, options, onChange }:
  { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div style={{ display: "flex", gap: 6 }}>
      {options.map((o) => (
        <button key={o.id} type="button" className={"btn" + (value === o.id ? " dark" : "")}
          style={{ fontSize: 12, padding: "5px 12px" }} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
