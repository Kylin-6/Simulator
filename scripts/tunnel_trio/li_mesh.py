"""Extract LI01 exterior and plate surfaces from the existing AP203 source, in mm."""
from pathlib import Path
import json,sys,gmsh as g,math
root=Path(__file__).resolve().parents[2]
d=json.loads((root/'build/tunnel-trio/li01.json').read_text(encoding='utf8'))
g.initialize()
g.option.setNumber('General.Terminal',0)
o=g.model.occ
src=Path(sys.argv[1])
vol=o.importShapes(str(src))
o.synchronize()
visible={1,2,3,4,5,6,9}
parts={tag:[f for _,f in g.model.getBoundary([(3,tag)],oriented=False)] for _,tag in vol if tag in visible}
o.remove([(dim,tag) for dim,tag in vol if tag not in visible],True)
o.synchronize()
for i,j in [(4,783),(6,933),(9,1169)]:
 assert j in parts[i] and abs(o.getMass(2,j)-d['parts'][str(i)]['faces'][str(j)]['area'])<.01
g.option.setNumber('Mesh.MeshSizeMin',2)
g.option.setNumber('Mesh.MeshSizeMax',9)
g.option.setNumber('Mesh.MeshSizeFromCurvature',9)
g.option.setNumber('Mesh.Algorithm',6)
g.model.mesh.generate(2)
ids,xyz,_=g.model.mesh.getNodes()
X,Y,Z=[(a+b)/2 for a,b in zip(*d['case']['bounds'])]
# Keep local x along the long axis, y up, z out. Preserve handedness by flipping x.
def aligned(x,y,z):return [round(float(t),4) for t in [X-x,(z-y)/math.sqrt(2)-Y,(z+y)/math.sqrt(2)-Z]]
vertices={int(n):aligned(*xyz[i*3:i*3+3])for i,n in enumerate(ids)}
groups={}
for tag in sorted(visible):
 for f in parts[tag]:
  types,_,elementNodes=g.model.mesh.getElements(2,f)
  for kind,nodes in zip(types,elementNodes):
   assert kind==2
   for j in range(0,len(nodes),3):
    tri=[vertices[int(p)] for p in nodes[j:j+3]]
    # No fasteners, no cable, no mount, no internal back faces of the light guides.
    if tag in (4,6,9) and max(p[2] for p in tri)<12.4:continue
    key='window' if f in (783,933,1169) else 'ends' if tag in (1,3) else 'housing'
    groups.setdefault(key,[]).extend(tri)
result={}
for k,a in groups.items():
 lookup={};v=[];idx=[]
 for p in a:
    pt=tuple(p)
    if pt not in lookup:lookup[pt]=len(lookup);v.extend(p)
    idx.append(lookup[pt])
 result[k]=dict(v=v,idx=idx)
 print(k,len(idx)//3,[(min(c),max(c))for c in zip(*a)])
(root/'scripts/tunnel_trio/li01-mesh.json').write_text(json.dumps(result,separators=(',',':')),encoding='utf8')
g.finalize()
