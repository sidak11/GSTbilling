import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/authContextValue';
import './LandingPage.css';

/* Team photos: put your file paths here. Use the same size and framing for both. */
const TEAM = [
  {
    name: 'Sidak Arora',
    role: 'UI/UX, Backend & Database Developer',
    base: '/team/sidak-1.jpg',
    reveal: '/team/sidak-2.jpg',
  },
  {
    name: 'Shivam Sawlani',
    role: 'Backend & Database Developer',
    base: '/team/shivam-1.jpg',
    reveal: '/team/shivam-2.jpg',
  },
];

const FEATURES = [
  [
    '🧾 GST invoicing',
    'Tax-correct invoices',
    [
      'Automatic CGST + SGST or IGST',
      'HSN code and rate per line',
      'Sequential invoice numbers',
      'Prices read from the database',
    ],
  ],
  [
    '📦 Inventory',
    'Stock that stays in sync',
    [
      'Stock drops on every sale',
      'Overselling is blocked',
      'Low-stock alerts',
      'Full stock movement log',
    ],
  ],
  [
    '💳 Payments',
    'Know who owes what',
    [
      'Cash, UPI, Card, Bank Transfer, Cheque',
      'Part payments supported',
      'Status updates by itself',
      'Outstanding dues view',
    ],
  ],
  [
    '📊 Reports',
    'Numbers you can file',
    [
      'Monthly GST summary',
      'Top products and customers',
      'Dashboard charts',
      'Export to CSV',
    ],
  ],
  [
    '📄 PDF invoices',
    'Professional printouts',
    [
      'Business and customer GSTIN',
      'Item table with tax split',
      'Amount in words',
      'One-click download',
    ],
  ],
  [
    '🔐 Roles & security',
    'Right access for everyone',
    [
      'Admin and Staff logins',
      'JWT sessions, bcrypt passwords',
      'Role checked on the server',
      'Parameterized SQL queries',
    ],
  ],
];

const FEATURE_COLORS = ['#DCE9FB', '#FDE9C9', '#D9F2E3', '#F9DADA', '#E5DDF8', '#D3EFF2'];

const HOW_STEPS = [
  [
    '01 Products',
    'HSN, price, GST rate, stock',
    ['Add HSN code and GST slab per product', 'Set opening stock and reorder level', 'Group items by category'],
    ['Products', 'Saved', 'Notebook A4', 'Stock level', 80, 'Tax slab set', 100, '100 pcs', 'opening stock saved'],
  ],
  [
    '02 Customers',
    'With or without GSTIN',
    ['Store GSTIN and state code', 'B2C customers need no GSTIN', 'State code decides the tax type'],
    ['Customers', 'Saved', 'Mehta Enterprises', 'Details complete', 100, 'GSTIN verified', 100, 'MH · 27', 'same state, so CGST + SGST'],
  ],
  [
    '03 Invoice',
    'Tax is worked out for you',
    ['State codes compared by the server', 'Tax calculated per line item', 'Everything saved in one transaction'],
    ['Invoice', 'Calculating', 'INV/2026-27/0001', 'Items added', 100, 'Tax split', 100, '₹672.00', 'CGST + SGST applied'],
  ],
  [
    '04 Stock',
    'Updated by a trigger',
    ['Stock drops on every sale', 'Overselling is blocked', 'Each change is logged'],
    ['Inventory', 'Synced', 'Notebook A4', 'Stock after sale', 99, 'Oversell check', 100, '−1 pc', 'trigger reduced stock'],
  ],
  [
    '05 Payment',
    'Part or full payment',
    ['Cash, UPI, card or bank', 'Status becomes partial or paid', 'Dues view stays current'],
    ['Payments', 'Paid', 'INV/2026-27/0001', 'Collected', 100, 'Outstanding', 0, 'PAID', 'status set by trigger'],
  ],
  [
    '06 Reports',
    'Ready for filing',
    ['Monthly GST summary', 'Top products and customers', 'CSV export for the accountant'],
    ['Reports', 'Updated', 'This month', 'CGST share', 50, 'SGST share', 50, '₹72.00', 'tax collected this month'],
  ],
];

const MORE_DETAILS = [
  ['Wrong tax splits are easy to make by hand', 'Unpaid dues get forgotten'],
  ['Tax type is picked from state codes', 'The bill is saved in one transaction'],
  ['Stock stays current after each sale', 'Monthly GST summary for filing'],
  ['GST invoice with UPI QR at the counter', 'Stock drops automatically on every sale'],
  ['IGST applies for other-state buyers', 'Receivables ageing shows overdue dues'],
  ['Share PDF invoices by WhatsApp or email', 'Invoice discounts are supported'],
  ['GSTR-1 and GSTR-3B reports', 'HSN summary and Input Tax Credit'],
  ['Audit logs show old and new values', 'Only Admin can cancel invoices'],
  ['Sales are tracked for each staff member', 'Accepts Cash, UPI, Card, Bank Transfer, Cheque'],
];

