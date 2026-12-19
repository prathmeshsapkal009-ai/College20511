import re,pathlib
d=pathlib.Path('dist')
s=(d/'index.html').read_text()
s=re.sub(r'<script .*?</script>','',s)
s=re.sub(r'<link [^>]+>',lambda m:'<style>'+next(d.glob('assets/*.css')).read_text()+'</style>',s)
s=s.replace('</body>','<script type="module">'+next(d.glob('assets/*.js')).read_text().replace('</script','<\\/script')+'</script></body>')
pathlib.Path('../../SentinelX.html').write_text(s)
