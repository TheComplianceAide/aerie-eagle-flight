"""Build the local file-mode game. Only the selected flight region is decoded into memory."""
from pathlib import Path
from tempfile import NamedTemporaryFile
import re,base64,mimetypes,gzip,sys,json
root=Path(__file__).resolve().parent.parent
dist=root/'game'
output=Path(sys.argv[1]).resolve() if len(sys.argv)>1 else root/'Aerie.html'
def read(path):return path.read_text(encoding='utf-8')

html=read(dist/'index.html')
# A file opened from disk cannot install the hosted PWA. Its icons and UI
# scripts still work entirely within the standalone document.
html=re.sub(r'<link rel="manifest" href="[^"]+">','',html)
style_src=r'<link rel="stylesheet" href="([a-zA-Z0-9/-]+\.css)(?:\?[^"]*)?">'
def embed_style(match):
    css=read(dist/match[1])
    assert not re.search(r'url\([^)]*\.(?:webp|jpg|png)\)',css), 'Styles must use the same asset resolver as the scene.'
    return '<style>'+css+'</style>'
attached=set(re.findall(style_src,html))
html=re.sub(style_src,embed_style,html)
script_src=r'<script src="([^"?]+)(?:\?[^"]*)?"></script>'
attached.update(re.findall(script_src,html))
# The title and favicon load before the asset resolver in a standalone file.
title_images = {'field-engraving.webp': 'image/webp', 'aerie-icon-64.png': 'image/png','join/media/aerie-app-180.png':'image/png'}
for name, mime in title_images.items():
    data = base64.b64encode((dist/name).read_bytes()).decode('ascii')
    html = html.replace(f'"{name}"', f'"data:{mime};base64,{data}"')
attached.update(title_images)
def safe(text):return re.sub('</script',r'<\\/script',text,flags=re.I)
def embed(m):
    name=m[1];source=read(dist/name)
    def local_import(match):
        target=((dist/name).parent/match[2]).resolve()
        if not target.is_file():raise FileNotFoundError(target)
        key=json.dumps(target.relative_to(dist).as_posix())
        return 'import(window.aerieAssetURL('+key+'))'
    source=re.sub(r"""\bimport\(\s*(['"])(\./[^'"]+)\1\s*\)""",local_import,source)
    if name=='three.min.js':source+='\n/* '+read(dist/'three-LICENSE.txt')+' */'
    return '<script>'+safe(source)+'</script>'
before,after=html.split('<script src="three.min.js"></script>',1)
def head_script(match):
    name=match[2];attached.add(name)
    encoded=base64.b64encode((dist/name).read_bytes()).decode('ascii')
    return '<script'+match[1]+'src="data:text/javascript;base64,'+encoded+'"'+match[3]+'></script>'
before=re.sub(r'<script([^>]*?\s)src="([^"?]+)(?:\?[^"]*)?"([^>]*)></script>',head_script,before)
symbols=read(dist/'social-icons.svg').replace('<svg ','<svg id="aerieEmbeddedShareIcons" width="0" height="0" aria-hidden="true" style="position:absolute;overflow:hidden" ',1)
before+=symbols+'\n'
after=re.sub(script_src,embed,'<script src="three.min.js"></script>'+after)
resolver="""<script>
(()=>{const cache=new Map();
window.aerieAssetURL=file=>{
  if(cache.has(file))return cache.get(file);
  const el=document.getElementById('offline:'+file);
  if(!el)return file;
  let data=el.textContent;
  if(el.dataset.encoding==='base64'||el.dataset.encoding==='gzip'){
    if(Uint8Array.fromBase64)data=Uint8Array.fromBase64(data);
    else{const str=atob(data);data=new Uint8Array(str.length);for(let i=0;i<str.length;i++)data[i]=str.charCodeAt(i);}
  }
  if(el.dataset.encoding==='gzip')data=window.pako.inflate(data);
  const url=URL.createObjectURL(new Blob([data],{type:el.dataset.mime}));
  cache.set(file,url);el.remove();return url;
};})();
</script>"""
after=after.replace('</script>','</script><script>THREE.DefaultLoadingManager.setURLModifier(window.aerieAssetURL);</script>',1)
with NamedTemporaryFile('w',dir=output.parent,prefix='.Aerie-',delete=False,encoding='utf-8',newline='\n') as f:
    dest=Path(f.name);f.write(before)
    for notice in [root/'LICENSE.md',*sorted((root/'LICENSES').iterdir())]:
        f.write('<script type="text/plain" data-license="'+notice.name+'">'+safe(read(notice))+'</script>\n')
    codec=root/'tools/pako'
    f.write('<script>'+safe(read(codec/'pako_inflate.min.js'))+'\n/* '+read(codec/'LICENSE')+' */</script>')
    for p in sorted(dist.rglob('*')):
        if not p.is_file():continue
        # Embedded originals work without a network and avoid storing both encodings.
        if p.parent==dist/'canopy-data'/'regional-packed-v1':continue
        name=p.relative_to(dist).as_posix()
        if name in attached or name in {'style.css','index.html','three-LICENSE.txt'}:continue
        if p.suffix=='.js' and p.stat().st_size>64000:
            content=base64.b64encode(gzip.compress(p.read_bytes(),compresslevel=8,mtime=0)).decode()
            mime='text/javascript';encoding='gzip'
        elif p.suffix=='.json':
            content=base64.b64encode(p.read_bytes()).decode('ascii');mime='application/json';encoding='base64'
        elif p.suffix in {'.js','.txt','.md'}:
            content=safe(read(p));mime='text/javascript' if p.suffix=='.js' else 'text/plain;charset=utf-8';encoding='text'
        elif p.suffix in {'.jpg','.jpeg','.png','.webp','.mp3','.m4a','.ogg','.wav','.opus','.bin','.glb','.mesh','.gz'}:
            content=base64.b64encode(p.read_bytes()).decode();mime=mimetypes.guess_type(name)[0] or 'application/octet-stream';encoding='base64'
        else:continue
        f.write(f'<script type="application/octet-stream" id="offline:{name}" data-mime="{mime}" data-encoding="{encoding}">{content}</script>\n')
    f.write(resolver);f.write(after)
dest.chmod(0o644);dest.replace(output)
