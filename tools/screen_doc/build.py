"""画面設計書（docs/画面設計書_StudyNest.xlsx）を、shots.js がとった画面写真と manifest.json で作りなおす

  python3 tools/screen_doc/build.py [写真のフォルダ（初期値 /tmp/screen_doc）] [更新日 例 2026/12/18]

- 1画面 = 「○○_画面」（写真と赤い番号・右の表）と「○○_部品」（コントロール一覧）の2枚
- 前からある画面のシートは、作成日と担当をそのまま残して中身を入れかえる。新しい画面は G01 のシートをコピーして作る
  （screens.js に made があれば、それを作成日にする。番号をずらした画面のため）
- シートは screens.js の順にならべなおす
- 画面一覧・表紙の更新日と版・書き方ルールも直す
"""
import json
import math
import re
import sys
from copy import copy

import openpyxl
from openpyxl.drawing.image import Image
from openpyxl.worksheet.datavalidation import DataValidation

XLSX = 'docs/画面設計書_StudyNest.xlsx'
SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/screen_doc'
TODAY = sys.argv[2] if len(sys.argv) > 2 else '2026/12/18'
MD = '/'.join(str(int(x)) for x in TODAY.split('/')[1:])  # 12/18
STATUS = '"設計中,設計済作成待,作成中,作成済"'
IMG_H = 565  # 写真の高さ（px）。前の□の図と同じ
IMG_W_MAX = 640  # 写真の幅の上限（C〜AK 列に入る幅）

wb = openpyxl.load_workbook(XLSX)
man = json.load(open(f'{SRC}/manifest.json', encoding='utf-8'))
base_g, base_b = wb['G01ログイン_画面'], wb['G01ログイン_部品']
# 右の表のセルの見た目（G01 からもらう）
st = {k: copy(base_g[k]._style) for k in ('AL9', 'AN9', 'AW9', 'AL10', 'AN10', 'AW10')}
blank = copy(base_g['AL45']._style)
frame = {'r': copy(base_g['BL49']._style), 'b': copy(base_g['AL50']._style), 'br': copy(base_g['BL50']._style)}


def sheet_name(s, kind):
    return f"{s['id']}{s['name'].replace('・', '')[:22 - len(s['id'])]}_{kind}"[:31]


def find_sheet(sid, kind):
    for n in wb.sheetnames:
        if n.startswith(sid) and n.endswith('_' + kind) and n[len(sid):len(sid) + 1] not in '0123456789':
            return wb[n]
    return None


def unmerge_from(ws, row, min_col):
    for r in list(ws.merged_cells.ranges):
        if r.min_row >= row and r.min_col >= min_col and r.max_row <= 51:
            ws.unmerge_cells(str(r))


