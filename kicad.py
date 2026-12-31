"""Recreate the raw placement files from the original marker layout."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import check_output
import json

root = Path(__file__).resolve().parent
examples = root/'examples'
with TemporaryDirectory() as temp:
    files = []
    print('KiCad', check_output(['kicad-cli','version'],text=True).strip())
    for name, flags in [('absolute',[]), ('mirrored',['--bottom-negate-x','--use-drill-file-origin'])]:
        dest = Path(temp)/(name+'.csv')
        check_output(['kicad-cli','pcb','export','pos','--side','back','--format','csv',
                      '--units','mm',*flags,'-o',dest,examples/'marks.kicad_pcb'])
        assert dest.read_bytes()==(examples/dest.name).read_bytes()
        files.append(dest)
    data = check_output(['node','cli.mjs','import',*files,'0'],cwd=root)
    assert data==(examples/'kicad.json').read_bytes()
    (Path(temp)/'job.json').write_bytes(data)
    r=json.loads(check_output(['node','cli.mjs','plan',Path(temp)/'job.json'],cwd=root))
    assert r['best']==14 and r['shifts']==1
    assert r['forced']==[[i,i] for i in range(14)]
    assert r['frames'][4]['boxes']==[[95000,95000,75000,75000]]
    print('2 exports verified, 14 forced correspondences, M0, +95000 +75000 um')
