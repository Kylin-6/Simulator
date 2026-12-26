"""Read-only sampling of the LI01 STEP using OpenCascade, no CAD session."""
import gmsh as g,sys,math,json,hashlib
from pathlib import Path
g.initialize()
g.option.setNumber('General.Terminal',0)
o=g.model.occ
src=Path(sys.argv[1])
s=o.importShapes(str(src))
o.synchronize()
def nums(values):return [round(x,6) for x in values]
def aligned(x,y,z):return nums((x,(z-y)/math.sqrt(2),(y+z)/math.sqrt(2)))
def corners(a):
 return [[round(f(d),5) for d in zip(*a)] for f in (min,max)]
def size(b):return nums(y-x for x,y in zip(*b))
cache={}
def sample(i):
 if i not in cache:
    a,b=g.model.getParametrizationBounds(1,i)
    r=g.model.getValue(1,i,[float(a[0])+(float(b[0])-float(a[0]))*k/64 for k in range(65)])
    cache[i]=[aligned(*r[j:j+3]) for j in range(0,len(r),3)]
 return cache[i]
result={'path':str(src),'sha256':hashlib.sha256(src.read_bytes()).hexdigest(),'unit':'mm','parts':{}}
total=[]
for d,tag in s:
 if tag not in (1,2,3,4,5,6,9):continue
 part=[];faces={}
 for _,f in g.model.getBoundary([(3,tag)],oriented=False):
    points=[];outline=[]
    for _,e in g.model.getBoundary([(2,f)],oriented=False):
        p=sample(e);points.extend(p);outline.append([p[0],p[-1]])
    part.extend(points)
    if g.model.getType(2,f)=='Plane' and o.getMass(2,f)>15:
        n=aligned(*g.model.getNormal(f,[0,0]))
        if n[2]>.94 or n[2]<-.94:
            b=corners(points);faces[f]=dict(normal=n,bounds=b,size=size(b),area=round(o.getMass(2,f),3),outline=outline)
 total.extend(part)
 b=corners(part);print(tag,b,size(b),flush=True)
 result['parts'][tag]=dict(bounds=b,size=size(b),faces=faces)
b=corners(total);result['case']=dict(bounds=b,size=size(b))
print('case',b,size(b))
out=Path(__file__).resolve().parents[2]/'build/tunnel-trio'
(out/'li01.json').write_text(json.dumps(result,ensure_ascii=False,indent=1),encoding='utf8')
g.finalize()
