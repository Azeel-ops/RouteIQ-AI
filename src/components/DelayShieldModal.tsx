import React, { useMemo, useState } from 'react';
import { Check, Copy, MessageSquareHeart, Send, ShieldAlert, X } from 'lucide-react';
import { formatArrivalClock } from '../lib/format';
import type { ActiveOrder, PredictionResult } from '../types';

interface DelayShieldModalProps {
  order: ActiveOrder;
  fromName: string;
  toName: string;
  prediction: PredictionResult;
  onClose: () => void;
}

type LangKey = 'en' | 'hi' | 'kn' | 'ta';

export const DelayShieldModal: React.FC<DelayShieldModalProps> = ({
  order,
  fromName,
  toName,
  prediction,
  onClose,
}) => {
  const [lang, setLang] = useState<LangKey>('en');
  const [copied, setCopied] = useState(false);

  const delayMin = Math.max(0, Math.round(prediction.delayVsSla));
  const safeEta = Math.ceil(prediction.p90);
  const safeClock = formatArrivalClock(safeEta);
  const suggestedCredit =
    delayMin >= 15 ? 75 : delayMin >= 8 ? 40 : delayMin >= 3 ? 25 : 0;

  const topReason = prediction.factors[0]?.label ?? 'heavy traffic';

  const message = useMemo(() => {
    const voucherEn =
      suggestedCredit > 0
        ? ` As an apology, we've added a ₹${suggestedCredit} RouteIQ credit to your next order.`
        : '';
    if (lang === 'hi') {
      return `Namaste ${order.customer} ji! Aapka order ${order.order_id} (${fromName} → ${toName}) ${topReason} ki wajah se thoda late hai. Naya expected arrival: ~${safeClock} (${safeEta} min).${
        suggestedCredit > 0 ? ` Sorry ke taur par ₹${suggestedCredit} wallet credit add kiya gaya hai.` : ''
      } Dhanyavaad! — RouteIQ`;
    }
    if (lang === 'kn') {
      return `Namaskara ${order.customer}! Nimma order ${order.order_id} (${fromName} → ${toName}) ${topReason} kaaranadinda swalpa vilambavagide. Hosa arrival samaya: ~${safeClock} (${safeEta} min).${
        suggestedCredit > 0 ? ` ₹${suggestedCredit} credit sersiddeve.` : ''
      } Dhanyavadagalu! — RouteIQ`;
    }
    if (lang === 'ta') {
      return `Vanakkam ${order.customer}! Ungal order ${order.order_id} (${fromName} → ${toName}) ${topReason} kaaranamaaga konjam thaamadham aagiradhu. Pudhiya neram: ~${safeClock} (${safeEta} min).${
        suggestedCredit > 0 ? ` ₹${suggestedCredit} credit add seidhirukkirom.` : ''
      } Nandri! — RouteIQ`;
    }
    return `Hi ${order.customer}, quick update on order ${order.order_id} (${fromName} → ${toName})! Due to ${topReason}, our AI expects delivery around ${safeClock} (~${safeEta} min).${voucherEn} Thanks for your patience — RouteIQ.`;
  }, [lang, order, fromName, toName, topReason, safeClock, safeEta, suggestedCredit]);

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignore
    }
  };

  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-3 backdrop-blur-sm sm:items-center"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-3xl border border-cyan-500/25 bg-white p-5 shadow-2xl sm:p-6 dark:bg-[#0d1326]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-slate-950 shadow">
              <MessageSquareHeart className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Smart Delay Shield
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Proactive customer update &amp; fair ₹ apology credit
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* AI Recommended Promise & Credit */}
        <div className="mb-4 grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
            <div className="text-[10px] font-medium text-slate-400">Safe Promise (P90)</div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-cyan-600 dark:text-cyan-400">
              {safeClock}
            </div>
            <div className="text-[10px] text-slate-400">~{safeEta} min total</div>
          </div>
          <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60">
            <div className="text-[10px] font-medium text-slate-400">Likely Late By</div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-rose-500">
              {delayMin > 0 ? `+${delayMin} min` : '0 min'}
            </div>
            <div className="text-[10px] text-slate-400">vs {order.sla_target_min}m SLA</div>
          </div>
          <div className="rounded-xl bg-emerald-500/10 p-3">
            <div className="text-[10px] font-medium text-emerald-600 dark:text-emerald-300">
              Fair Auto-Credit
            </div>
            <div className="mt-0.5 font-mono text-base font-extrabold text-emerald-600 dark:text-emerald-400">
              ₹{suggestedCredit}
            </div>
            <div className="text-[10px] text-emerald-600/80 dark:text-emerald-300/80">
              Keeps customer happy
            </div>
          </div>
        </div>

        {/* Language Picker (Real Indian Multi-Language UX!) */}
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Message Language
          </span>
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-white/[0.06]">
            {[
              { id: 'en' as const, label: 'English' },
              { id: 'hi' as const, label: 'Hinglish' },
              { id: 'kn' as const, label: 'Kannada' },
              { id: 'ta' as const, label: 'Tamil' },
            ].map((l) => (
              <button
                key={l.id}
                onClick={() => setLang(l.id)}
                className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                  lang === l.id
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-cyan-500 dark:text-slate-950'
                    : 'text-slate-500 dark:text-slate-300'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <textarea
          readOnly
          value={message}
          rows={4}
          className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 outline-none dark:border-white/10 dark:bg-slate-950/70 dark:text-slate-200"
        />

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button
            onClick={copyText}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/[0.06] dark:text-white"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied!' : 'Copy Message'}
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
          >
            <Send className="h-4 w-4" /> Send on WhatsApp
          </a>
        </div>

        {delayMin === 0 && (
          <div className="mt-3 flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShieldAlert className="h-3.5 w-3.5" />
            This order looks on time right now — message is ready just in case traffic spikes.
          </div>
        )}
      </div>
    </div>
  );
};