const TECH_ROW_1 = [
  'React + Vite',
  'JavaScript',
  'HTML5',
  'CSS3',
  'Node.js',
  'Express',
  'MySQL 8',
  'mysql2',
  'JWT + bcrypt',
  'PDFKit',
  'Recharts',
  'Docker',
  'Jest',
  'Nodemailer',
];

const TECH_ROW_2 = [
  'Triggers',
  'Views',
  'Transactions',
  'Foreign keys',
  'CHECK constraints',
  'Indexes',
  'HSN codes',
  'GSTIN',
];

const KEYPAD_KEYS = [
  ['7', '7'],
  ['8', '8'],
  ['9', '9'],
  ['B', '⌫', 'o'],
  ['4', '4'],
  ['5', '5'],
  ['6', '6'],
  ['C', 'C', 'o'],
  ['1', '1'],
  ['2', '2'],
  ['3', '3'],
  ['.', '.'],
  ['0', '0'],
  ['00', '00'],
  ['-', 'Qty −', 'q'],
  ['+', 'Qty +', 'q'],
];

const makePlaceholderArt = (initials, on) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500"><rect width="400" height="500" fill="${
      on ? '#4B97E0' : '#1B2D47'
    }"/>${
      on
        ? '<g font-family="monospace" font-size="34" fill="#fff" opacity=".6"><text x="30" y="70">&lt;/&gt;</text><text x="290" y="120">{ }</text><text x="40" y="270">₹</text><text x="320" y="300">SQL</text></g>'
        : ''
    }<circle cx="200" cy="190" r="82" fill="${
      on ? '#F9B21D' : '#3a5274'
    }"/><path d="M60 500c0-130 60-200 140-200s140 70 140 200z" fill="${
      on ? '#089949' : '#2c4263'
    }"/><text x="200" y="215" text-anchor="middle" font-family="sans-serif" font-size="70" font-weight="700" fill="#fff">${initials}</text></svg>`,
  );

