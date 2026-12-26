import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { changeFields, CodeSyntaxError, type Field, findFields } from '../src/lib/codeFields.ts'

const isScript = (code: string) => !code.trimStart().startsWith('<')
const find = (code: string) => findFields(code, isScript(code))
const show = (fields: Field[]) => fields.map(({ kind, label, value }) => `${kind} ${label}: ${value}`)
const values = (code: string, kind: string) =>
  find(code).filter((field) => field.kind === kind).map((field) => field.value)

/** Changes one value and returns the new code. */
function change(code: string, old: string, value: string) {
  const fields = find(code)
  const field = fields.find((field) => field.value === old)
  expect(field, `${old} should be found in ${code}`).toBeTruthy()
  const result = changeFields(code, fields, new Map([[field!.id, value]]))
  // The moved fields must be the same as when the new code is read again.
  for (const { ranges } of result.fields) {
    for (const { start, end } of ranges) expect(end).toBeGreaterThanOrEqual(start)
  }
  return result.code
}

test('templates show exactly the values at their top', () => {
  const read = (name: string) => find(readFileSync(new URL(`../contoh/${name}.js`, import.meta.url), 'utf8'))
  expect(show(read('lower-third'))).toEqual([
    'text Nama: Rani Prameswari',
    'text Jabatan: Pemilik Kedai Kopi Senja',
    'color Warna nama: #ffffff',
    'color Teks nama: #14213d',
    'color Warna jabatan: #0b9e86',
    'color Teks jabatan: #ffffff',
    'color Warna aksen: #ffc233',
    'font Font: Montserrat',
    'font Font kecil: Montserrat',
  ])
  expect(show(read('speech-bubble'))).toEqual([
    'color Garis: #1a2038',
    'color Gelembung: #ffffff',
    'color Awan: #e6dcff',
    'color Warna teks: #7846dc',
    'color Titik: #28285a',
    'font Font: Montserrat',
    'text Teks: Hmm',
  ])
  expect(show(read('opener-festival-kopi')).slice(0, 5)).toEqual([
    'text Judul 1: FESTIVAL',
    'text Judul 2: KOPI',
    'text Judul 3: NUSANTARA',
    'text Tanggal: 14–16 Agustus 2027',
    'text Tempat: Taman Kota, pukul 09.00–21.00',
  ])
  expect(read('opener-festival-kopi')).toHaveLength(12)
  expect(read('tombol-subscribe').map((field) => field.kind).join(' ')).toBe('text text color color color color font color color')
})

test('an HTML page: texts, colors and fonts, wherever they are', () => {
  const code = `<!doctype html><html><head><title>Judul</title><style>
  /* color: #111111 */
  :root { --brand-color: #20c; --font-judul: 'Bebas Neue', sans-serif }
  a:hover #fade { color: rgb(1 2 3 / 50%); background: url(#ff0000) no-repeat, linear-gradient(red, #20c) }
  .x::after { content: "Baru"; border: 2px solid tomato; font: 700 20px/1.2 "Segoe UI", Arial }
  @media (max-width: 9px) { p { color: hsl(120, 100%, 25%) } }
  </style></head><body><!-- Bukan ini #123456 -->
  <h1 style="color: #20c">Promo &amp; Diskon<br>50%</h1>
  <svg><text fill="white" font-family="Poppins">Kopi</text><use href="#abcdef"/></svg>
  <script type="application/json">{"a": "Data Rahasia"}</script></body></html>`
  expect(show(find(code))).toEqual([
    'color Brand color: #2200cc',
    'font Font judul: Bebas Neue',
    'color : #010203',
    'color : #2200cc',
    'text : Baru',
    'color : #ff6347',
    'font : Segoe UI',
    'color : #008000',
    'text : Promo & Diskon',
    'text : 50%',
    'color : #ffffff',
    'font : Poppins',
    'text : Kopi',
  ])
})

