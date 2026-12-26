from pathlib import Path
from collections import defaultdict
import re,sys,math
src=Path(sys.argv[1])
data=src.read_text('gb18030',errors='replace')
e={int(i):(k,a) for i,k,a in re.findall(r'#(\d+)\s*=\s*([A-Z0-9_]+)\s*\((.*?)\)\s*;',data,re.S)}
def refs(i):
    return [int(x) for x in re.findall(r'#(\d+)',e[i][1])]
def points(i):
    done=set()
    stack=[i]
    while stack:
        j=stack.pop()
        if j in done or j not in e:continue
        done.add(j)
        if e[j][0]=='VERTEX_POINT':
            yield tuple(float(x) for x in re.findall(r'[-0-9.]+(?:E[+-]?\d+)?',e[refs(j)[0]][1]))
        elif e[j][0] in ('MANIFOLD_SOLID_BREP','CLOSED_SHELL','ADVANCED_FACE','FACE_BOUND','FACE_OUTER_BOUND','EDGE_LOOP','ORIENTED_EDGE','EDGE_CURVE'):
            stack.extend(refs(j))
def box(i):
    a=list(points(i));return [[round(f(d),5) for d in zip(*a)] for f in (min,max)]
def xyz(b):return [round(y-x,4) for x,y in zip(*b)]
bodies={a.split("'")[1]:i for i,(k,a) in e.items() if k=='MANIFOLD_SOLID_BREP'}
if __name__=='__main__':
    for n in sorted(bodies):
        i=bodies[n];b=box(i);print(n,i,b,xyz(b))
