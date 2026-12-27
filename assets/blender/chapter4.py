"""Detailed chapter 4 assets. Loaded by build_assets.py with its mesh helpers."""
import bmesh


def chapter4_materials():
    global KERB
    KERB=mat('ProtectiveMetal',(.25,.27,.25),.48,.62)


def c4_mesh(name,vertices,faces,material,parent):
    mesh=bpy.data.meshes.new(name);mesh.from_pydata(vertices,[],faces);mesh.update()
    obj=bpy.data.objects.new(name,mesh);bpy.context.collection.objects.link(obj);finish(obj,name,material,parent)
    bm=bmesh.new();bm.from_mesh(mesh);bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces));bm.to_mesh(mesh);bm.free()
    uv=mesh.uv_layers.new(name='FieldUV')
    for face in mesh.polygons:
        for index in face.loop_indices:
            v=mesh.vertices[mesh.loops[index].vertex_index].co;uv.data[index].uv=(v.x*.4,v.y*.4)
    return obj


def c4_local_prism(name,points,depth,material,parent,axis='z',offset=0,bevel=0):
    """Closed prism from a 2D outline, extruded along a local axis ('x','y' or 'z')."""
    n=len(points);vertices=[]
    for h in (offset,offset+depth):
        for a,b in points:
            vertices.append({'z':(a,b,h),'x':(h,a,b),'y':(a,h,b)}[axis])
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    obj=c4_mesh(name,vertices,faces,material,parent)
    if bevel:
        modifier=obj.modifiers.new('MachinedEdges','BEVEL');modifier.width=bevel;modifier.segments=2;modifier.limit_method='ANGLE'
        bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def c4_ring(name,r_in,r_out,depth,material,parent,offset=0,segments=48,start=0,sweep=math.tau):
    """Annulus (or arc band) in the local YZ plane, extruded along +X from offset."""
    closed=sweep>=math.tau-1e-9;count=segments if closed else segments+1
    vertices=[];faces=[]
    for h in (offset,offset+depth):
        for r in (r_in,r_out):
            for i in range(count):
                a=start+sweep*i/segments;vertices.append((h,r*math.cos(a),r*math.sin(a)))
    m=count
    def v(layer,ring,i):return layer*2*m+ring*m+i%m
    for i in range(segments):
        j=i+1
        faces.append((v(1,0,i),v(1,1,i),v(1,1,j),v(1,0,j)))
        faces.append((v(0,0,j),v(0,1,j),v(0,1,i),v(0,0,i)))
        faces.append((v(0,1,i),v(0,1,j),v(1,1,j),v(1,1,i)))
        if r_in>0:faces.append((v(0,0,j),v(0,0,i),v(1,0,i),v(1,0,j)))
    if not closed:
        for i in (0,segments):
            faces.append((v(0,0,i),v(1,0,i),v(1,1,i),v(0,1,i)))
    return c4_mesh(name,vertices,faces,material,parent)


def c4_strip(name,points,width,depth,material,parent,offset=0,closed=False):
    """Flat lamp/paint strip following a YZ polyline, extruded along +X."""
    vertices=[];faces=[]
    pairs=list(zip(points,points[1:]+([points[0]] if closed else [])))
    for a,b in pairs:
        dy,dz=b[0]-a[0],b[1]-a[1];length=math.hypot(dy,dz)
        if length<1e-6:continue
        oy,oz=-dz/length*width/2,dy/length*width/2;i=len(vertices)
        quad=[(a[0]+oy,a[1]+oz),(b[0]+oy,b[1]+oz),(b[0]-oy,b[1]-oz),(a[0]-oy,a[1]-oz)]
        for h in (offset,offset+depth):vertices.extend((h,y,z) for y,z in quad)
        faces.extend([(i+3,i+2,i+1,i),(i+4,i+5,i+6,i+7),(i,i+1,i+5,i+4),(i+1,i+2,i+6,i+5),(i+2,i+3,i+7,i+6),(i+3,i,i+4,i+7)])
    return c4_mesh(name,vertices,faces,material,parent)


