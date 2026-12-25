"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { track, contactEntry } from "@/lib/analytics";
import { CONTACT_PREFS, PREF_MAIL, prefProblem } from "@/lib/contact-options";
import { FormDone } from "@/components/sections/FormDone";
import { QUOTE_NOTE_EVENT } from "@/lib/unit-price";
import { QUOTE_MAX_FILES, QUOTE_MAX_TOTAL_BYTES, QUOTE_MAX_SOURCE_IMAGE_BYTES, QUOTE_CONCERNS, QUOTE_CONTRACT_STATES, formatBytes } from "@/lib/quote-check";

/**
 * 他社見積もりの無料診断のフォーム（/quote-check）。送信先は /api/quote-check（Resend 設定時のみメール送信）。
 *
 * - 必須は「お名前」「電話番号かメールアドレス」「見積書のファイルか、見積もりの内容（ご記入）」だけ
 * - 写真は、この画面の中で JPEG に描き直してから送る（長い辺 2000px まで。撮影場所などの付帯情報は描き直しで消える）。
 *   PDF はそのまま送る。合計 4MB・5件まで（lib/quote-check.ts）
 * - 送れなかったとき・準備中のときは、メールの宛先を案内する（ファイルはメールに添付してもらう。入力し直させない）
 * - GA4 には form_type「quote_check」と入口だけを送る。入力の内容・ファイルの情報は送らない
 */

type Status = "idle" | "sending" | "done" | "error" | "unconfigured" | "failed";
const HOME = "/quote-check";
const AREAS = ["葛飾区", "足立区", "江戸川区", "墨田区", "その他の東京都内", "千葉県", "埼玉県", "その他"];
const initial = { name: "", email: "", tel: "", area: AREAS[0], contract: "", message: "", pref: "", website: "" };

interface Picked {
  id: number;
  kind: "image" | "pdf";
  blob: Blob;
  preview?: string;
  label: string;
}

/** 画面に出すファイル名（長いものは途中を省く）。ファイル名はサーバーには送らない */
function shortName(name: string): string {
  return name.length > 28 ? `${name.slice(0, 16)}…${name.slice(-8)}` : name;
}

async function decode(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // 下の img で読み直す
    }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  try {
    await img.decode();
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
}

/** 描き直しの canvas が作れなかった（端末のメモリが足りないなど。iPhone の Safari には canvas のメモリの上限がある） */
class CanvasError extends Error {}

/** 写真を JPEG に描き直す。見積書の文字が読める大きさを保ちつつ、1枚 800KB 前後に収める */
async function toJpeg(file: Blob): Promise<Blob> {
  const image = await decode(file);
  // canvas は1枚を使い回し、終わったら大きさを0にしてメモリを返す（何枚も続けて描き直すため）
  const canvas = document.createElement("canvas");
  try {
    let last: Blob | null = null;
    for (const [edge, quality] of [
      [2000, 0.85],
      [1600, 0.78],
      [1280, 0.72],
    ] as const) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      const w = Math.max(1, Math.round(image.width * scale));
      const h = Math.max(1, Math.round(image.height * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new CanvasError("canvas");
      ctx.fillStyle = "#fff"; // 透明な部分（PNG）は白にする
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(image.source, 0, 0, w, h);
      last = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (!last) throw new CanvasError("encode");
      if (last.size <= 800 * 1024) break;
    }
    return last as Blob;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    image.close();
  }
}

async function prepare(file: File): Promise<{ kind: "image" | "pdf"; blob: Blob } | { error: string }> {
  let head: Uint8Array;
  try {
    head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  } catch {
    // フォルダをドロップした・クラウドにしか無いファイルで、端末が中身を読めなかった
    return { error: "このファイルは読み込めませんでした。端末に保存してから選び直してください。" };
  }
  const isPdf = head.length === 5 && String.fromCharCode(...head) === "%PDF-";
  if (isPdf) return { kind: "pdf", blob: file };
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return { error: "PDF を読み込めませんでした。写真で撮って送ってください。" };
  if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) return { error: "写真（JPEG・PNG など）か PDF を選んでください。" };
  if (file.size > QUOTE_MAX_SOURCE_IMAGE_BYTES) return { error: "写真が大きすぎます。撮り直すか、画面のスクリーンショットを送ってください。" };
  try {
    return { kind: "image", blob: await toJpeg(file) };
  } catch (e) {
    if (e instanceof CanvasError) return { error: "写真を縮める処理が、端末で動きませんでした。一度に選ぶ枚数を減らして、選び直してください。" };
    return { error: "この写真は読み込めませんでした（HEIC 形式などの場合があります）。JPEG・PNG で送るか、画面のスクリーンショットを送ってください。" };
  }
}