hina = wb.sheetnames.index('ひな形_画面')
for s in man:
    g, b = find_sheet(s['id'], '画面'), find_sheet(s['id'], '部品')
    created = s.get('made') or TODAY
    if g is None:
        g = wb.copy_worksheet(base_g)
        b = wb.copy_worksheet(base_b)
        g.print_area, b.print_area = base_g.print_area, base_b.print_area
        for ws in (g, b):
            ws.page_setup.orientation = 'landscape'
            ws.sheet_properties.pageSetUpPr.fitToPage = True
            ws.page_setup.fitToWidth = ws.page_setup.fitToHeight = 1
        dv = DataValidation(type='list', formula1=STATUS, allow_blank=False)
        g.add_data_validation(dv)
        dv.add('AQ7')
        # ひな形の前にならべる
        for ws in (g, b):
            wb.move_sheet(ws, offset=hina - wb.sheetnames.index(ws.title))
            hina += 1
    else:
        created = s.get('made') or g['AG7'].value or TODAY
    gname, bname = sheet_name(s, '画面'), sheet_name(s, '部品')
    g.title, b.title = gname, bname

    # ── 部品シート ──
    b['AH6'] = f"{s['id']}　{s['name']}"
    for r in range(9, 52):
        b.cell(r, 4).value = r - 8
        b.cell(r, 6).value = None
        b.cell(r, 37).value = None
    for r in range(9, 52):
        b.row_dimensions[r].height = 11.25
    for p in s['parts']:
        r = 8 + p['no']
        b.row_dimensions[r].height = 12.75 * max(1, math.ceil(len(p['desc']) / 52))
        b.cell(r, 6).value = p['name']
        b.cell(r, 37).value = p['desc'] if p['shown'] else p['desc'] + '（写真には出ていない）'

    # ── 画面シート ──
    g['C7'], g['M7'], g['AG7'], g['AL7'], g['AQ7'] = s['id'], s['name'], created, TODAY, '作成済'
    g['AH8'] = f"赤い番号 = 右の表と「{bname}」の№（いまのアプリの画面写真）"
    unmerge_from(g, 9, 38)
    for r in range(9, 51):
        g.row_dimensions[r].height = 11.25
        for c in range(38, 65):
            g.cell(r, c).value = None
            g.cell(r, c)._style = copy(frame['br'] if (r == 50 and c == 64) else frame['b'] if r == 50 else frame['r'] if c == 64 else blank)
    # 前の写真・図を外す
    g._images = []
    # 右の表（1部品 = 2行）
    def put(row, h, vals, rows=1):
        for col, key, v in zip(('AL', 'AN', 'AW'), ('AL', 'AN', 'AW'), vals):
            c = g[f'{col}{row}']
            c.value = v
            c._style = copy(st[f'{key}{9 if h else 10}'])
        end = row + rows - 1
        g.merge_cells(f'AL{row}:AM{end}'); g.merge_cells(f'AN{row}:AV{end}'); g.merge_cells(f'AW{row}:BL{end}')
        # 結合したセルの罫線
        for rr in range(row, end + 1):
            for col in range(38, 65):
                cell = g.cell(rr, col)
                if cell.coordinate not in (f'AL{row}', f'AN{row}', f'AW{row}'):
                    src = 'AL' if col <= 39 else 'AN' if col <= 48 else 'AW'
                    cell._style = copy(st[f'{src}{9 if h else 10}'])
    put(9, True, ['№', '部品名', f'何をする（「{bname}」から自動で表示）'])
    for p in s['parts']:
        r = 8 + p['no']
        q = f"'{bname}'"
        lines = max(2, math.ceil(len(p['desc']) / 24))
        for rr in (8 + p['no'] * 2, 9 + p['no'] * 2):
            g.row_dimensions[rr].height = max(15, lines * 11 / 2 + 1)
        put(8 + p['no'] * 2, False, [f'={q}!D{r}', f'=IF({q}!F{r}="","",{q}!F{r})', f'=IF({q}!AK{r}="","",{q}!AK{r})'], rows=2)
    img = Image(f"{SRC}/{s['id']}.png")
    img.height = IMG_H
    img.width = round(IMG_H * s.get('w', 390) / s['h'])
    if img.width > IMG_W_MAX:
        img.width, img.height = IMG_W_MAX, round(IMG_W_MAX * s['h'] / s.get('w', 390))
    g.add_image(img, 'C10')

# ── シートを screens.js の順にならべる（前からある画面のあいだに、新しい画面を入れる） ──
names = [n for s in man for n in (sheet_name(s, '画面'), sheet_name(s, '部品'))]
first = min(wb.sheetnames.index(n) for n in names)
rest = [ws for ws in wb._sheets if ws.title not in names]
wb._sheets = rest[:first] + [wb[n] for n in names] + rest[first:]
wb.active = 0

# ── 画面一覧 ──
ws = wb['画面一覧']
keep = {}
for r in range(5, ws.max_row + 1):
    i = ws.cell(r, 1).value
    if i:
        keep[i] = {'tan': ws.cell(r, 7).value, 'memo': ws.cell(r, 10).value}