def c4_text_x(text,size,location,material,parent,depth=.002):
    """Text facing +X, used for small printed and lamp logos."""
    curve=bpy.data.curves.new('Logo','FONT');curve.body=text;curve.size=size;curve.align_x='CENTER';curve.align_y='CENTER';curve.extrude=depth
    obj=bpy.data.objects.new('Logo',curve);bpy.context.collection.objects.link(obj)
    obj.parent=parent;obj.location=location;obj.rotation_euler=(math.pi/2,0,math.pi/2);curve.materials.append(material)
    bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.objects.active=obj;obj.select_set(True);bpy.ops.object.convert(target='MESH');obj.select_set(False)
    return obj


def energy_unit(name,parent,location=(0,0,0),rotation=(0,0,0),core=None):
    """Figure 4-37: 150 mm unit, Ø95 top cap, Ø80 base, six Ø5 rods round a Ø60 core."""
    unit=empty(name,parent);unit.location=location;unit.rotation_euler=rotation
    shell=globals().get('UNIT_SHELL') or KERB
    bpy.ops.mesh.primitive_cone_add(vertices=24,radius1=.040,radius2=.0425,depth=.025,location=(0,0,.0125))
    finish(bpy.context.object,'UnitBase',shell,unit,.003)
    cyl('UnitLowerCollar',.0455,.015,(0,0,.0325),shell,unit,vertices=24)
    cyl('UnitTopCap',.0475,.03,(0,0,.135),shell,unit,vertices=24)
    cyl('UnitUpperCollar',.0455,.012,(0,0,.114),shell,unit,vertices=24)
    cyl('UnitCore',.030,.068,(0,0,.074),core or WHITE,unit,vertices=20)
    for i in range(6):
        a=i*math.tau/6;cyl('UnitRod',.0025,.072,(.034*math.cos(a),.034*math.sin(a),.074),STEEL,unit,vertices=8)
    for i in range(4):
        a=i*math.tau/4+math.pi/4;box('UnitKey',(.006,.004,.012),(.047*math.cos(a),.047*math.sin(a),.135),DARK,unit,0).rotation_euler[2]=a
    return unit