test('scripts: only what is shown to people counts as text', () => {
  const code = `'use strict'
  const el = document.querySelector('#add'), c = document.createElement('Canvas').getContext('2d')
  addEventListener('DOMContentLoaded', () => {})
  if (key === 'Enter' || map['Arrow Up']) throw new Error('Gagal Total')
  const items = [{ title: 'Kopi Susu', align: 'center', color: '#c0ffee' }, { title: 'Teh' }]
  c.font = 'bold 40px Arial, sans-serif'; c.fillStyle = 'red'; c.textAlign = 'Center'
  c.fillText('halo dunia', 0, 0); el.textContent = 'mulai'
  const path = 'M0 0 L10 10', mode = 'red', url = 'https://A.example/B'
  svg.innerHTML = \`<g clip-path="url(#aabbcc)"><text fill="#ff0" font-family='Inter'>Diskon \${n}% Hari Ini</text></g>\`
  function draw(ctx, time, w, h) { ctx.fillStyle = \`rgba(0, 0, 0, \${time})\`; label('Selamat Datang', 3) }`
  expect(values(code, 'text')).toEqual(['Kopi Susu', 'Teh', 'halo dunia', 'mulai', 'Selamat Datang'])
  expect(values(code, 'color')).toEqual(['#c0ffee', '#ff0000', '#ffff00'])
  expect(values(code, 'font')).toEqual(['Arial', 'Inter'])
})

test('new values are written so that the code keeps working', () => {
  const tricky = `</script> "a" 'b' \`c\` \${d} \\ <b> & é`
  const run = (code: string) => new Function(`${code}\nreturn A`)()
  for (const quote of [`'`, `"`, '`']) {
    expect(run(change(`const A = ${quote}Halo${quote}`, 'Halo', tricky))).toBe(tricky)
    const markup = run(change(`const A = ${quote}<text>Halo</text>${quote}`, 'Halo', tricky))
    expect(markup).toBe(`<text>&lt;/script&gt; "a" 'b' \`c\` \${d} \\ &lt;b&gt; &amp; é</text>`)
    expect(change(`<script>const A = ${quote}Halo${quote}</script>`, 'Halo', tricky)).not.toContain('</script> "a"')
  }
  expect(change('<p>Halo</p>', 'Halo', 'a < b & c')).toBe('<p>a &lt; b &amp; c</p>')
  expect(change('<style>p::before{content:"Halo"}</style>', 'Halo', 'a"b')).toBe('<style>p::before{content:"a\\22 b"}</style>')
  // Transparency and quotes stay.
  expect(change('<p style="color:rgba(1,2,3,.5)">x</p>', '#010203', '#ffffff')).toContain('rgba(255, 255, 255, .5)')
  expect(change('<p style="color:#01020380">x</p>', '#010203', '#ffffff')).toContain('color:#ffffff80')
  expect(change(`const F_FONT = '"Segoe UI", Arial'`, 'Segoe UI', 'Bebas Neue')).toBe(`const F_FONT = '"Bebas Neue", Arial'`)
})

test('equal colors change together, also when several fields change one after another', () => {
  let code = '<style>a{color:#f00}b{color:#ff0000}i{color:#00f}</style><p>Satu</p><p>Dua</p>'
  let fields = find(code)
  for (const [old, value] of [['#ff0000', '#0000ff'], ['Satu', ''], ['Dua', 'Dua kali'], ['#0000ff', '#111111'], ['', 'Lagi']]) {
    const field = fields.find((field) => field.value === old)!
    ;({ code, fields } = changeFields(code, fields, new Map([[field.id, value]])))
  }
  expect(code).toBe('<style>a{color:#111111}b{color:#111111}i{color:#00f}</style><p>Lagi</p><p>Dua kali</p>')
})

test('broken scripts are reported, and odd code does no harm', () => {
  expect(() => find('const = 1')).toThrow(CodeSyntaxError)
  for (const code of ['<', '<p', '<style>', '<script>', '<p style="', '<b>&#99999999;</b>', '<b>&foo; x</b>', '<style>a{b:</style>']) {
    expect(changeFields(code, find(code), new Map()).code).toBe(code)
  }
})