row_style = [copy(ws.cell(5, c)._style) for c in range(1, 11)]
for r in range(5, max(ws.max_row, 5 + len(man)) + 1):
    for c in range(1, 11):
        ws.cell(r, c).value = None
        ws.cell(r, c).hyperlink = None
memo_new = {
    'G00': '全画面で共通の部品', 'G04': '前の「自習室一覧」はホーム（G02）に入った', 'G13': '前の「ふく」', 'G22': '前は画面。いまはダイアログ',
    'G23': '前の「購入の確認」。いまはテスト用の支払いだけ', 'G14': '12/18 に2つに分けた（つづきは G37）', 'G33': '前の「ルームコードで入る」',
    'G37': '新しく足した画面（12/18）。G14 のつづき', 'K09': '新しく足した画面（12/18）。運営スタッフだけ',
}
for i, s in enumerate(man):
    r = 5 + i
    k = keep.get(s['id'], {})
    memo = memo_new.get(s['id']) or (k.get('memo') if s['id'] in keep else (f'新しく足した画面（{MD}）' if s['id'].startswith('G') else '運営スタッフだけ（docs/管理画面.md）'))
    vals = [s['id'], s['name'], s['kind'], s['from'], s['to'], s['tables'], k.get('tan'), '作成済', sheet_name(s, '画面'), memo]
    for c, v in enumerate(vals, start=1):
        cell = ws.cell(r, c)
        cell.value = v
        cell._style = copy(row_style[c - 1])
    ws.cell(r, 9).hyperlink = f"#'{sheet_name(s, '画面')}'!A1"
ws.data_validations.dataValidation = []
dv = DataValidation(type='list', formula1=STATUS, allow_blank=False)
ws.add_data_validation(dv)
dv.add(f'H5:H{4 + len(man)}')
ws['A2'] = f'{MD} にいまのアプリに合わせて作りなおしました（画面の図はアプリの画面写真）。担当の欄に自分の名前を書いてから、その画面のシートを書きはじめてください。'

# ── 表紙・書き方ルール ──
cover = wb['表紙']
if str(cover['AE35'].value) != TODAY:  # 日がかわったら版をひとつ上げる（Ver.001-02 → Ver.001-03）
    m = re.match(r'(.*-)(\d+)$', str(cover['L9'].value or ''))
    if m:
        cover['L9'] = f'{m.group(1)}{int(m.group(2)) + 1:0{len(m.group(2))}d}'
cover['AE35'] = TODAY
nxt = {k: max(int(s['id'][1:]) for s in man if s['id'][0] == k) + 1 for k in 'GK'}
r = wb['書き方ルール']
r['C4'] = ('G + 2けたの番号です（G01, G02 …）。G00 は全部の画面で共通の部品。ダイアログ（画面の上に出る小さい窓）も1画面として数えます。'
           f'管理画面（運営スタッフだけが使う、アプリとは別の画面）は K + 2けた。新しく画面を足すときは G{nxt["G"]:02d}・K{nxt["K"]:02d} から使います。')
r['C12'] = ('「_画面」シートの図は、いまのアプリの画面写真に、赤い枠と番号をつけたものです（12/14 から。前はモックの□の図）。'
            'アプリはスマホの幅（390px）、管理画面はパソコンの幅（1024px）でとっています。'
            'アプリを変えたら、node tools/screen_doc/shots.js で写真をとりなおし、python3 tools/screen_doc/build.py で作りなおします（中身は tools/screen_doc/screens.js に書く）。'
            '写真に出ていない部品は、処理概要に「（写真には出ていない）」と書いてあります。')
r.row_dimensions[12].height = 15 * math.ceil(len(r['C12'].value) / 58)  # 文字が切れないように

wb.save(XLSX)
print('ok', len(man), 'screens')
