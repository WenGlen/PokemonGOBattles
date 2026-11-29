'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MailIcon } from './Icon';

/** 我的信箱。彈窗送不出去的時候，這個是備案，所以彈窗裡一定要看得到 */
export const FEEDBACK_TO = 'glenwen.studio@gmail.com';

/** idle 可填、sending 送出中、ok 已送出、error 失敗（err 有話要說） */
type Status = 'idle' | 'sending' | 'ok' | 'error';

/**
 * 直接寄信的 mailto。
 *
 * 留著不是為了好看：mailto 在手機上幾乎都會開信箱 app，但桌機只用網頁版
 * Gmail 又沒設過預設處理程式的人，點了會完全沒反應。所以這條是備案，
 * 主要路徑是彈窗裡的表單，而信箱位址本身要能被看見、被複製。
 *
 * @param tabLabel 目前分頁的名稱
 * @param stamp 資料版本（gamemaster 的日期）
 */
function mailtoHref(tabLabel: string, stamp: string): string {
  const body = [
    '（請寫下你的建議，或遇到的問題）',
    '',
    '',
    '— 以下是自動帶上的，方便對照，不用刪 —',
    `分頁：${tabLabel}`,
    `資料版本：${stamp}`,
  ].join('\n');
  const subject = encodeURIComponent('Pokémon GO 對戰表 建議回饋');
  return `mailto:${FEEDBACK_TO}?subject=${subject}&body=${encodeURIComponent(body)}`;
}

/**
 * 建議回饋：頁尾的按鈕加上它打開的彈窗。
 *
 * 用原生 `<dialog>` 而不是自己疊一個 div：Esc 關閉、焦點鎖在彈窗裡、
 * 背景不能點、底下不會捲——這些瀏覽器本來就做好了。
 *
 * @param tabLabel 目前分頁的名稱，會跟著回饋一起寄出
 * @param stamp 資料版本，同上
 */
export default function Feedback({ tabLabel, stamp }: { tabLabel: string; stamp: string }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  /** 蜜罐：畫面上藏起來，真人不會填到。後端看到有值就當成機器人 */
  const [trap, setTrap] = useState('');
  const [copied, setCopied] = useState(false);

  // showModal() 必須對已經掛上去的 dialog 呼叫，所以開關狀態跟 DOM 分開管
  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) {
      // 要在鎖捲動之前量：鎖下去捲軸就沒了，那時候量到的是 0。
      // 這個值給 globals.css 的 padding 用，補掉捲軸消失多出來的寬度
      const sbw = window.innerWidth - document.documentElement.clientWidth;
      document.documentElement.style.setProperty('--sbw', `${sbw}px`);
      d.showModal();
      // 焦點要自己指。React 的 autoFocus 是在掛載那一刻呼叫 focus()，那時 dialog
      // 還沒開，等於沒作用；showModal() 自己會去找 autofocus 屬性，React 又不會
      // 真的把那個屬性寫進 DOM。兩邊都落空的結果是焦點停在第一個可聚焦的東西
      // ——右上角的關閉鈕，一開彈窗按 Enter 就把它關掉了
      box.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);

  /** 上次送成功過就把欄位清掉，不然會看到自己剛寄出的內容還留在那裡 */
  function show() {
    if (status === 'ok') {
      setMsg('');
      setName('');
      setEmail('');
    }
    setStatus('idle');
    setErr('');
    setCopied(false);
    setOpen(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (status === 'sending') return;
    const message = msg.trim();
    if (!message) {
      setErr('請寫一點內容再送出');
      setStatus('error');
      return;
    }
    setStatus('sending');
    setErr('');
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, message, website: trap, tab: tabLabel, stamp }),
      });
      // 端點沒上線的時候拿回來的是 404 的 HTML，解不成 JSON，當成失敗處理
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error || '送不出去，請改用下面的信箱');
      setStatus('ok');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : '送不出去，請改用下面的信箱');
      setStatus('error');
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(FEEDBACK_TO);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const href = mailtoHref(tabLabel, stamp);
  const sending = status === 'sending';

  return (
    <>
      <button type="button" className="fb-btn" onClick={show}>
        <MailIcon size={14} />建議回饋
      </button>

      <dialog className="fb" ref={dlg} onClose={() => setOpen(false)} aria-labelledby="fb-title">
        <div className="fb-head">
          <b id="fb-title">建議回饋</b>
          <button type="button" className="fb-x" onClick={() => setOpen(false)} aria-label="關閉">×</button>
        </div>

        {status === 'ok' ? (
          <div className="fb-done">
            <p className="fb-done-t">收到了，謝謝。</p>
            <p className="fb-note">
              {email ? '需要回覆的話，我會寄到你留的信箱。' : '這次沒留信箱，我沒辦法回你，但我會看。'}
            </p>
            <div className="fb-foot">
              <span className="fb-alt">
                還想補充就直接寄到 <a href={href}>{FEEDBACK_TO}</a>
              </span>
              <button type="button" className="fb-send" onClick={() => setOpen(false)}>關閉</button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit}>
            <label className="fb-row">
              <span>建議內容</span>
              <textarea
                ref={box}
                rows={6}
                maxLength={4000}
                value={msg}
                onChange={(e) => setMsg(e.target.value)}
                placeholder="算錯的地方、看不懂的欄位、想要的功能，想到什麼就寫什麼"
              />
            </label>

            <p className="fb-sep">如果希望收到回覆，請填寫以下資訊</p>

            <div className="fb-two">
              <label className="fb-row">
                <span>你的稱呼 <i>選填</i></span>
                <input
                  type="text"
                  maxLength={60}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="請填寫您的稱呼"
                />
              </label>
              <label className="fb-row">
                <span>信箱 <i>選填</i></span>
                <input
                  type="email"
                  maxLength={160}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="請填寫你的信箱"
                />
              </label>
            </div>

            {/* 蜜罐。對人是看不見的，對自動填表的程式看起來就是一個普通欄位 */}
            <input
              className="fb-trap"
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              value={trap}
              onChange={(e) => setTrap(e.target.value)}
            />

            {status === 'error' && <p className="fb-err" role="alert">{err}</p>}

            <div className="fb-foot">
              <span className="fb-alt">
                或直接寄到 <a href={href}>{FEEDBACK_TO}</a>
                <button type="button" className="fb-copy" onClick={copy}>{copied ? '已複製' : '複製'}</button>
              </span>
              <button type="submit" className="fb-send" disabled={sending}>
                {sending ? '送出中…' : '送出'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
