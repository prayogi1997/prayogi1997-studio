function draw(svg, width, height, frame, progress) {
  // Speech Bubble Pop B
  // Comic & Reaction Effects | Greenscreen | 10 detik | 1 scene | 16:9
  // ================= KONTROL (mudah diubah) =================
  var DURATION = 10;            // durasi video (detik)
  var FPS = 30;                 // dipakai hanya jika progress tidak tersedia
  var SCENES = 1;             // jumlah scene
  var SEED = 179;                // benih acak posisi partikel
  var GREEN = [0, 177, 64];     // warna greenscreen (chroma key)
  var WHITE = [255, 255, 255];
  var INK = [26, 32, 56];
  var PAPER = [255, 255, 255];
  var LAV = [230, 220, 255];
  var PURPLE = [120, 70, 220];
  var NAVY = [40, 40, 90];

  // ================= KATA KUNCI SVG =================
  var g = 'g';
  var rect = 'rect';
  var circle = 'circle';
  var ellipse = 'ellipse';
  var path = 'path';
  var defs = 'defs';
  var stop = 'stop';
  var text = 'text';
  var clipPath = 'clipPath';
  var linearGradient = 'linearGradient';
  var radialGradient = 'radialGradient';
  var none = 'none';
  var round = 'round';
  var middle = 'middle';
  var bold = 'bold';
  var sans = 'sans';
  var serif = 'serif';
  var FONT = sans + '-' + serif;
  var normal = 'normal';
  var stroke = 'stroke';
  var idp = 'idp';
  var TAU = Math.PI * 2;
  var Hmm = 'Hmm';

  // ================= FUNGSI BANTU =================
  function clamp(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function fract(v) { return v - Math.floor(v); }
  function ramp(v, start, dur) { return clamp((v - start) / dur); }
  function pulse(v, start, dur) { var u = ramp(v, start, dur); return (u > 0 && u < 1) ? Math.sin(Math.PI * u) : 0; }
  function num(v) { return Math.round(v * 10000) / 10000; }
  function fine(v) { return Math.round(v * 1000000) / 1000000; }
  function rgb(cr, cg, cb) { return 'rgb(' + Math.round(cr) + ',' + Math.round(cg) + ',' + Math.round(cb) + ')'; }
  function col(c) { return rgb(c[0], c[1], c[2]); }
  function translate(tx, ty) { return 'translate(' + num(tx) + ',' + num(ty) + ')'; }
  function scale(sx, sy) { return 'scale(' + fine(sx) + ',' + fine(sy) + ')'; }
  function rotate(deg) { return 'rotate(' + num(deg) + ')'; }
  function M(px, py) { return 'M' + num(px) + ',' + num(py) + ' '; }
  function Q(qx, qy, px, py) { return 'Q' + num(qx) + ',' + num(qy) + ' ' + num(px) + ',' + num(py) + ' '; }
  function Z() { return 'Z '; }
  // Ubah nama atribut camelCase menjadi format SVG (strokeWidth -> stroke-width)
  function kebab(name) {
    var res = '';
    var k = 0;
    var ch = '';
    var low = '';
    for (k = 0; k < name.length; k++) {
      ch = name.charAt(k);
      low = ch.toLowerCase();
      if (ch !== low) { res += '-' + low; } else { res += ch; }
    }
    return res;
  }
  // Pembuat elemen SVG (angka dibulatkan otomatis)
  function el(tag, attrs, inner) {
    var res = '<' + tag;
    var key = '';
    var val = 0;
    var body = inner ? inner : '';
    for (key in attrs) {
      val = attrs[key];
      if (val === val + 0) { val = num(val); }
      res += ' ' + kebab(key) + '="' + val + '"';
    }
    return res + '>' + body + '</' + tag + '>';
  }

  // ================= WAKTU =================
  var prog = progress;
  if (!(prog >= 0)) { prog = frame / (DURATION * FPS); }
  prog = clamp(prog);
  var sec = prog * DURATION;

  // ================= GRADIEN & ID =================
  var defsOut = '';
  var gradCount = 0;

  // ================= UKURAN =================
  var U = Math.min(width / 1920, height / 1080);
  var CX = width / 2;
  var CY = height / 2;

  // ================= BENTUK DASAR =================
  function grp(tr, inner) { return el(g, { transform: tr }, inner); }
  function at(px, py, sc, inner) { return grp(translate(px, py) + ' ' + scale(sc, sc), inner); }
  function dot(px, py, r, c, op) { return el(circle, { cx: px, cy: py, r: r, fill: col(c), fillOpacity: op >= 0 ? op : 1 }); }
  // Teks komik tebal dengan garis hitam tebal dan bayangan
  function comicTxt(px, py, size, fill, str, rot) {
    var a = { x: 0, y: 0, fontFamily: FONT, fontSize: size, fontWeight: bold, textAnchor: middle };
    var sh = el(text, { x: size * 0.06, y: size * 0.08, fontFamily: FONT, fontSize: size, fontWeight: bold, fill: col(INK), stroke: col(INK), strokeWidth: size * 0.12, strokeLinejoin: round, textAnchor: middle }, str);
    var fr = el(text, { x: 0, y: 0, fontFamily: FONT, fontSize: size, fontWeight: bold, fill: fill, stroke: col(INK), strokeWidth: size * 0.1, strokeLinejoin: round, paintOrder: stroke, textAnchor: middle }, str);
    a = 0;
    return grp(translate(px, py) + ' ' + rotate(rot), sh + fr);
  }

  // Balon pikiran berbentuk awan dengan jejak lingkaran kecil dan teks Hmm... (loop)
  function cloudPath(w, h) {
    var d = '';
    var k = 0;
    var a = 0;
    var n = 12;
    var px = 0;
    var py = 0;
    var qx = 0;
    var qy = 0;
    for (k = 0; k <= n; k++) {
      a = k / n * TAU;
      px = Math.cos(a) * w / 2;
      py = Math.sin(a) * h / 2;
      if (k === 0) { d += M(px, py); } else {
        qx = Math.cos(a - Math.PI / n) * w / 2 * 1.22;
        qy = Math.sin(a - Math.PI / n) * h / 2 * 1.28;
        d += Q(qx, qy, px, py);
      }
    }
    return d + Z();
  }
  function sceneA(t) {
    var res = '';
    var bob = Math.sin(prog * TAU * 2) * 14 * U;
    var k = 0;
    var dt = 0;
    var cp = cloudPath(860 * U, 440 * U);
    var s = 0;
    for (k = 0; k < 3; k++) {
      s = 1 + Math.sin(prog * TAU * 4 - k) * 0.12;
      res += at(CX - 480 * U + k * 110 * U, CY + 380 * U - k * 90 * U + bob * 0.5, s, dot(6 * U, 8 * U, (30 + k * 16) * U, INK) + el(circle, { cx: 0, cy: 0, r: (30 + k * 16) * U, fill: col(PAPER), stroke: col(INK), strokeWidth: 8 * U }));
    }
    res += grp(translate(CX + 60 * U + 12 * U, CY - 60 * U + bob + 16 * U), el(path, { d: cp, fill: col(INK) }));
    res += grp(translate(CX + 60 * U, CY - 60 * U + bob), el(path, { d: cp, fill: col(LAV), stroke: col(INK), strokeWidth: 12 * U, strokeLinejoin: round }));
    res += comicTxt(CX - 20 * U, CY - 10 * U + bob, 170 * U, col(PURPLE), Hmm, -3);
    for (k = 0; k < 3; k++) {
      dt = pulse(fract(t / 1.25 - k * 0.15) * 1.25, 0, 0.5);
      res += dot(CX + 260 * U + k * 60 * U, CY - 40 * U + bob - dt * 20 * U, 18 * U, NAVY);
    }
    return res;
  }

  // ================= RAKIT =================
  var content = '';
  content = sceneA(sec);
  var result = el(defs, {}, defsOut) + el(rect, { x: 0, y: 0, width: width, height: height, fill: col(GREEN) }) + content;
  svg.innerHTML = result;
  return result;
}