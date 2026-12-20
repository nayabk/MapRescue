import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  X,
  Copy,
  Check,
  Share2,
  Printer,
  Download,
  Mail,
  MessageCircle,
  ExternalLink,
} from 'lucide-react';

export default function ShareModal({ rescue, onClose }) {
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const shareUrl = `${window.location.origin}/rescue/${encodeURIComponent(rescue.slug)}`;
  const shareTitle = `MISSING PERSON: ${rescue.person_name}${rescue.person_age ? ` (Age ${rescue.person_age})` : ''} — Join Live Search Map`;
  const shareText = [
    `URGENT — Please help search for ${rescue.person_name}${rescue.person_age ? ` (Age ${rescue.person_age})` : ''}.`,
    rescue.last_seen_location ? `Last seen: ${rescue.last_seen_location}.` : '',
    rescue.clothing_last_worn ? `Wearing: ${rescue.clothing_last_worn}.` : '',
    `View live satellite search map & mark searched areas:`,
  ]
    .filter(Boolean)
    .join(' ');

  useEffect(() => {
    QRCode.toDataURL(shareUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [shareUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback
      const input = document.getElementById('sar-share-url-input');
      input?.select();
      document.execCommand('copy');
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: shareTitle, text: shareText, url: shareUrl });
      } catch {
        // User cancelled share sheet
      }
    }
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `rescue-${rescue.slug}-qr.png`;
    a.click();
  };

  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(`${shareText} ${shareUrl}`);
  const encodedTitle = encodeURIComponent(shareTitle);

  const platforms = [
    {
      name: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodeURIComponent(shareText)}`,
      bg: 'bg-[#1877F2]/20 border-[#1877F2]/40 text-[#60a5fa] hover:bg-[#1877F2]/30',
    },
    {
      name: 'X / Twitter',
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodedUrl}`,
      bg: 'bg-slate-800 border-slate-600 text-slate-100 hover:bg-slate-700',
    },
    {
      name: 'WhatsApp',
      href: `https://wa.me/?text=${encodedText}`,
      bg: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30',
    },
    {
      name: 'Telegram',
      href: `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(shareText)}`,
      bg: 'bg-sky-500/20 border-sky-500/40 text-sky-300 hover:bg-sky-500/30',
    },
    {
      name: 'Reddit',
      href: `https://www.reddit.com/submit?url=${encodedUrl}&title=${encodedTitle}`,
      bg: 'bg-orange-500/20 border-orange-500/40 text-orange-300 hover:bg-orange-500/30',
    },
    {
      name: 'SMS / Text',
      href: `sms:?&body=${encodedText}`,
      bg: 'bg-violet-500/20 border-violet-500/40 text-violet-300 hover:bg-violet-500/30',
    },
    {
      name: 'Email',
      href: `mailto:?subject=${encodedTitle}&body=${encodedText}`,
      bg: 'bg-amber-500/20 border-amber-500/40 text-amber-300 hover:bg-amber-500/30',
    },
  ];

  const primaryPhoto = rescue.photos?.[0]?.url || '';

  return (
    <>
      <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
        <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/70 px-5 py-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-400">
                <Share2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-white">Share Rescue Operation</h2>
                <p className="text-xs text-slate-400">
                  Invite volunteers &amp; community members to {rescue.person_name}&apos;s live search map
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 bg-slate-800 p-1.5 text-slate-300 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="p-5 space-y-5 max-h-[82vh] overflow-y-auto sar-scroll">
            {/* Direct Link Box */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Direct Rescue Link (Includes Social Media Preview Card)
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="sar-share-url-input"
                  type="text"
                  readOnly
                  value={shareUrl}
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-xs text-amber-200 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400 transition shrink-0"
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied!' : 'Copy Link'}
                </button>
              </div>
            </div>

            {/* Social Media & Messaging Platforms */}
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                Share on Social Media &amp; Messaging
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {typeof navigator !== 'undefined' && navigator.share && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 px-3 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Device Share
                  </button>
                )}
                {platforms.map((p) => (
                  <a
                    key={p.name}
                    href={p.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${p.bg}`}
                  >
                    {p.name === 'Email' ? (
                      <Mail className="h-3.5 w-3.5" />
                    ) : p.name === 'SMS / Text' ? (
                      <MessageCircle className="h-3.5 w-3.5" />
                    ) : (
                      <ExternalLink className="h-3.5 w-3.5" />
                    )}
                    {p.name}
                  </a>
                ))}
              </div>
            </div>

            {/* QR Code & Printable Flyer Section */}
            <div className="flex flex-col sm:flex-row items-center gap-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              {qrDataUrl && (
                <div className="shrink-0 rounded-xl bg-white p-2 shadow-lg">
                  <img src={qrDataUrl} alt="Rescue Map QR Code" className="h-32 w-32" />
                </div>
              )}
              <div className="flex-1 text-center sm:text-left space-y-2">
                <h3 className="text-sm font-bold text-white">Command Post QR Code &amp; Flyer</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Print or display this QR code at trailheads and search staging areas so volunteers can scan with their phone camera and immediately highlight areas they search.
                </p>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadQr}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" /> Download QR PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print Flyer
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Hidden Printable Missing Person Flyer (visible only in @media print) */}
      <div id="sar-printable-flyer" className="hidden print:block">
        <div className="border-4 border-red-700 p-6 text-black">
          <div className="bg-red-700 text-white text-center py-3 mb-4">
            <h1 className="text-4xl font-black tracking-wider uppercase">MISSING PERSON</h1>
          </div>
          <div className="flex gap-6 items-start mb-4">
            {primaryPhoto && (
              <img src={primaryPhoto} alt={rescue.person_name} className="w-56 h-64 object-cover border-2 border-black" />
            )}
            <div className="flex-1 space-y-2">
              <h2 className="text-3xl font-extrabold">{rescue.person_name}</h2>
              <p className="text-base">
                <strong>Age:</strong> {rescue.person_age || 'Unknown'} | <strong>Height:</strong> {rescue.person_height || '—'} | <strong>Weight:</strong> {rescue.person_weight || '—'}
              </p>
              <p className="text-base">
                <strong>Hair/Eyes:</strong> {rescue.person_hair || '—'} / {rescue.person_eyes || '—'}
              </p>
              <p className="text-base">
                <strong>Last Seen:</strong> {rescue.last_seen_at || '—'} at {rescue.last_seen_location || '—'}
              </p>
              <p className="text-base">
                <strong>Last Wearing:</strong> {rescue.clothing_last_worn || '—'}
              </p>
              {rescue.medical_notes && (
                <p className="text-base border border-black p-2 bg-yellow-100">
                  <strong>IMPORTANT:</strong> {rescue.medical_notes}
                </p>
              )}
            </div>
          </div>
          <p className="text-sm mb-4">{rescue.description}</p>
          <div className="flex items-center justify-between border-t-2 border-black pt-4">
            <div>
              <div className="text-lg font-extrabold text-red-700">IF SEEN, CALL IMMEDIATELY:</div>
              <div className="text-xl font-bold">{rescue.emergency_contact || '911'}</div>
              <div className="text-xs mt-2">Live Volunteer Search Map: {shareUrl}</div>
            </div>
            {qrDataUrl && <img src={qrDataUrl} alt="QR" className="w-28 h-28" />}
          </div>
        </div>
      </div>
    </>
  );
}
