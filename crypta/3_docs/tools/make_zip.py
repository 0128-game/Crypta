# GitHub Pages に、そのまま置ける zip を作る。
#   中身:  index.html（crypta/ へ飛ばす入口）・.nojekyll・crypta/（ゲームのすべてのファイル）
#   使い方: zip を展開して、出てきたもの（index.html・.nojekyll・crypta フォルダ）を、リポジトリのいちばん上に置く。
#   実行:   python 3_docs/tools/make_zip.py [出力先.zip]   （省略すると、リポジトリの隣に crypta-pages.zip）
import os, sys, json, zipfile
ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(ROOT), 'crypta-pages.zip')

REDIRECT = '''<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CRYPTA</title>
  <meta http-equiv="refresh" content="0; url=crypta/1_gameapp/index.html">
  <link rel="canonical" href="crypta/1_gameapp/index.html">
  <script>
    // 付いている ?dev=1 などは、そのまま引き継ぐ
    location.replace('crypta/1_gameapp/index.html' + location.search + location.hash);
  </script>
</head>
<body>
  <p>自動で移動しない場合は、<a href="crypta/1_gameapp/index.html">ここをクリック</a>してください。</p>
</body>
</html>
'''

files = json.load(open(os.path.join(ROOT, '2_content-stages', 'crypta.json'), encoding='utf-8'))['files']['files']
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('index.html', REDIRECT)
    z.writestr('.nojekyll', '')
    for f in files:
        z.write(os.path.join(ROOT, f), 'crypta/' + f)
print('作りました:', OUT, '|', len(files) + 2, 'ファイル')
