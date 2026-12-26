"""标题字体：从得意黑里只留界面会用到的字，几十 KB 就够。改了 strings.js、bomb-text.js 的中文后重跑一遍，否则新字会退回系统字体。
用法：pip install fonttools brotli；npm pack @fontsource/smiley-sans 解压后
      python next/tools/title-font.py <解压目录>/package/files"""
import pathlib, sys
from fontTools import subset
from fontTools.ttLib import TTFont

src, root = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).resolve().parents[1]
text = ''.join((root / 'client' / f).read_text('utf8') for f in ('strings.js', 'bomb-text.js')) + '一二三四五六七八九十'
want = {ord(c) for c in text if ord(c) > 0x2E7F}
latin = set(range(0x20, 0x7F)) | set(range(0xA0, 0x180)) | {0x2013, 0x2014, 0x2019, 0x2026}

def legs(f):
    """原字的“口”是一个完整的方框，放大当标题像缺字的豆腐块；按黑体的常见写法让两条竖笔往下出头"""
    from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
    g = f['glyf'][f.getBestCmap()[ord('口')]]; xy, on, end = list(g.coordinates), list(g.flags), list(g.endPtsOfContours)
    i = xy.index((646, -62)); assert xy[i + 1] == (99, -62)
    add = [(641, -110), (543, -110), (548, -62), (197, -62), (192, -110), (94, -110)]
    xy[i + 1:i + 1] = add; on[i + 1:i + 1] = [1] * len(add); end = [e + len(add) if e >= i else e for e in end]
    g.coordinates, g.flags, g.endPtsOfContours = GlyphCoordinates(xy), bytearray(on), end; g.program.fromBytecode(b''); g.recalcBounds(f['glyf'])

def cut(name, chars, out):
    f = TTFont(src / f'smiley-sans-{name}-400-italic.woff2')
    if ord('口') in chars: legs(f)
    have = chars & set(f.getBestCmap())
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern', 'liga']; o.name_IDs = [0, 13, 14]
    s = subset.Subsetter(o); s.populate(unicodes=have); s.subset(f)
    f['name'].setName('NX Title', 1, 3, 1, 0x409); f['name'].setName('NX Title', 4, 3, 1, 0x409); f['name'].setName('NXTitle', 6, 3, 1, 0x409)      # 授权要求：改动过的版本不能沿用原名
    f.flavor = 'woff2'; f.save(root / 'client/font' / out); return have

done = cut('chinese-simplified', want, 'title-zh.woff2'); cut('latin', latin, 'title-latin.woff2')
print(len(done), '个字；没有的：', ''.join(chr(c) for c in sorted(want - done)))