def chapter4_rune_face():
    """One lamp face of the energy mechanism: hub, five lamp arms and Ø300 targets.
    +X faces the team, arm 0 points up at zero rotor angle; lamps are per-arm meshes."""
    reset();root=empty('RuneFace');rotor=empty('RuneRotor',root)
    frame=mat('RuneFrameGraphite',(.035,.04,.045),.35,.55)
    face=mat('RuneTargetFace',(.06,.065,.07),.1,.8)
    groove=mat('RuneTargetRing',(.11,.115,.12),.2,.6)
    lamp=lambda n:mat(n,(.85,.15,.12),0,.4,2.5)
    lamps={k:lamp(k) for k in ('TeamRuneFrame','TeamRuneArrow','TeamRuneTarget','TeamRuneRing','TeamRuneLogo')}
    cyl('RuneShaftStub',.035,.20,(-.15,0,0),STEEL,rotor,(0,math.pi/2,0),24)
    hub=[(.13*math.cos(a),.13*math.sin(a)) for a in [k*math.tau/10+math.pi/10 for k in range(10)]]
    c4_local_prism('RuneHub',hub,.065,frame,rotor,'x',-.05,.006)
    c4_local_prism('RuneHubCap',[(.09*math.cos(a),.09*math.sin(a)) for a in [k*math.tau/10 for k in range(10)]],.012,groove,rotor,'x',.015)
    cyl('RuneLogoDisc',.053,.006,(.030,0,0),DARK,rotor,(0,math.pi/2,0),40)
    c4_text_x('R',.07,(.0335,0,-.002),lamps['TeamRuneLogo'],rotor)
    c4_ring('RuneHubLamp',.095,.103,.004,lamps['TeamRuneFrame'],rotor,.015,40)
    for k in range(10):
        a=k*math.tau/10;cyl('HubBolt',.006,.006,(.027,.112*math.cos(a),.112*math.sin(a)),STEEL,rotor,(0,math.pi/2,0),8)
    for i in range(5):
        arm=empty(f'RuneArm_{i}',rotor);arm.rotation_euler[0]=i*math.tau/5
        # Tapered rails from the hub to the target housing (figure 4-30: 60/136 mm).
        for side in (-1,1):
            inner=[(side*.040,.12),(side*.066,.53)];outer=[(side*.064,.12),(side*.090,.53)]
            c4_local_prism('ArmRail',[inner[0],inner[1],outer[1],outer[0]] if side>0 else [outer[0],outer[1],inner[1],inner[0]],.034,frame,arm,'x',-.022)
            c4_strip('ArmRailLamp',[(side*.052,.13),(side*.078,.52)],.009,.004,lamps['TeamRuneFrame'],arm,.012)
        c4_local_prism('ArmChannel',[(-.042,.12),(.042,.12),(.068,.53),(-.068,.53)],.012,face,arm,'x',-.016)
        for z,w in ((.26,.050),(.40,.060)):box('ArmTie',(.026,2*w+.02,.02),(-.004,0,z),frame,arm,.002)
        box('ArmRoot',(.05,.13,.05),(-.012,0,.115),frame,arm,.006)
        for k,z in enumerate((.19,.27,.35,.43)):
            chevron=empty(f'RuneArrow_{i}_{k}',arm)
            for side in (-1,1):beam('ArrowBar',(-.004,side*.022,z-.012),(-.004,0,z+.012),.007,lamps['TeamRuneArrow'],chevron)
        housing=[(-.186,.58),(-.186,.80),(-.15,.871),(.15,.871),(.186,.80),(.186,.58),(.12,.529),(-.12,.529)]
        c4_local_prism('TargetHousing',housing,.037,frame,arm,'x',-.025,.004)
        inset=[(y*.94,.70+(z-.70)*.94) for y,z in housing]
        c4_strip('HousingLamp',inset,.010,.004,lamps['TeamRuneFrame'],arm,.012,closed=True)
        target=empty(f'RuneTarget_{i}',arm);target.location=(0,0,.70)
        cyl('TargetPlate',.154,.010,(.017,0,0),face,target,(0,math.pi/2,0),48)
        for k in range(1,11):c4_ring('ScoreRing',.015*k-.0018,.015*k,.002,groove,target,.022,40)
        for r0,r1 in ((.020,.035),(.055,.075),(.135,.150)):c4_ring('HitMarker',r0,r1,.0025,lamps['TeamRuneTarget'],target,.0245,40)
        for k in range(4):
            a=k*math.pi/2;mid=.105
            spoke=box('HitMarkerSpoke',(.0025,.024,.06),(.0257,mid*math.cos(a),mid*math.sin(a)),lamps['TeamRuneTarget'],target,0);spoke.rotation_euler[0]=a-math.pi/2
        c4_ring('ActivatedRing',.140,.154,.0026,lamps['TeamRuneRing'],target,.0244,48)
        cyl('ActivatedDot',.012,.003,(.0258,0,0),lamps['TeamRuneRing'],target,(0,math.pi/2,0),16)
    export('rune-ch4v2')