export function QuoteCheckForm({ fallbackEmail, tel = "", telDisplay = "", hours = "" }: { fallbackEmail: string; tel?: string; telDisplay?: string; hours?: string }) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [values, setValues] = useState(initial);
  const [concerns, setConcerns] = useState<string[]>([]);
  const [files, setFiles] = useState<Picked[]>([]);
  const [fileNotes, setFileNotes] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [dragging, setDragging] = useState(false);
  /** 受付の確認のメールを送るか（送信したあとの、サーバーの返事） */
  const [receipt, setReceipt] = useState(false);
  const nextId = useRef(1);
  const filesRef = useRef<Picked[]>([]);

  // 画面を離れるときに、見本の画像の URL を片付ける
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => () => filesRef.current.forEach((f) => f.preview && URL.revokeObjectURL(f.preview)), []);

  // 下の「単価の計算」から渡された金額と容量を、「見積もりについて」に書き込む（前に渡した分は入れ替え、お客様が書いた文は残す）
  const formRef = useRef<HTMLFormElement>(null);
  const noteRef = useRef("");
  useEffect(() => {
    const onNote = (e: Event) => {
      const note = String((e as CustomEvent<unknown>).detail ?? "");
      const before = noteRef.current;
      noteRef.current = note;
      setValues((v) => ({ ...v, message: before && v.message.includes(before) ? v.message.replace(before, () => note) : [v.message.trim(), note].filter(Boolean).join("\n\n") }));
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      formRef.current?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
      formRef.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus({ preventScroll: true });
    };
    window.addEventListener(QUOTE_NOTE_EVENT, onNote);
    return () => window.removeEventListener(QUOTE_NOTE_EVENT, onNote);
  }, []);

  // GA4：フォームに初めて触れたときに1回だけ form_start を送る（入力された内容は送らない）
  const started = useRef(false);
  const onFormFocus = () => {
    if (started.current) return;
    started.current = true;
    track("form_start", { form_type: "quote_check", ...contactEntry(HOME) });
  };

  const onChange = (k: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [k]: e.target.value }));

  const toggleConcern = (c: string) => setConcerns((list) => (list.includes(c) ? list.filter((x) => x !== c) : [...list, c]));

  const total = files.reduce((sum, f) => sum + f.blob.size, 0);

  async function addFiles(list: File[]) {
    if (!list.length) return;
    if (preparing) {
      // 準備中にドロップされたファイルは受け取らない（黙って捨てずに、そう伝える）
      setFileNotes(["前のファイルを準備しています。終わってから、もう一度選んでください。"]);
      return;
    }
    onFormFocus();
    setPreparing(true);
    const notes: string[] = [];
    const added: Picked[] = [];
    let sum = total;
    try {
      for (const file of list) {
        if (files.length + added.length >= QUOTE_MAX_FILES) {
          notes.push(`ファイルは${QUOTE_MAX_FILES}件までです。残りは選べませんでした。`);
          break;
        }
        let r: Awaited<ReturnType<typeof prepare>>;
        try {
          r = await prepare(file);
        } catch {
          r = { error: "このファイルは読み込めませんでした。" };
        }
        if ("error" in r) {
          notes.push(`${shortName(file.name)}：${r.error}`);
          continue;
        }
        if (sum + r.blob.size > QUOTE_MAX_TOTAL_BYTES) {
          notes.push(`${shortName(file.name)}：合計が${formatBytes(QUOTE_MAX_TOTAL_BYTES)}を超えるため、追加できませんでした。写真で撮って送るか、メールでお送りください。`);
          continue;
        }
        sum += r.blob.size;
        added.push({ id: nextId.current++, kind: r.kind, blob: r.blob, preview: r.kind === "image" ? URL.createObjectURL(r.blob) : undefined, label: shortName(file.name) });
      }
    } finally {
      // 途中で何が起きても、選んだ分は残し、「準備しています…」を必ず解く
      setFiles((prev) => [...prev, ...added]);
      setFileNotes(notes);
      setPreparing(false);
    }
  }

  const removeFile = (id: number) =>
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.preview) URL.revokeObjectURL(target.preview);
      return prev.filter((f) => f.id !== id);
    });

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!values.name.trim()) return setError("お名前をご記入ください。");
    if (!values.email.trim() && !values.tel.trim()) return setError("ご連絡先として、メールアドレスか電話番号のどちらかをご記入ください。");
    if (!files.length && !values.message.trim()) return setError("見積書のファイルを選ぶか、見積もりの内容（総額・容量・機器など）をご記入ください。");
    const prefError = prefProblem(values.pref, values.email.trim(), values.tel.trim());
    if (prefError) return setError(prefError);
    if (preparing) return setError("ファイルを準備しています。少し待ってから送ってください。");
    setStatus("sending");
    try {
      const fd = new FormData();
      for (const k of ["name", "tel", "email", "area", "contract", "message", "pref", "website"] as const) fd.append(k, values[k]);
      for (const c of concerns) fd.append("concerns", c);
      files.forEach((f, i) => fd.append("files", f.blob, `quote-${i + 1}.${f.kind === "pdf" ? "pdf" : "jpg"}`));
      // 入口（どのページのどこから来たか）。メールの本文にだけ書く（app/api/contact と同じ）
      const entry = contactEntry(HOME);
      fd.append("entryPage", entry.link_page);
      fd.append("entryLocation", entry.link_location);
      const res = await fetch("/api/quote-check", { method: "POST", body: fd });
      if (res.status === 503) return setStatus("unconfigured");
      if (res.status >= 500 || res.status === 429) return setStatus("failed");
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(
          data.error ??
            (res.status === 413 ? `ファイルが大きすぎます。合計${formatBytes(QUOTE_MAX_TOTAL_BYTES)}までです。` : "送信に失敗しました。時間をおいて再度お試しください。"),
        );
        setStatus("error");
        return;
      }
      const reply = (await res.json().catch(() => ({}))) as { receipt?: boolean };
      setReceipt(reply.receipt === true);
      setStatus("done");
      // GA4：送信が成功したときだけ、1回送る。ハニーポットに値があるのは自動送信なので数えない
      if (!values.website) track("generate_lead", { form_type: "quote_check", topic: "他社見積もりの無料診断", ...contactEntry(HOME) });
    } catch {
      setStatus("failed");
    }
  }

  const mailSubject = encodeURIComponent("【SOLAR SHIFT】他社見積もりの無料診断");
  const mailBody = [
    `お名前：${values.name}`,
    `メールアドレス：${values.email || "（未入力）"}`,
    `電話番号：${values.tel || "（未入力）"}`,
    `ご連絡の方法：${values.pref || "（選択なし）"}`,
    `ご住所のエリア：${values.area}`,
    `契約の状況：${values.contract || "（未選択）"}`,
    `特に見てほしい点：${concerns.length ? concerns.join("、") : "（選択なし）"}`,
    "",
    "見積もりについて：",
    values.message.trim() ? values.message.slice(0, 1500) : "（記入なし）",
    "",
    "※ 見積書の写真・PDF は、このメールに添付してください。",
  ].join("\r\n");

  if (status === "done") {
    return <FormDone kind="quote_check" byMail={values.pref === PREF_MAIL} receipt={receipt} email={fallbackEmail} tel={tel} telDisplay={telDisplay} hours={hours} />;
  }

  if (status === "unconfigured" || status === "failed") {
    const failed = status === "failed";
    return (
      <div className="rounded-3xl border-2 border-orange-200 bg-orange-50 p-6" role={failed ? "alert" : undefined}>
        <p className="text-[16px] font-bold text-navy-900">{failed ? "送信できませんでした" : "フォーム送信は現在準備中です"}</p>
        <p className="mt-2 text-base leading-[1.8] text-ink-2">
          {failed ? "申し訳ありません。" : ""}お手数ですが、下のボタンからメールでお送りください。ご入力いただいた内容は、メールの本文にそのまま入ります。
          <strong className="font-bold text-navy-900">見積書の写真・PDF は、メールに添付してください。</strong>
        </p>
        <p className="mt-4">
          <a
            href={`mailto:${fallbackEmail}?subject=${mailSubject}&body=${encodeURIComponent(mailBody)}`}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-cta px-6 py-2 text-center font-heading text-[15px] leading-[1.35] font-bold text-white shadow-pill hover:bg-cta-dark"
          >
            入力した内容をメールで送る
          </a>
        </p>
        <p className="mt-4 text-base leading-[1.9] text-ink-2">
          メール：
          <a href={`mailto:${fallbackEmail}?subject=${mailSubject}`} className="inline-flex min-h-11 items-center font-bold break-all text-navy-600 underline underline-offset-4">
            {fallbackEmail}
          </a>
          {telDisplay && (
            <>
              <br />
              お電話：
              <a href={`tel:${tel}`} className="inline-flex min-h-11 items-center font-bold text-navy-600 underline underline-offset-4">
                {telDisplay}
              </a>
            </>
          )}
        </p>
        <p className="mt-1">
          <button type="button" onClick={() => setStatus("idle")} className="min-h-11 text-[15px] font-bold text-navy-600 underline underline-offset-4">
            入力内容に戻る
          </button>
        </p>
      </div>
    );
  }

  const full = files.length >= QUOTE_MAX_FILES;

  return (
    <form ref={formRef} onSubmit={onSubmit} onFocus={onFormFocus} className="scroll-mt-24 space-y-6" noValidate>
      <p className="phrase flex items-start gap-2.5 rounded-xl bg-green-50 px-4 py-3 text-[15px] leading-[1.7] text-ink">
        <CheckIcon className="mt-[3px] h-[18px] w-[18px] shrink-0 text-green-700" />
        <span>
          <span className="font-bold text-navy-900">必要なのは3つだけです。</span>
          見積書（写真か PDF）・お名前・電話番号かメールアドレスのどちらか。
        </span>
      </p>

      <fieldset>
        <legend className="mb-1.5 flex items-center gap-2 text-[15px] font-bold text-navy-900">
          見積書の写真・PDF
          <span className="text-[13px] font-normal text-ink-2">（最大{QUOTE_MAX_FILES}件・合計{formatBytes(QUOTE_MAX_TOTAL_BYTES)}まで）</span>
        </legend>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void addFiles(Array.from(e.dataTransfer.files));
          }}
          className={`rounded-2xl border-2 border-dashed px-4 py-5 text-center transition-colors ${dragging ? "border-green-600 bg-green-50" : "border-line-2 bg-cream"}`}
        >
          <label
            className={`inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-full border-2 border-navy-900 bg-white px-6 py-2 font-heading text-[15px] font-bold text-navy-900 transition-colors hover:bg-cream has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-green-600 ${full || preparing ? "pointer-events-none opacity-50" : ""}`}
          >
            <UploadIcon className="h-5 w-5 text-orange-600" />
            {preparing ? "準備しています…" : files.length ? "ファイルを追加する" : "見積書を選ぶ・撮る"}
            <input
              type="file"
              accept="image/*,application/pdf"
              multiple
              disabled={full || preparing}
              className="sr-only"
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = "";
                void addFiles(list);
              }}
            />
          </label>
          <p className="mt-3 text-[13px] leading-[1.7] text-ink-2">
            スマートフォンでは、その場でカメラで撮ることもできます。複数ページは、ページごとに撮ってください。
            <br className="hidden sm:inline" />
            お名前・ご住所の部分は、隠して撮っても構いません。
          </p>
        </div>

        {fileNotes.length > 0 && (
          <ul role="alert" className="mt-2 space-y-1 rounded-xl border-l-8 border-orange-500 bg-orange-50 px-4 py-2.5 text-[14px] leading-[1.6] font-bold text-accent-text">
            {fileNotes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}

        {files.length > 0 && (
          <>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {files.map((f, i) => (
                <li key={f.id} className="flex items-center gap-3 rounded-xl border-2 border-line bg-white p-2">
                  {f.preview ? (
                    // 選んだ写真の見本（端末の中の画像。next/image の最適化は通さない）
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={f.preview} alt="" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-navy-50 font-en text-[13px] font-extrabold text-navy-700">
                      PDF
                    </span>
                  )}
                  <span className="min-w-0 flex-1 text-[14px] leading-[1.5]">
                    <span className="block font-bold text-navy-900">
                      {i + 1}. {f.kind === "pdf" ? "PDF" : "写真"}
                    </span>
                    <span className="block truncate text-ink-2">
                      {f.label}・{formatBytes(f.blob.size)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeFile(f.id)}
                    className="min-h-11 shrink-0 rounded-full px-3 text-[14px] font-bold text-navy-600 underline underline-offset-4 hover:text-accent-text"
                    aria-label={`${i + 1}つ目のファイル（${f.label}）を取り消す`}
                  >
                    取り消す
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-[13px] text-ink-2" aria-live="polite">
              {files.length}件・合計 {formatBytes(total)}（{formatBytes(QUOTE_MAX_TOTAL_BYTES)}まで）
            </p>
          </>
        )}
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="お名前" required>
          <input type="text" name="name" autoComplete="name" maxLength={100} value={values.name} onChange={onChange("name")} required className={inputCls} />
        </Field>
        <Field label="電話番号" hint="メールアドレスか電話番号の、どちらかをご記入ください。">
          <input type="tel" name="tel" autoComplete="tel" inputMode="tel" maxLength={20} value={values.tel} onChange={onChange("tel")} className={inputCls} />
        </Field>
        <Field label="メールアドレス">
          <input type="email" name="email" autoComplete="email" inputMode="email" maxLength={200} value={values.email} onChange={onChange("email")} className={inputCls} />
        </Field>
        <Field label="ご住所のエリア">
          <select name="area" value={values.area} onChange={onChange("area")} className={inputCls}>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="契約の状況" hint="契約や申し込みをした後でも、ご相談いただけます。">
          <select name="contract" value={values.contract} onChange={onChange("contract")} className={inputCls}>
            <option value="">選択しない</option>
            {QUOTE_CONTRACT_STATES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="ご連絡の方法・時間帯" hint="ご希望の時間に添えないこともあります。">
          <select name="pref" value={values.pref} onChange={onChange("pref")} className={inputCls}>
            <option value="">選択しない</option>
            {CONTACT_PREFS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1.5 text-[15px] font-bold text-navy-900">
          特に見てほしい点<span className="ml-2 text-[13px] font-normal text-ink-2">（任意・いくつでも）</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {QUOTE_CONCERNS.map((c) => {
            const on = concerns.includes(c);
            return (
              <label
                key={c}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 px-4 py-1.5 text-[15px] font-bold transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-green-600 ${on ? "border-green-600 bg-green-50 text-green-800" : "border-line-2 bg-white text-navy-900 hover:bg-cream"}`}
              >
                <input type="checkbox" name="concerns" value={c} checked={on} onChange={() => toggleConcern(c)} className="h-4 w-4 accent-green-700" />
                {c}
              </label>
            );
          })}
        </div>
      </fieldset>

      <Field label="見積もりについて" hint="総額・容量・メーカー・気になっている点など。見積書のファイルを送るときは、書かなくても構いません。">
        <textarea name="message" rows={4} maxLength={4000} value={values.message} onChange={onChange("message")} className={`${inputCls} h-auto py-3`} />
      </Field>

      {/* スパム対策のハニーポット（人は入力しない） */}
      <div className="hidden" aria-hidden="true">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={values.website} onChange={onChange("website")} />
        </label>
      </div>

      {error && (
        <p role="alert" className="rounded-xl border-l-8 border-orange-500 bg-orange-50 px-4 py-2.5 text-[15px] font-bold text-accent-text">
          {error}
        </p>
      )}

      <p className="text-[14px] leading-[1.8] text-ink-2">
        送っていただいた見積書は、サイトのサーバーには保存せず、担当者へのメールに添付して届けます。ご入力いただいた情報は、ご依頼への回答のためにのみ使用します。詳しくは
        <Link href="/privacy#quote-files" className="mx-1 inline-block py-1 font-bold text-navy-600 underline underline-offset-4">
          プライバシーポリシー
        </Link>
        をご確認ください。
      </p>

      <button
        type="submit"
        disabled={status === "sending" || preparing}
        className="inline-flex h-14 min-h-14 w-full items-center justify-center rounded-full bg-cta px-10 font-heading text-[17px] font-bold text-white shadow-pill transition-transform duration-200 hover:-translate-y-0.5 hover:bg-cta-dark disabled:opacity-60 sm:w-auto"
      >
        {status === "sending" ? "送信中…" : "無料で診断を依頼する"}
      </button>
    </form>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="9" fill="currentColor" opacity="0.14" />
      <path d="m6 10.2 2.6 2.6L14 7.4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function UploadIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 15V4m0 0-4 4m4-4 4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

const inputCls = "h-12 w-full rounded-xl border-2 border-line-2 bg-white px-3 text-[16px] text-ink focus:border-green-600";

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center gap-2 text-[15px] font-bold text-navy-900">
        {label}
        {required && <span className="rounded-full bg-cta px-2 py-[1px] text-[11px] font-bold text-white">必須</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-[13px] leading-[1.6] text-ink-2">{hint}</span>}
    </label>
  );
}