const formatINR = (n) =>
  '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  const authTarget = isAuthenticated ? '/dashboard' : '/login';
  const rootRef = useRef(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;

    const htmlEl = document.documentElement;
    htmlEl.classList.add('landing-html');

    const $ = (s) => root.querySelector(s);
    const $$ = (s) => root.querySelectorAll(s);

    const rafIds = new Set();
    const timeoutIds = new Set();
    const objectUrls = [];
    const resizeObservers = [];

    const trackRaf = (fn) => {
      let id;
      id = requestAnimationFrame((ts) => {
        rafIds.delete(id);
        fn(ts);
      });
      rafIds.add(id);
      return id;
    };

    // 1. Features 3D carousel
    const cf = $('#cf');
    const fi = $('#fi');
    const fp = $('#fp');
    let cur = -1;
    let nv = 0;
    let nt = null;

    const fx = () => {
      const s = $('#fs');
      if (!s || !cf || !fi || !fp) return;
      const denom = s.offsetHeight - window.innerHeight;
      const r = s.getBoundingClientRect();
      const p = denom > 0 ? Math.min(1, Math.max(0, -r.top / denom)) : 0;
      const t = p * (FEATURES.length - 1);
      const m = window.innerWidth < 700;
      cf.style.setProperty('--cw', (m ? 150 : 200) + 'px');

      $$('.fc').forEach((c, i) => {
        const d = i - t;
        const a = Math.abs(d);
        c.style.transform = `translateX(${d * (m ? 105 : 190)}px) translateZ(${-a * 120}px) rotateY(${
          -d * 32
        }deg) scale(${Math.max(0.6, 1 - a * 0.07)})`;
        c.style.opacity = Math.max(0, 1 - a * 0.22);
        c.style.zIndex = 50 - Math.round(a * 10);
      });

      const k = Math.round(t);
      if (k !== cur) {
        cur = k;
        fi.style.setProperty('--bc', FEATURE_COLORS[k]);
        const f = FEATURES[k];
        fi.innerHTML = `<div><h3>${f[0]}</h3><p style="color:var(--p);font-weight:600">${
          f[1]
        }</p><ul>${f[2].map((x) => `<li>${x}</li>`).join('')}</ul></div>`;
        fp.innerHTML = FEATURES.map((_, j) => `<i class="${j === k ? 'on' : ''}"></i>`).join('');
      }
    };

    const onCarouselClick = (e) => {
      const c = e.target.closest('.fc');
      if (!c) return;
      const s = $('#fs');
      if (!s) return;
      window.scrollTo({
        top:
          s.getBoundingClientRect().top +
          window.scrollY +
          (Number(c.dataset.i) / (FEATURES.length - 1)) * (s.offsetHeight - window.innerHeight),
        behavior: 'smooth',
      });
    };
    cf?.addEventListener('click', onCarouselClick);

    // 2. GST Calculator
    let am = '1000';
    let q = 2;
    let rt = 18;
    let st = 0;

    const tw = (el, to) => {
      if (!el) return;
      const f = +el.dataset.v || 0;
      const t0 = performance.now();
      const k0 = (el._k = (el._k || 0) + 1);
      el.dataset.v = String(to);
      const step = (n) => {
        if (el._k !== k0) return;
        const k = Math.min(1, (n - t0) / 500);
        el.textContent = formatINR(f + (to - f) * (1 - Math.pow(1 - k, 3)));
        if (k < 1) trackRaf(step);
      };
      step(t0);
    };

    const cal = () => {
      const b = (+am || 0) * q;
      const x = (b * rt) / 100;
      const h = x / 2;
      const T = b + x || 1;
      const dq = $('#dq');
      const dt = $('#dt');
      if (dq) dq.textContent = `₹${am} × ${q} unit${q > 1 ? 's' : ''} · GST ${rt}%`;
      if (dt) dt.textContent = st ? `IGST ${rt}%` : `CGST ${rt / 2}% + SGST ${rt / 2}%`;
      tw($('#da'), b + x);
      tw($('#vb'), b);
      tw($('#vc'), h);
      tw($('#vs'), h);
      tw($('#vi'), x);
      tw($('#vt'), b + x);

      const r1 = $('#r1');
      const r2 = $('#r2');
      const r3 = $('#r3');
      if (r1 && r2) r1.hidden = r2.hidden = !!st;
      if (r3) r3.hidden = !st;

      const setW = (sel, v) => {
        const el = $(sel);
        if (el) el.style.width = (v / T) * 100 + '%';
      };
      setW('#bb', b);
      setW('#bc', st ? 0 : h);
      setW('#bs', st ? 0 : h);
      setW('#bi', st ? x : 0);

      const toEl = $('#to');
      const roEl = $('#ro');
      if (toEl) toEl.textContent = st ? '📍 Madhya Pradesh' : '📍 Maharashtra';
      if (roEl) roEl.classList.toggle('x', !!st);
    };

    const cc = $('#cc');
    const onCalcClick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const d = b.dataset;
      if (d.r !== undefined) {
        rt = +d.r;
        $$('[data-r]').forEach((x) => x.classList.toggle('on', x === b));
      } else if (d.s !== undefined) {
        st = +d.s;
        $$('[data-s]').forEach((x) => x.classList.toggle('on', x === b));
      } else if (d.k) {
        const k = d.k;
        if (k === 'C') am = '0';
        else if (k === 'B') am = am.slice(0, -1) || '0';
        else if (k === '+') q = Math.min(999, q + 1);
        else if (k === '-') q = Math.max(1, q - 1);
        else if (k === '.') {
          if (!am.includes('.')) am += '.';
        } else if (!(k === '00' && am === '0')) {
          am = (am === '0' ? '' : am) + k;
        }
        if (am.length > 9) am = am.slice(0, 9);
      }
      cal();
    };
    cc?.addEventListener('click', onCalcClick);
    cal();

    // 3. How it works
    let ai = -1;
    const act = (i) => {
      if (i === ai) return;
      ai = i;
      const d = HOW_STEPS[i][3];
      const b = $('#l4');
      if (!b) return;
      $('#l1').textContent = d[0];
      $('#l2').textContent = d[1];
      $('#l3').textContent = d[2];
      $('#n1').textContent = d[3];
      $('#n2').textContent = d[5];
      $('#b1').style.width = d[4] + '%';
      $('#b2').style.width = d[6] + '%';
      b.textContent = d[7];
      $('#l5').textContent = d[8];
      b.classList.remove('pop');
      void b.offsetWidth;
      b.classList.add('pop');
    };

    const steps = () => {
      let k = 0;
      $$('.pn').forEach((p, j) => {
        const o = nv || j === 0 || p.getBoundingClientRect().top < window.innerHeight * 0.65;
        p.classList.toggle('on', o);
        if (o) k = j;
      });
      if (!nv) act(k);
    };
    steps();

    const ac = $('#ac');
    const onStepClick = (e) => {
      const p = e.target.closest('.pn');
      if (!p || e.target.closest('a')) return;
      ai = -1;
      act(+p.dataset.i);
    };
    ac?.addEventListener('click', onStepClick);

    // 4. Counters: replay every time they scroll into view
    const cn = (el) => {
      const n = +el.dataset.n;
      const t0 = performance.now();
      const k0 = (el._k = (el._k || 0) + 1);
      const step = (t) => {
        if (el._k !== k0) return;
        const k = Math.min(1, (t - t0) / 1200);
        el.textContent = String(Math.round(n * (1 - Math.pow(1 - k, 3))));
        if (k < 1) trackRaf(step);
      };
      step(t0);
    };

    const so = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          const el = e.target;
          if (e.isIntersecting) cn(el);
          else {
            el._k = (el._k || 0) + 1;
            el.textContent = '0';
          }
        }),
      { threshold: 0.4 },
    );
    $$('[data-n]').forEach((e) => so.observe(e));

    // 5. Hover spotlight
    const onPointerMove = (e) => {
      const c = e.target.closest && e.target.closest('.card, .stats div');
      if (c && root.contains(c)) {
        const r = c.getBoundingClientRect();
        c.style.setProperty('--mx', e.clientX - r.left + 'px');
        c.style.setProperty('--my', e.clientY - r.top + 'px');
      }
    };
    document.addEventListener('pointermove', onPointerMove);

    // 6. Anchor jumps: settle step panels first so the target does not drift
    const nvEnd = () => {
      nv = 0;
      htmlEl.classList.remove('nv');
      steps();
    };

    const onDocClick = (e) => {
      const a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || !root.contains(a) || a.getAttribute('href') === '#') return;
      nv = 1;
      htmlEl.classList.add('nv');
      steps();
      if (nt) clearTimeout(nt);
      nt = setTimeout(nvEnd, 900);
      timeoutIds.add(nt);
    };
    document.addEventListener('click', onDocClick);

    // 7. Nav, back to top, reveal
    const mb = $('#mb');
    const nl = $('#nl');
    const up = $('#up');

    const onMenuToggle = () => nl?.classList.toggle('open');
    const onNavListClick = (e) => {
      if (e.target.tagName === 'A') nl?.classList.remove('open');
    };
    const onBackToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

    mb?.addEventListener('click', onMenuToggle);
    nl?.addEventListener('click', onNavListClick);
    up?.addEventListener('click', onBackToTop);

    let tk = 0;
    const onScrollOrResize = () => {
      if (nv) {
        if (nt) clearTimeout(nt);
        nt = setTimeout(nvEnd, 250);
        timeoutIds.add(nt);
      }
      if (tk) return;
      tk = trackRaf(() => {
        tk = 0;
        up?.classList.toggle('show', window.scrollY > 600);
        fx();
        steps();
      });
    };

    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize);
    fx();

    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        }),
      { threshold: 0.12 },
    );
    $$('.rv').forEach((e) => io.observe(e));

    // 8. Team photo canvas reveal (HOLD=800, FADE=1000)
    const HOLD = 800;
    const FADE = 1000;
    const calm = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
    const teamCleanups = [];

    $$('.mc').forEach((el, idx) => {
      const m = TEAM[idx];
      if (!m) return;
      const box = el.querySelector('.ph');
      const img = el.querySelector('img');
      const cv = el.querySelector('canvas');
      if (!box || !img || !cv) return;
      const x = cv.getContext('2d');
      const top = new Image();
      const cover = document.createElement('canvas');
      const br = document.createElement('canvas');

      let R = 0;
      let pts = [];
      let last = null;
      let run = 0;
      let d = 1;
      let lm = 0;
      let disposed = false;

      const ini = m.name
        .split(' ')
        .map((w) => w[0])
        .join('');
      const fallbackBase = makePlaceholderArt(ini, 0);
      const fallbackReveal = makePlaceholderArt(ini, 1);

      img.onerror = () => {
        if (img.src !== fallbackBase) img.src = fallbackBase;
      };
      img.src = m.base || fallbackBase;

      top.onerror = () => {
        if (top.src !== fallbackReveal) top.src = fallbackReveal;
      };

      const size = () => {
        if (disposed) return;
        const w = box.clientWidth;
        const h = box.clientHeight;
        if (!w || !top.naturalWidth) return;
        d = Math.min(window.devicePixelRatio || 1, 2);
        cv.width = cover.width = w * d;
        cv.height = cover.height = h * d;
        R = Math.min(143, w * 0.33) * d;
        br.width = br.height = Math.ceil(R * 2);
        const b = br.getContext('2d');
        const n = br.width;
        const c = n / 2;
        const g = b.createRadialGradient(c, c, 0, c, c, R);
        g.addColorStop(0, '#fff');
        g.addColorStop(0.55, 'rgba(255,255,255,.82)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        b.fillStyle = g;
        b.fillRect(0, 0, n, n);

        const k = Math.max(cover.width / top.naturalWidth, cover.height / top.naturalHeight);
        const W = top.naturalWidth * k;
        const H = top.naturalHeight * k;
        cover.getContext('2d').drawImage(top, (cover.width - W) / 2, (cover.height - H) / 2, W, H);
      };

      top.onload = size;
      top.src = m.reveal || fallbackReveal;

      const ro = new ResizeObserver(size);
      ro.observe(box);
      resizeObservers.push(ro);

      const tick = () => {
        if (disposed) return;
        const now = performance.now();
        const c = br.width / 2;
        pts = pts.filter((q) => now - q[2] < HOLD + FADE);
        x.globalCompositeOperation = 'source-over';
        x.clearRect(0, 0, cv.width, cv.height);
        if (!pts.length) {
          run = 0;
          return;
        }
        pts.forEach((q) => {
          const a = now - q[2];
          x.globalAlpha = a < HOLD ? 1 : 1 - (a - HOLD) / FADE;
          x.drawImage(br, q[0] - c, q[1] - c);
        });
        x.globalAlpha = 1;
        x.globalCompositeOperation = 'source-in';
        x.drawImage(cover, 0, 0);
        x.globalCompositeOperation = 'source-over';
        trackRaf(tick);
      };

      const move = (e) => {
        if (calm || !R) return;
        lm = performance.now();
        const q = box.getBoundingClientRect();
        const p = [(e.clientX - q.left) * d, (e.clientY - q.top) * d];
        const f = last || p;
        const n = Math.max(
          1,
          Math.min(60, Math.ceil(Math.hypot(p[0] - f[0], p[1] - f[1]) / Math.max(R * 0.3, 1))),
        );
        for (let j = 1; j <= n; j++) {
          pts.push([f[0] + ((p[0] - f[0]) * j) / n, f[1] + ((p[1] - f[1]) * j) / n, lm]);
        }
        last = p;
        if (!run) {
          run = 1;
          trackRaf(tick);
        }
      };

      const onLeave = () => {
        last = null;
      };

      const onFileChange = (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const u = URL.createObjectURL(f);
        objectUrls.push(u);
        if (e.target.dataset.k === 'base') img.src = u;
        else {
          x.clearRect(0, 0, cv.width, cv.height);
          top.src = u;
        }
      };

      box.addEventListener('pointermove', move);
      box.addEventListener('pointerdown', move);
      box.addEventListener('pointerleave', onLeave);
      box.addEventListener('pointercancel', onLeave);
      el.addEventListener('change', onFileChange);

      teamCleanups.push(() => {
        disposed = true;
        box.removeEventListener('pointermove', move);
        box.removeEventListener('pointerdown', move);
        box.removeEventListener('pointerleave', onLeave);
        box.removeEventListener('pointercancel', onLeave);
        el.removeEventListener('change', onFileChange);
      });
    });

    // 9. Liquid-glass <dialog> for 9 cards (#about .card, #who .card)
    const gl = $('#gl');
    const cardCleanups = [];

    $$('#about .card, #who .card').forEach((c, i) => {
      c.tabIndex = 0;
      c.setAttribute('role', 'button');
      const open = () => {
        if (!gl) return;
        gl.innerHTML =
          c.innerHTML.replace('<h3>', '<h3 id="gt">') +
          `<ul>${MORE_DETAILS[i].map((t) => `<li>${t}</li>`).join('')}</ul>`;
        gl.showModal();
        htmlEl.style.overflow = 'hidden';
      };
      const onKey = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          open();
        }
      };
      c.addEventListener('click', open);
      c.addEventListener('keydown', onKey);
      cardCleanups.push(() => {
        c.removeEventListener('click', open);
        c.removeEventListener('keydown', onKey);
      });
    });

    const onDialogClick = (e) => {
      if (e.target === gl) {
        const q = gl.getBoundingClientRect();
        if (e.clientX < q.left || e.clientX > q.right || e.clientY < q.top || e.clientY > q.bottom) {
          gl.close();
        }
      }
    };
    const onDialogClose = () => {
      htmlEl.style.overflow = '';
    };
    gl?.addEventListener('click', onDialogClick);
    gl?.addEventListener('close', onDialogClose);

    return () => {
      htmlEl.classList.remove('landing-html', 'nv');
      htmlEl.style.overflow = '';
      cf?.removeEventListener('click', onCarouselClick);
      cc?.removeEventListener('click', onCalcClick);
      ac?.removeEventListener('click', onStepClick);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('click', onDocClick);
      mb?.removeEventListener('click', onMenuToggle);
      nl?.removeEventListener('click', onNavListClick);
      up?.removeEventListener('click', onBackToTop);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
      gl?.removeEventListener('click', onDialogClick);
      gl?.removeEventListener('close', onDialogClose);
      if (gl?.open) gl.close();
      so.disconnect();
      io.disconnect();
      resizeObservers.forEach((ro) => ro.disconnect());
      teamCleanups.forEach((fn) => fn());
      cardCleanups.forEach((fn) => fn());
      rafIds.forEach((id) => cancelAnimationFrame(id));
      timeoutIds.forEach((id) => clearTimeout(id));
      objectUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  return (
    <div className="landing-root" ref={rootRef}>
      <nav>
        <div className="wrap">
          <a className="logo" href="#home">
            <span className="gb">GST</span> Billing
          </a>
          <ul id="nl">
            <li><a href="#about">About</a></li>
            <li><a href="#who">Who it’s for</a></li>
            <li><a href="#features">Features</a></li>
            <li><a href="#gst">GST demo</a></li>
            <li><a href="#how">How it works</a></li>
            <li><a href="#tech">Tech</a></li>
            <li><a href="#team">Team</a></li>
            <li className="lg"><Link to={authTarget}>Login</Link></li>
          </ul>
          <Link className="btn" to={authTarget}>Login</Link>
          <button id="mb" aria-label="Menu">☰</button>
        </div>
      </nav>

      <header className="hero" id="home">
        <div className="wrap">
          <div>
            <div className="tag" style={{ color: '#7fe3a9' }}>DBMS Mini Project · 2026</div>
            <h1>Bill smarter.<br />Stay <em>GST-ready.</em></h1>
            <p>
              A web-based GST billing and inventory system that creates tax-correct invoices,
              tracks stock automatically and shows exactly what you are owed.
            </p>
            <Link className="btn" to={authTarget}>Get Started</Link>{' '}
            <a className="btn o" href="#features">See Features</a>
          </div>
          <div className="inv">
            <h4>
              <b>TAX INVOICE · INV/2026-27/0001</b>
              <span className="pill">PAID</span>
            </h4>
            <div className="r"><span>Notebook A4 × 1</span><span>₹600.00</span></div>
            <div className="r"><span>CGST (6%)</span><span>₹36.00</span></div>
            <div className="r"><span>SGST (6%)</span><span>₹36.00</span></div>
            <div className="r t"><span>Grand total</span><span>₹672.00</span></div>
          </div>
          <div className="stats">
            <div><b data-n="17">0</b><span>database tables</span></div>
            <div><b data-n="36">0</b><span>triggers (20 for audit logs)</span></div>
            <div><b data-n="9">0</b><span>database views</span></div>
            <div><b data-n="5">0</b><span>GST slabs (0–28%)</span></div>
          </div>
        </div>
      </header>

      <div className="mq">
        <div>
          ◆ GST INVOICING ◆ INVENTORY ◆ PAYMENTS ◆ REPORTS ◆ PDF INVOICES ◆ ROLE-BASED LOGIN ◆ GST INVOICING ◆ INVENTORY ◆ PAYMENTS ◆ REPORTS ◆ PDF INVOICES ◆ ROLE-BASED LOGIN ◆ GST INVOICING ◆ INVENTORY ◆ PAYMENTS ◆ REPORTS ◆ PDF INVOICES ◆ ROLE-BASED LOGIN{' '}
        </div>
      </div>

      <section id="about">
        <div className="wrap rv">
          <div className="tag">01 / What we are building</div>
          <h2>Billing that does the tax maths for you.</h2>
          <p className="lead">
            Small shops still write bills by hand or in spreadsheets, so GST gets miscalculated,
            stock goes out of sync and unpaid dues are forgotten. GST Billing is one system that
            handles all three.
          </p>
          <div className="grid g3">
            <div className="card">
              <div className="i">⚠️</div>
              <h3>The problem</h3>
              <p>Manual bills lead to wrong CGST/SGST/IGST splits, missing HSN codes, stock mismatches and payments nobody tracks.</p>
            </div>
            <div className="card">
              <div className="i">💡</div>
              <h3>Our solution</h3>
              <p>The server reads current prices and rates from the database, picks the correct tax type from the state codes and saves everything in one safe transaction.</p>
            </div>
            <div className="card">
              <div className="i">🎯</div>
              <h3>The outcome</h3>
              <p>Accurate invoices in seconds, live stock, clear dues and a monthly GST summary ready for filing.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="who" className="alt">
        <div className="wrap rv">
          <div className="tag">02 / Who it’s for</div>
          <h2>Built for small Indian businesses.</h2>
          <div className="grid g3">
            <div className="card">
              <div className="i">🏪</div>
              <h3>Retail shops</h3>
              <p>Kirana, stationery and electronics stores that bill walk-in customers every day.</p>
            </div>
            <div className="card">
              <div className="i">📦</div>
              <h3>Wholesalers &amp; traders</h3>
              <p>Businesses selling to GST-registered buyers across states, where IGST applies.</p>
            </div>
            <div className="card">
              <div className="i">🧑‍💼</div>
              <h3>Freelancers &amp; services</h3>
              <p>Small teams that need clean, professional tax invoices.</p>
            </div>
            <div className="card">
              <div className="i">🧾</div>
              <h3>Accountants</h3>
              <p>Monthly GST summaries and dues reports without re-entering data.</p>
            </div>
            <div className="card">
              <div className="i">🛡️</div>
              <h3>Admin (owner)</h3>
              <p>Full access: products, prices, reports, users and cancelling invoices.</p>
            </div>
            <div className="card">
              <div className="i">👤</div>
              <h3>Staff (cashier)</h3>
              <p>Creates invoices and records payments, with no access to sensitive settings.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="features" style={{ padding: 0 }}>
        <div id="fs">
          <div id="fst">
            <div className="wrap" style={{ textAlign: 'center' }}>
              <div className="tag">03 / Features</div>
              <h2>Everything a billing counter needs.</h2>
              <p className="lead" style={{ margin: '0 auto' }}>Keep scrolling. Each feature steps into focus.</p>
              <div id="cf">
                {FEATURES.map((f, i) => {
                  const spaceIdx = f[0].indexOf(' ');
                  return (
                    <div
                      key={f[0]}
                      className="fc"
                      data-i={i}
                      style={{ background: FEATURE_COLORS[i] }}
                    >
                      <span>{f[0].slice(0, spaceIdx)}</span>
                      {f[0].slice(spaceIdx + 1)}
                    </div>
                  );
                })}
              </div>
              <div id="fi" />
              <div id="fp" />
            </div>
          </div>
        </div>
      </section>

      <section id="all-features">
        <div className="wrap rv">
          <h2>All features.</h2>
          <div className="grid g3 fg">
            <div className="card">
              <h3>Core features</h3>
              <p>Everyday billing and stock.</p>
              <ul>
                <li>GST invoice generation</li>
                <li>Inventory and stock management</li>
                <li>Product and customer management</li>
                <li>Invoice discounts</li>
                <li>Multiple payment methods</li>
                <li>PDF invoice generation</li>
                <li>UPI QR on invoices</li>
                <li>WhatsApp invoice sharing</li>
                <li>Email invoice delivery</li>
                <li>Business profile and settings</li>
              </ul>
            </div>
            <div className="card">
              <h3>GST compliance</h3>
              <p>Records and reports for filing.</p>
              <ul>
                <li>Five GST slabs: 0%, 5%, 12%, 18%, 28%</li>
                <li>GST credit notes for returns</li>
                <li>Purchase bills and supplier management</li>
                <li>Input Tax Credit (ITC)</li>
                <li>GSTR-1 B2B and B2C reports</li>
                <li>GSTR-3B reports</li>
                <li>Net GST payable calculation</li>
                <li>HSN summary</li>
                <li>Receivables ageing</li>
                <li>GSTIN checksum validation</li>
              </ul>
            </div>
            <div className="card">
              <h3>Administration &amp; security</h3>
              <p>Control, traceability and quality.</p>
              <ul>
                <li>Admin and Staff role management</li>
                <li>Staff sales tracking</li>
                <li>Audit logs with old and new values</li>
                <li>Admin-only invoice cancellation</li>
                <li>Secure authentication</li>
                <li>Helmet security headers</li>
                <li>Rate limiting</li>
                <li>Database triggers for stock validation</li>
                <li>Automated testing</li>
                <li>Continuous integration</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="gst" className="alt">
        <div className="wrap rv">
          <div className="tag">04 / GST, explained</div>
          <h2>Try the tax logic yourself.</h2>
          <p className="lead">
            Type an amount on the keypad. Same state splits the tax into CGST and SGST, a different
            state charges one IGST. The app decides automatically.
          </p>
          <div className="kc">
            <div className="kp" id="cc">
              <div className="ds">
                <small id="dq" />
                <b id="da" data-v="0">₹0.00</b>
                <em id="dt" />
              </div>
              <div id="ro">
                <span>📍 Maharashtra</span>
                <i />
                <span id="to">📍 Maharashtra</span>
              </div>
              <div className="g">
                <button type="button" data-s="0" className="on">Same state</button>
                <button type="button" data-s="1">Other state</button>
              </div>
              <div className="g">
                <button type="button" data-r="0">0%</button>
                <button type="button" data-r="5">5%</button>
                <button type="button" data-r="12">12%</button>
                <button type="button" data-r="18" className="on">18%</button>
                <button type="button" data-r="28">28%</button>
              </div>
              <div id="ky">
                {KEYPAD_KEYS.map(([keyVal, label, cls]) => (
                  <button key={keyVal} type="button" data-k={keyVal} className={cls || ''}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="rc">
              <div className="tag">Live breakdown</div>
              <div id="bar" style={{ marginTop: 12 }}>
                <i id="bb" style={{ background: 'var(--p)' }} />
                <i id="bc" style={{ background: 'var(--ok)' }} />
                <i id="bs" style={{ background: 'var(--warn)' }} />
                <i id="bi" style={{ background: 'var(--bad)' }} />
              </div>
              <div className="r"><span><u style={{ background: 'var(--p)' }} />Taxable value</span><b id="vb" /></div>
              <div className="r" id="r1"><span><u style={{ background: 'var(--ok)' }} />CGST</span><b id="vc" /></div>
              <div className="r" id="r2"><span><u style={{ background: 'var(--warn)' }} />SGST</span><b id="vs" /></div>
              <div className="r" id="r3" hidden><span><u style={{ background: 'var(--bad)' }} />IGST</span><b id="vi" /></div>
              <div className="r t"><span>Grand total</span><b id="vt" /></div>
            </div>
          </div>
        </div>
      </section>

      <section id="how">
        <div className="wrap rv">
          <div className="tag">05 / How it works</div>
          <h2>From product to payment in six steps.</h2>
          <p className="lead">Scroll to open each step.</p>
          <div className="hw">
            <div className="lv">
              <div className="lh">
                <span id="l1" />
                <span className="pill" id="l2" />
              </div>
              <h4 id="l3" />
              <div className="lb"><small id="n1" /><div><i id="b1" /></div></div>
              <div className="lb"><small id="n2" /><div><i id="b2" /></div></div>
              <div id="l4" className="big" />
              <small id="l5" />
            </div>
            <div id="ac">
              {HOW_STEPS.map((h, i) => (
                <div key={h[0]} className="pn" data-i={i}>
                  <h3>{h[0]}</h3>
                  <small>{h[1]}</small>
                  <div className="pb">
                    <div>
                      <ul>
                        {h[2].map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                      <Link className="btn" to={authTarget}>Open app</Link>{' '}
                      <a className="btn o" href="#features">See features</a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section id="tech" className="alt">
        <div className="wrap rv">
          <div className="tag">06 / Under the hood</div>
          <h2>Designed database-first.</h2>
          <div className="grid g2">
            <div>
              <p className="lead">
                17 tables with foreign keys and CHECK constraints, 36 triggers (20 of them for audit
                logging) and 9 views. Business rules live in the database, so they hold no matter
                how the app is used.
              </p>
              <div className="tm">
                <div className="tr">
                  <div id="t1">
                    {TECH_ROW_1.concat(TECH_ROW_1).map((item, i) => (
                      <span key={`r1-${i}`}>{item}</span>
                    ))}
                  </div>
                </div>
                <div className="tr r">
                  <div id="t2">
                    {TECH_ROW_2.concat(TECH_ROW_2).map((item, i) => (
                      <span key={`r2-${i}`}>{item}</span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
            <div className="term">
              <header><i /><i /><i /><span>triggers.sql</span></header>
              <pre>
                <span className="k">CREATE TRIGGER</span> trg_invoice_items_before_insert{'\n'}
                <span className="k">BEFORE INSERT ON</span> invoice_items{'\n'}
                <span className="k">FOR EACH ROW BEGIN</span>{'\n'}
                {'  '}<span className="k">IF</span> available &lt; NEW.quantity <span className="k">THEN</span>{'\n'}
                {'    '}<span className="k">SIGNAL SQLSTATE</span> <span className="s">&apos;45000&apos;</span>{'\n'}
                {'    '}<span className="k">SET</span> MESSAGE_TEXT=<span className="s">&apos;Insufficient stock&apos;</span>;{'\n'}
                {'  '}<span className="k">END IF</span>;{'\n'}
                <span className="k">END</span>
              </pre>
            </div>
          </div>
        </div>
      </section>

      <section id="team" className="alt">
        <div className="wrap rv">
          <div className="tag">07 / The team</div>
          <h2>Who built this.</h2>
          <p className="lead">Move your cursor or finger over a photo to reveal the second one.</p>
          <div className="tg" id="tg">
            {TEAM.map((m) => (
              <article key={m.name} className="mc">
                <div className="ph">
                  <img alt={m.name} />
                  <canvas aria-hidden="true" />
                </div>
                <h3>{m.name}</h3>
                <p>{m.role}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section>
        <div className="wrap rv">
          <div className="cta">
            <h2>Ready to send your first invoice?</h2>
            <p style={{ opacity: 0.85 }}>Log in as Admin or Staff and start billing.</p>
            <Link className="btn" to={authTarget}>Login to GST Billing</Link>{' '}
            <a className="btn o" href="#about">Learn more</a>
          </div>
        </div>
      </section>

      <footer>
        <div className="wrap">
          <a href="#home">Home</a>
          <a href="#features">Features</a>
          <a href="#team">Team</a>
          <Link to={authTarget}>Login</Link>
          <p style={{ marginTop: 14 }}>GST Billing · DBMS Mini Project · RGPV</p>
        </div>
      </footer>

      <button id="up" type="button" aria-label="Back to top">↑</button>
      <dialog id="gl" aria-labelledby="gt" />
    </div>
  );
}