def chapter4_tech_core():
    """Technology core and its 6-axis mount in the assembly frame of 5.3.3
    (origin on the pedestal face, +X toward the engineer, Z up). Animated nodes:
    CoreCarriage (x, y), CoreLift (z), CoreYaw (theta), CorePitch (phi), CoreRoll (alpha)."""
    reset();root=empty('TechCore')
    shell=mat('CoreShell',(.30,.31,.29),.25,.55)
    lamp=mat('TeamCoreLamp',(.85,.15,.12),0,.4,2.5)
    carriage=empty('CoreCarriage',root);carriage.location=(0,0,.30)
    box('CarriagePlate',(.15,.15,.02),(0,0,.01),STEEL,carriage,.004)
    for sx in (-1,1):
        for sy in (-1,1):box('CarriageBlock',(.035,.03,.018),(sx*.05,sy*.06,-.002),DARK,carriage,.003)
    box('OuterColumn',(.075,.075,.23),(0,0,.135),DARK,carriage,.008)
    box('ColumnCollar',(.09,.09,.02),(0,0,.25),STEEL,carriage,.003)
    lift=empty('CoreLift',carriage);lift.location=(0,0,.30)
    box('InnerColumn',(.052,.052,.42),(0,0,-.21),STEEL,lift,.004)
    cyl('YawBearing',.055,.025,(0,0,.0125),DARK,lift,vertices=24)
    yaw=empty('CoreYaw',lift);yaw.location=(0,0,.025)
    box('ForkBase',(.06,.20,.02),(0,0,.01),DARK,yaw,.004)
    for side in (-1,1):
        c4_local_prism('ForkCheek',[(-.03,0),(.03,0),(.022,.09),(-.022,.09)],.014,DARK,yaw,'y',side*.093-.007)
        cyl('PitchMotor',.032,.024,(0,side*.112,.075),STEEL,yaw,(math.pi/2,0,0),20)
    pitch=empty('CorePitch',yaw);pitch.location=(0,0,.075)
    roll=empty('CoreRoll',pitch)
    # Head: entry face at +X 0.10 from the pitch/roll centre; bore Ø95 with a 35 mm slot (figure 5-7).
    # The unit slides toward local -Y (the viewer's +Z), matching the engine's slide axis.
    c4_local_prism('CoreHead',[(-.155,-.08),(.085,-.08),(.085,.08),(-.155,.08)],.17,shell,roll,'x',-.10,.012)
    cyl('RollDrive',.045,.05,(-.115,0,0),DARK,roll,(0,math.pi/2,0),24)
    cyl('EntryBore',.0475,.004,(.0705,0,0),DARK,roll,(0,math.pi/2,0),32)
    box('EntrySlot',(.004,.135,.035),(.0705,-.0675,0),DARK,roll,0)
    c4_ring('EntryLamp',.052,.060,.003,lamp,roll,.0705,40)
    for side in (-1,1):box('HeadSideLamp',(.12,.003,.012),(0,.035,side*.0815),lamp,roll,0)
    box('HeadLabel',(.002,.05,.02),(.0705,.05,.055),WHITE,roll,0)
    energy_unit('CoreUnit',roll,(.07,0,0),(0,-math.pi/2,0))
    export('tech-core-ch4v2')


def chapter4_energy_unit():
    reset();root=empty('EnergyUnit');energy_unit('CarriedEnergyUnit',root,(0,0,0))
    export('energy-unit-ch4')


def c4_frustum(name,bottom,top,z0,z1,material,parent,bevel=0):
    """Closed solid between two horizontal outlines (same vertex count, counter-clockwise)."""
    n=len(bottom);vertices=[(x,y,z0) for x,y in bottom]+[(x,y,z1) for x,y in top]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    obj=c4_mesh(name,vertices,faces,material,parent)
    if bevel:
        modifier=obj.modifiers.new('MachinedEdges','BEVEL');modifier.width=bevel;modifier.segments=2;modifier.limit_method='ANGLE'
        bpy.context.view_layer.objects.active=obj;bpy.ops.object.modifier_apply(modifier=modifier.name)
    return obj


def c4_panel(name,quad,thickness,material,parent):
    """Thin plate from four points (counter-clockwise seen from outside), thickened inward."""
    a,b,c,d=[Vector(p) for p in quad];normal=(b-a).cross(d-a).normalized()
    inner=[p-normal*thickness for p in (a,b,c,d)]
    vertices=[tuple(p) for p in (a,b,c,d)]+[tuple(p) for p in inner]
    faces=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
    return c4_mesh(name,vertices,faces,material,parent)


def base_outline(apothem_face,reach,scale=1.0):
    """Chamfered-triangle hexagon of the base: armour faces at k*120 deg with half-width
    `reach`; the corners between them are the fixed pillar faces."""
    points=[]
    for k in range(3):
        a=k*math.tau/3;c,s_=math.cos(a),math.sin(a)
        for t in (-reach,reach):points.append(((apothem_face*c-t*s_)*scale,(apothem_face*s_+t*c)*scale))
    return points


