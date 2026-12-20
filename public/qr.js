// Tiny QR Code encoder (ISO/IEC 18004, byte mode, ECC level L, versions 1-5, up to 106 bytes).
// Returns an <svg> string. Verified against Apple's CoreImage QR detector.
(function (root) {
  function qrMatrix(str) {
    const bytes = [...new TextEncoder().encode(str)];
    const VERS = [[1, 19, 7, []], [2, 34, 10, [6, 18]], [3, 55, 15, [6, 22]], [4, 80, 20, [6, 26]], [5, 108, 26, [6, 30]]];
    const cfg = VERS.find(([, cap]) => bytes.length + 2 <= cap);
    if (!cfg) return null;
    const [ver, dataLen, ecLen, align] = cfg, size = ver * 4 + 17, bits = [];
    const push = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
    push(4, 4); push(bytes.length, 8); bytes.forEach(b => push(b, 8));
    push(0, Math.min(4, dataLen * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 0; data.length < dataLen; p ^= 1) data.push(p ? 0x11 : 0xec);
    const exp = new Uint8Array(512), log = new Uint8Array(256);
    for (let i = 0, x = 1; i < 255; i++) { exp[i] = exp[i + 255] = x; log[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
    const mul = (a, b) => (a && b ? exp[log[a] + log[b]] : 0);
    let gen = [1];
    for (let i = 0; i < ecLen; i++) {
      const next = new Array(gen.length + 1).fill(0);
      for (let j = 0; j < gen.length; j++) { next[j] ^= gen[j]; next[j + 1] ^= mul(gen[j], exp[i]); }
      gen = next;
    }
    const ec = new Array(ecLen).fill(0);
    for (const b of data) {
      const f = b ^ ec.shift(); ec.push(0);
      for (let j = 0; j < ecLen; j++) ec[j] ^= mul(gen[j + 1], f);
    }
    const stream = [];
    for (const b of [...data, ...ec]) for (let i = 7; i >= 0; i--) stream.push((b >> i) & 1);
    const M = Array.from({ length: size }, () => new Uint8Array(size));
    const F = Array.from({ length: size }, () => new Uint8Array(size));
    const set = (r, c, v) => { if (r >= 0 && r < size && c >= 0 && c < size) { M[r][c] = v ? 1 : 0; F[r][c] = 1; } };
    const finder = (r0, c0) => {
      for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++)
        set(r0 + r, c0 + c, r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)));
    };
    finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
    for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    for (const r of align) for (const c of align) {
      if (F[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }
    set(size - 8, 8, 1);
    for (let i = 0; i < 9; i++) if (i !== 6) { F[8][i] = 1; F[i][8] = 1; }
    for (let i = 0; i < 8; i++) { F[8][size - 1 - i] = 1; F[size - 1 - i][8] = 1; }
    let k = 0, up = true;
    for (let c = size - 1; c > 0; c -= 2) {
      if (c === 6) c--;
      for (let s = 0; s < size; s++) {
        const r = up ? size - 1 - s : s;
        for (const dc of [0, -1]) if (!F[r][c + dc]) {
          const bit = k < stream.length ? stream[k++] : 0;
          M[r][c + dc] = bit ^ ((r + c + dc) % 2 === 0 ? 1 : 0);
        }
      }
      up = !up;
    }
    const fmt = 0x77c4; // ECC L, mask 0
    const p1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
    const p2 = [[size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]];
    for (let i = 0; i < 15; i++) { const b = (fmt >> (14 - i)) & 1; M[p1[i][0]][p1[i][1]] = b; M[p2[i][0]][p2[i][1]] = b; }
    return M;
  }
  function qrSVG(str) {
    const M = qrMatrix(str); if (!M) return '';
    const n = M.length, q = 4;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (M[r][c]) d += `M${c + q},${r + q}h1v1h-1z`;
    return `<svg viewBox="0 0 ${n + q * 2} ${n + q * 2}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path fill="#111" d="${d}"/></svg>`;
  }
  const api = { qrMatrix, qrSVG };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.DR_QR = api;
})(typeof window !== 'undefined' ? window : globalThis);
