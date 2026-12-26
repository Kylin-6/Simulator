"""Manual landmarks, in a 960 by 540 view. Optimize the perspective of each shot independently.
u,v denote the projected world origin. Hidden wheel centres inferred from the roller circle get lower weights.
"""
import numpy as np,math,json
from pathlib import Path
from scipy.optimize import least_squares
# +x is front, +z right. S denotes the near side panel, F/B front/rear.
frames={
 '991':(.5,.12,1150,440,490, [
 ('S',283,394,9),('St',293,319,7),('Sb',267,473,7),
 ('F',696,390,13),('Ft',688,320,10),('Fb',715,458,10),
 ('++',544,452,10),('++t',544,353,6),('++b',544,551,17),
 ('-+',178,398,9),('-+t',178,324,6),('-+b',178,471,6)]),
 '815':(-2.15,.13,1480,501,445,[
 ('S',306,344,9),('St',311,293,10),('Sb',289,402,10),
 ('B',631,378,9),('Bt',625,317,7),('Bb',636,438,7),
 ('-+',430,406,8),('-+t',430,330,6),('-+b',430,481,6),
 ('--',722,370,8),('--t',722,310,6),('--b',722,430,6),
 ('L',488,265,10),('R',688,262,10)]),
 '9':(.98,.12,1540,494,413,[
 ('F',600,358,9),('Ft',591,300,7),('Fb',606,414,7),
 ('S',296,341,9),('St',301,286,10),('Sb',287,391,10),
 ('++',410,386,8),('++t',410,316,6),('++b',410,457,6),
 ('+-',688,359,8),('+-t',688,302,6),('+-b',688,416,6)]),
 '434':(-1.22,.39,1700,605,422,[
 ('B',538,398,8),('Bt',546,347,9),('Bb',528,446,9),
 ('L',453,267,9),('R',667,297,9),
 ('-+',411,374,10),('-+t',411,312,9),('-+b',410,432,9),
 ('--',723,422,9),('--t',723,361,7),('--b',723,484,7)])}
# Unknowns half wheelbase & track, radius, axial and lateral armour offsets, armour centre, lamp x and height.
def project(pt,cam):
 a,e,d,x0,y0,f=cam
 x,y,z=pt
 h=x*math.sin(a)+z*math.cos(a)
 k=f/(d-h*math.cos(e)-y*math.sin(e))
 return [x0+k*(x*math.cos(a)-z*math.sin(a)),y0-k*(y*math.cos(e)-h*math.sin(e))]
def residuals(v,locked=False):
 wx,wz,r,ax,az,ay,lx,ly=v[:8]
 errors=[]
 for i,(frame,obs) in enumerate(frames.items()):
  a,e,d,ox,oy,marks=obs
  cam=v[8+6*i:14+6*i]
  errors.extend([(cam[0]-a)/.2,(cam[1]-e)/.14,(cam[2]-d)/550,(cam[5]-1200)/450])
  for name,x,y,w in marks:
   t=1 if name[-1]=='t' else -1 if name[-1]=='b' else 0
   if name[0] in ['S','F','B']:
    sign=-1 if name[0]=='B' else 1
    offset=10-62.5*math.sin(math.pi/12)*t
    p=[0,ay+t*62.5*math.cos(math.pi/12),az+offset] if name[0]=='S' else [sign*(ax+offset),ay+t*62.5*math.cos(math.pi/12),0]
   elif name[0] in ['L','R']:
    p=[-lx,ly,142.5*(1 if name=='L' else -1)]
   else:p=[wx*(1 if name[0]=='+' else -1),r*(1+t),wz*(1 if name[1]=='+' else -1)]
   if frame in ["815","434"]: p[2]*=-1
   errors.extend((np.array(project(p,cam))-[x,y])/w)
 if locked:errors.extend((v[:8]-[172,172,70,246,232,78,251,205])/.001)
 return errors
def solve(locked):
 v=[172,172,70,246,232,78,251,205]
 for *c,marks in frames.values():v.extend(c+[1200])
 sol=least_squares(lambda v:residuals(v,locked),v,loss='soft_l1',max_nfev=300)
 print('fixed',locked,'model',np.round(sol.x[:8],2),'weighted rms',np.sqrt(np.mean(np.square(sol.fun))))
 cams={}
 for i,frame in enumerate(frames):
  cam=sol.x[8+6*i:14+6*i];cams[frame]=cam.tolist()
  print(frame,np.round(cam,3))
 return dict(geometry=sol.x[:8].tolist(),cameras=cams)
out=Path(__file__).resolve().parents[2]/'build/tunnel-trio'
(out/'tdt-fit.json').write_text(json.dumps(dict(frames=frames,previous=solve(True),fit=solve(False)),indent=2))