def chapter4_base():
    """Figures 4-9/4-10/4-11 and match footage. Closed: a hexagonal truncated pyramid; three
    armour faces are pairs of half-shells meeting at a lit slit, three corner faces are fixed
    pillars with light strips. Open: each half-shell swings out about its corner hinge
    (nodes BaseShell_<face>_<side>, extras swing=+-1), exposing the core and the large armour
    modules 287 mm above the pedestal. The dart-detection module tops it, tilted 27.5 deg."""
    reset();root=empty('Base')
    geometry=CONFIG['simulation_assumptions']['structure_geometry']
    shell=mat('TeamPrimaryShell',(.06,.065,.075),.35,.45)
    graphite=mat('BaseGraphite',(.035,.038,.045),.4,.5)
    panel=mat('BaseInnerPanel',(.12,.125,.135),.3,.55)
    green=mat('DartGuideGreen',(.2,1.,.25),0,.3,6)
    R,H,TOP=.43,.86,.155  # face apothem at the foot, shell top height, apothem at the top
    # Foot plinth and skirt.
    c4_frustum('BaseFoot',base_outline(R+.06,.29),base_outline(R+.045,.285),0,.07,graphite,root,.006)
    c4_frustum('BaseSkirt',base_outline(R+.02,.275),base_outline(R-.01,.26),.07,.12,shell,root,.004)
    # Core: tapered body inside the shells, its faces carrying the lit column and the large armour.
    core_bottom=base_outline(.30,.17);core_top=base_outline(.11,.07)
    c4_frustum('BaseCore',core_bottom,core_top,.12,H+.02,graphite,root,.004)
    for k in range(3):
        a=k*math.tau/3;n=Vector((math.cos(a),math.sin(a),0));t=Vector((-math.sin(a),math.cos(a),0))
        # Lit column seen through the slit (red/blue light in footage) running up the core face.
        core_r=lambda z:.30-.19*(z-.12)/(H+.02-.12)
        lo=n*(core_r(.20)+.003)+Vector((0,0,.20));hi=n*(core_r(H-.04)+.003)+Vector((0,0,H-.04))
        for w,mat_,off in ((.05,GLOW,.004),(.09,panel,.0)):
            c4_panel('CoreLight' if mat_ is GLOW else 'CoreLightBezel',[lo-t*w/2+n*off,lo+t*w/2+n*off,hi+t*w/2*.6+n*off,hi-t*w/2*.6+n*off],.01,mat_,root)
        # Large armour module (figure 4-11 [1]) on the core face, tilted 15 deg.
        mount=empty('LowerArmor_'+str(k),root);mount.location=(.317*n.x,.317*n.y,geometry['base_lower_center_above_pedestal_m'])
        mount.rotation_euler=(0,-math.radians(15),a)
        box('LargeArmorFrame',(.04,.27,.165),(-.006,0,0),graphite,mount,.006)
        box('LargeArmorFace',(.01,.23,.125),(.016,0,0),panel,mount,.003)
        for side in (-1,1):box('ArmorLight',(.012,.012,.09),(.018,side*.122,0),GLOW,mount,.002)
        box('WeakSpot',(.003,.010,.010),(.022,0,0),WHITE,mount)
        # Fixed corner pillar face between armour faces k and k+1, with edge light strips.
        b=a+math.tau/6;m=Vector((math.cos(b),math.sin(b),0));u=Vector((-math.sin(b),math.cos(b),0))
        # Top hexagon closes with the shells' top corners (face apothem .155, half-width .0955).
        foot_r,top_r,half_foot,half_top=.444,.16,.235,.085
        quad=[m*foot_r-u*half_foot+Vector((0,0,.12)),m*foot_r+u*half_foot+Vector((0,0,.12)),m*top_r+u*half_top+Vector((0,0,H)),m*top_r-u*half_top+Vector((0,0,H))]
        c4_panel('CornerPillar',quad,.05,shell,root)
        for side in (-1,1):
            e0=m*(foot_r+.004)+u*side*(half_foot-.035)+Vector((0,0,.16));e1=m*(top_r+.004)+u*side*(half_top-.02)+Vector((0,0,H-.06))
            d=(e1-e0).normalized();w=u*.013
            c4_panel('CornerLight',[e0-w,e0+w,e1+w,e1-w] if side>0 else [e0+w,e0-w,e1-w,e1+w],.006,GLOW,root)
        logo=c4_text_x('R',.11,(0,0,0),WHITE,root);logo.name='CornerLogo_'+str(k)
        logo.location=tuple(m*(foot_r-.038)+Vector((0,0,.24)));logo.rotation_euler=(math.pi/2-math.radians(20),0,b+math.pi/2)
        # Two half-shells per armour face, hinged at the corner ends.
        for side_index,side in enumerate((-1,1)):
            hinge=empty(f'BaseShell_{k}_{side_index}',root);hinge['swing']=side
            foot=n*R+t*side*.265;hinge.location=(foot.x,foot.y,.08);hinge.rotation_euler[2]=a
            # In the hinge frame: +x out of the face, +y along the face; the shell runs back toward the slit.
            slit,top_reach,top_slit=.022,.0955,.012
            local=[Vector((0,0,0)),Vector((0,-side*(.265-slit),0)),Vector((TOP-R,-side*(.265-top_slit),H-.08)),Vector((TOP-R,-side*(.265-top_reach),H-.08))]
            quad=local if side<0 else [local[1],local[0],local[3],local[2]]
            c4_panel('ShellPanel',quad,.03,shell,hinge)
            # Faceted inner rib and the shell's edge light along its outer corner edge.
            e0=local[0]+Vector((.004,-side*.018,.06));e1=local[3]+Vector((.004,side*.018,-.05))
            w=Vector((0,.011,0))
            c4_panel('ShellLight',[e0-w,e0+w,e1+w,e1-w] if side<0 else [e0+w,e0-w,e1-w,e1+w],.005,GLOW,hinge)
            g0=local[1]*.55+local[0]*.45+Vector((.003,0,.05));g1=local[2]*.55+local[3]*.45+Vector((.003,0,-.08))
            c4_panel('ShellGroove',[g0-w*.4,g0+w*.4,g1+w*.4,g1-w*.4] if side<0 else [g0+w*.4,g0-w*.4,g1-w*.4,g1+w*.4],.004,graphite,hinge)
    # Neck, top armour (42 mm only) and the dart-detection module tilted 27.5 deg.
    cyl('BaseNeck',.075,.20,(0,0,H+.09),graphite,root,vertices=6)
    for k in range(3):
        a=k*math.tau/3
        top=empty('TopArmor_'+str(k),root);top.location=(.095*math.cos(a),.095*math.sin(a),geometry['base_top_center_above_pedestal_m']);top.rotation_euler[2]=a
        box('SmallArmor',(.012,.135,.125),(0,0,0),panel,top,.004)
        for side in (-1,1):box('SmallArmorLight',(.012,.008,.07),(.004,side*.072,0),GLOW,top,.001)
    dart=empty('DartModule',root);dart.location=(0,0,1.12);dart.rotation_euler=(0,math.radians(27.5),0)
    box('DartBar',(.11,.98,.07),(0,0,0),graphite,dart,.008)
    for side in (-1,1):
        box('DartBarCap',(.12,.06,.09),(0,side*.46,.005),shell,dart,.006)
        box('DartBarLight',(.004,.32,.012),(.057,side*.24,.01),GLOW,dart,.001)
    box('DartHousing',(.14,.20,.13),(0,0,.0),shell,dart,.008)
    cyl('DartGuideLight',.0275,.012,(.075,0,-.01),green,dart,(0,math.pi/2,0),24)
    box('DartSensor',(.006,.08,.03),(.073,0,.045),GLASS,dart,.002)
    export('base-ch4')


def chapter4_outpost():
    """Figure 4-32. A tapered black tower on a 50 mm pedestal; the front carries the light strip
    (571-1110 mm). The rotating collar (ArmorRotor) holds three armour modules on arms at
    1116/1216/1316 mm: engine face k sits at Blender angle -k*120 deg (glTF mirrors Y).
    The dart-detection housing with its green guide light tops the tower at 1446-1578 mm."""
    reset();root=empty('Outpost');rotor=empty('ArmorRotor',root)
    geometry=CONFIG['simulation_assumptions']['structure_geometry']
    shell=mat('TeamPrimaryShell',(.06,.065,.075),.35,.45)
    graphite=mat('OutpostGraphite',(.035,.038,.045),.4,.5)
    panel=mat('OutpostArmorPanel',(.12,.125,.135),.3,.55)
    green=mat('DartGuideGreen',(.2,1.,.25),0,.3,6)
    ring=[(.33*math.cos(a),.33*math.sin(a)) for a in [k*math.tau/8+math.tau/16 for k in range(8)]]
    c4_frustum('OutpostPedestal',ring,[(x*.96,y*.96) for x,y in ring],0,.05,KERB,root,.006)
    # Regular hexagons with a flat face toward +x (engine face 0), given by apothem.
    hexa=lambda apothem:[(apothem/math.cos(math.pi/6)*math.cos(a),apothem/math.cos(math.pi/6)*math.sin(a)) for a in [math.pi/6+k*math.tau/6 for k in range(6)]]
    c4_frustum('OutpostSkirt',hexa(.19),hexa(.17),.05,.57,graphite,root,.006)
    c4_frustum('OutpostTower',hexa(.15),hexa(.10),.57,1.44,shell,root,.006)
    tower=lambda z:.15-.05*(z-.57)/(1.44-.57)
    # Front light strip and its bezel (engine face 0 points along +x at zero rotation).
    for w,material,off in ((.05,graphite,.002),(.024,GLOW,.006)):
        lo=Vector((tower(.571)+off,0,.571));hi=Vector((tower(1.11)+off,0,1.11))
        c4_panel('TowerLight' if material is GLOW else 'TowerLightBezel',[lo+Vector((0,-w/2,0)),lo+Vector((0,w/2,0)),hi+Vector((0,w/2,0)),hi+Vector((0,-w/2,0))],.012,material,root)
    box('SkirtPanel',(.012,.16,.3),(.182,0,.3),panel,root,.004)
    c4_text_x('R',.08,(.19,0,.40),WHITE,root)
    # Rotating collar with three staggered armour modules.
    cyl('RotorCollar',.155,.30,(0,0,1.215),graphite,rotor,vertices=24)
    for z in (1.075,1.355):cyl('RotorBand',.158,.012,(0,0,z),STEEL,rotor,vertices=24)
    for k,z in enumerate(geometry['outpost_middle_center_m']):
        a=-k*math.tau/3;c,s_=math.cos(a),math.sin(a)
        beam('RotorArm',(.15*c,.15*s_,z),(.245*c,.245*s_,z),.04,graphite,rotor)
        module=empty(f'OutpostArmor_{k}',rotor);module.location=(.2765*c,.2765*s_,z);module.rotation_euler[2]=a
        box('ArmorFrame',(.035,.21,.16),(-.008,0,0),graphite,module,.006)
        box('ArmorPanel',(.012,.17,.125),(.012,0,0),panel,module,.003)
        for side in (-1,1):box('ArmorLight',(.012,.012,.09),(.014,side*.098,0),GLOW,module,.002)
        box('WeakSpot',(.003,.010,.010),(.019,0,0),WHITE,module)
    # Dart-detection housing on top: small 42 mm armour on three sides, green guide light in front.
    box('TopHousing',(.21,.21,.135),(0,0,1.51),shell,root,.01)
    box('TopCap',(.17,.17,.03),(0,0,1.593),graphite,root,.006)
    for k in range(3):
        a=-k*math.tau/3
        top=empty(f'OutpostTopArmor_{k}',root);top.location=(.095*math.cos(a)*1.11,.095*math.sin(a)*1.11,geometry['outpost_top_center_m']);top.rotation_euler[2]=a
        box('SmallArmor',(.01,.12,.1),(0,0,0),panel,top,.003)
    cyl('DartGuideLight',.0275,.012,(.112,0,1.446),green,root,(0,math.pi/2,0),24)
    export('outpost-ch4')
