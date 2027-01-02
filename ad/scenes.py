"""Cinematic shots for the quiz ad. All geometry, materials and light are procedural.
usage: python scenes.py <petra|jerash|amra> <outdir> <w> <h> <samples> <f0> <f1> [step]"""
import bpy, sys, os, math, time
import numpy as np
from math import sin, cos, pi, radians
from mathutils import Vector

FPS = 24
LEN = {"petra": 120, "jerash": 84, "amra": 84}
rng = np.random.default_rng(7)

# ---------- noise ----------
def _h(i, j, k, s):
    n = (i*374761393 + j*668265263 + k*2147483647 + s*1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.0
def vnoise(x, y, z, s=0):
    x, y, z = np.broadcast_arrays(x, y, z)
    i, j, k = (np.floor(a).astype(np.int64) for a in (x, y, z))
    u, v, w = x-i, y-j, z-k
    u, v, w = (a*a*(3-2*a) for a in (u, v, w))
    r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                r = r + _h(i+a, j+b, k+c, s)*(u if a else 1-u)*(v if b else 1-v)*(w if c else 1-w)
    return r*2-1
def fbm(x, y, z, o=5, s=0):
    r, a = 0, .5
    for n in range(o):
        r = r + a*vnoise(x*2**n, y*2**n, z*2**n, s+n); a *= .5
    return r
def sstep(a, b, x):
    t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)

# ---------- mesh helpers ----------
def mesh(name, v, f, mat, smooth=False):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], f); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    if smooth: me.polygons.foreach_set("use_smooth", [True]*len(me.polygons))
    return ob
def grid(name, P, mat, smooth=True):
    n, m = P.shape[:2]
    idx = np.arange(n*m).reshape(n, m)
    f = np.stack([idx[:-1, :-1], idx[1:, :-1], idx[1:, 1:], idx[:-1, 1:]], -1).reshape(-1, 4)
    return mesh(name, P.reshape(-1, 3).tolist(), f.tolist(), mat, smooth)
class B:
    """batches boxes / lathes / prisms into one mesh"""
    def __init__(s): s.v, s.f = [], []
    def add(s, v, f):
        o = len(s.v); s.v += v; s.f += [tuple(i+o for i in q) for q in f]
    def box(s, x0, x1, y0, y1, z0, z1, rot=0, c=(0, 0)):
        v = [(x, y, z) for z in (z0, z1) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]
        if rot or c != (0, 0):
            v = [(c[0]+x*cos(rot)-y*sin(rot), c[1]+x*sin(rot)+y*cos(rot), z) for x, y, z in v]
        s.add(v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    def lathe(s, cx, cy, prof, n=28, a0=0, a1=2*pi, flute=0):
        v, f = [], []
        full = abs(a1-a0-2*pi) < 1e-6; k = n if full else n+1
        for r, z in prof:
            for i in range(k):
                a = a0+(a1-a0)*i/n
                rr = r*(1-flute*(i % 2)) ; v.append((cx+rr*cos(a), cy+rr*sin(a), z))
        for j in range(len(prof)-1):
            for i in range(n):
                a, b = j*k+i, j*k+(i+1) % k
                f.append((a, b, b+k, a+k))
        s.add(v, f)
    def prism(s, pts, y0, y1):
        n = len(pts)
        v = [(x, y0, z) for x, z in pts]+[(x, y1, z) for x, z in pts]
        s.add(v, [tuple(range(n)), tuple(range(2*n-1, n-1, -1))]+[(i, i+n, (i+1) % n+n, (i+1) % n) for i in range(n)])
    def obj(s, name, mat, bevel=0, smooth=False):
        ob = mesh(name, s.v, s.f, mat, smooth)
        bpy.context.view_layer.objects.active = ob
        if bevel:
            m = ob.modifiers.new("b", "BEVEL"); m.width = bevel; m.segments = 2; m.limit_method = "ANGLE"
        return ob

def column(b, x, y, z0, z1, r, flute=0, cap=True):
    h = z1-z0
    b.box(x-r*1.5, x+r*1.5, y-r*1.5, y+r*1.5, z0, z0+r*.5)
    b.lathe(x, y, [(r*1.42, z0+r*.5), (r*1.46, z0+r*.65), (r*1.4, z0+r*.8), (r*1.15, z0+r*.95), (r*1.25, z0+r*1.1), (r*1.02, z0+r*1.25)])
    zc = z1-r*2.5 if cap else z1
    b.lathe(x, y, [(r, z0+r*1.2), (r*.99, z0+h*.4), (r*.88, zc)], 40, flute=flute)
    if cap:
        b.lathe(x, y, [(r*.88, zc), (r*1.02, zc+r*.1), (r*.9, zc+r*.2), (r*.98, zc+r*.9), (r*1.15, zc+r*1.6), (r*1.45, zc+r*2.1), (r*1.2, z1-r*.3)])
        for row, (za, n, out) in enumerate(((.25, 8, 1.28), (1.0, 8, 1.5))):
            for i in range(n):
                a = 2*pi*(i+row*.5)/n
                for q in range(3):
                    w = r*(.27-.05*q); ro = r*(.92+(out-.92)*(q/2)**1.7)
                    b.box(ro-r*.1, ro+r*.1, -w, w, zc+r*(za+q*.3), zc+r*(za+q*.3+.34), a, (x, y))
        b.box(x-r*1.42, x+r*1.42, y-r*1.42, y+r*1.42, z1-r*.35, z1)

# ---------- materials ----------
def stone(name, cols, band=(0, 0, 1), scale=1.0, warp=2.0, bump=.35, rough=.9, fog=None, spots=.35):
    """cols: list of (pos, rgb). fog: (rgb, density, strength)"""
    m = bpy.data.materials.new(name); m.use_nodes = True
    t = m.node_tree; N, L = t.nodes, t.links; N.clear()
    def nd(k, **kw):
        n = N.new(k)
        for a, b in kw.items(): setattr(n, a, b)
        return n
    geo = nd("ShaderNodeNewGeometry")
    nz = nd("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = .22*scale; nz.inputs["Detail"].default_value = 5
    L.new(geo.outputs["Position"], nz.inputs["Vector"])
    dot = nd("ShaderNodeVectorMath", operation="DOT_PRODUCT"); dot.inputs[1].default_value = band
    L.new(geo.outputs["Position"], dot.inputs[0])
    mad = nd("ShaderNodeMath", operation="MULTIPLY_ADD"); mad.inputs[1].default_value = warp*3.2
    L.new(nz.outputs[0], mad.inputs[0]); L.new(dot.outputs["Value"], mad.inputs[2])
    n1 = nd("ShaderNodeTexNoise", noise_dimensions="1D"); n1.inputs["Scale"].default_value = .55*scale; n1.inputs["Detail"].default_value = 7; n1.inputs["Roughness"].default_value = .62
    L.new(mad.outputs[0], n1.inputs["W"])
    ramp = nd("ShaderNodeValToRGB"); cr = ramp.color_ramp
    while len(cr.elements) > 1: cr.elements.remove(cr.elements[0])
    cr.elements[0].position = cols[0][0]; cr.elements[0].color = (*cols[0][1], 1)
    for p, c in cols[1:]:
        e = cr.elements.new(p); e.color = (*c, 1)
    L.new(n1.outputs[0], ramp.inputs[0])
    n2 = nd("ShaderNodeTexNoise"); n2.inputs["Scale"].default_value = 1.7*scale; n2.inputs["Detail"].default_value = 9; n2.inputs["Roughness"].default_value = .68
    L.new(geo.outputs["Position"], n2.inputs["Vector"])
    mr = nd("ShaderNodeMapRange"); mr.inputs[1].default_value = .3; mr.inputs[2].default_value = .7; mr.inputs[3].default_value = 1-spots; mr.inputs[4].default_value = 1+spots*.5
    L.new(n2.outputs[0], mr.inputs[0])
    mul = nd("ShaderNodeVectorMath", operation="SCALE")
    L.new(ramp.outputs[0], mul.inputs[0]); L.new(mr.outputs[0], mul.inputs["Scale"])
    n3 = nd("ShaderNodeTexNoise"); n3.inputs["Scale"].default_value = 9*scale; n3.inputs["Detail"].default_value = 8; n3.inputs["Roughness"].default_value = .7
    L.new(geo.outputs["Position"], n3.inputs["Vector"])
    ad = nd("ShaderNodeMath", operation="MULTIPLY_ADD"); ad.inputs[1].default_value = .4
    L.new(n3.outputs[0], ad.inputs[0]); L.new(n2.outputs[0], ad.inputs[2])
    bp = nd("ShaderNodeBump"); bp.inputs["Strength"].default_value = bump; bp.inputs["Distance"].default_value = .25
    L.new(ad.outputs[0], bp.inputs["Height"])
    bs = nd("ShaderNodeBsdfPrincipled"); bs.inputs["Roughness"].default_value = rough
    L.new(mul.outputs[0], bs.inputs["Base Color"]); L.new(bp.outputs[0], bs.inputs["Normal"])
    out = nd("ShaderNodeOutputMaterial"); sh = bs.outputs[0]
    if fog: sh = add_fog(t, sh, fog)
    L.new(sh, out.inputs[0])
    return m
def add_fog(t, sh, fog):
    """distance haze for camera rays: far cheaper than a real volume"""
    N, L = t.nodes, t.links; col, dens, st = fog
    lp = N.new("ShaderNodeLightPath")
    e = N.new("ShaderNodeMath"); e.operation = "MULTIPLY"; e.inputs[1].default_value = -dens; L.new(lp.outputs["Ray Length"], e.inputs[0])
    x = N.new("ShaderNodeMath"); x.operation = "EXPONENT"; L.new(e.outputs[0], x.inputs[0])
    o = N.new("ShaderNodeMath"); o.operation = "SUBTRACT"; o.inputs[0].default_value = 1; L.new(x.outputs[0], o.inputs[1])
    c = N.new("ShaderNodeMath"); c.operation = "MULTIPLY"; L.new(o.outputs[0], c.inputs[0]); L.new(lp.outputs["Is Camera Ray"], c.inputs[1])
    em = N.new("ShaderNodeEmission"); em.inputs[0].default_value = (*col, 1); em.inputs[1].default_value = st
    mx = N.new("ShaderNodeMixShader"); L.new(c.outputs[0], mx.inputs[0]); L.new(sh, mx.inputs[1]); L.new(em.outputs[0], mx.inputs[2])
    return mx.outputs[0]
def plain(name, col, rough=.9, emit=0, fog=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree
    b = t.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*col, 1); b.inputs["Roughness"].default_value = rough
    if emit: b.inputs["Emission Color"].default_value = (*col, 1); b.inputs["Emission Strength"].default_value = emit
    if fog:
        t.links.new(add_fog(t, b.outputs[0], fog), t.nodes["Material Output"].inputs[0])
    return m

def sun(az, el, strength, col, ang=.5):
    l = bpy.data.lights.new("sun", "SUN"); l.energy = strength; l.color = col; l.angle = radians(ang)
    o = bpy.data.objects.new("sun", l); bpy.context.collection.objects.link(o)
    d = Vector((sin(radians(az))*cos(radians(el)), cos(radians(az))*cos(radians(el)), sin(radians(el))))
    o.rotation_euler = d.to_track_quat("Z", "Y").to_euler(); return o
def point(loc, e, col, r=.2):
    l = bpy.data.lights.new("p", "POINT"); l.energy = e; l.color = col; l.shadow_soft_size = r
    o = bpy.data.objects.new("p", l); o.location = loc; bpy.context.collection.objects.link(o); return o
def sky_grad(stops, strength, stars=False):
    """vertical gradient sky, optional star field"""
    w = bpy.data.worlds.new("w"); bpy.context.scene.world = w; w.use_nodes = True
    t = w.node_tree; N, L = t.nodes, t.links
    tc = N.new("ShaderNodeTexCoord"); sp = N.new("ShaderNodeSeparateXYZ"); L.new(tc.outputs["Generated"], sp.inputs[0])
    r = N.new("ShaderNodeValToRGB"); cr = r.color_ramp
    while len(cr.elements) > 1: cr.elements.remove(cr.elements[0])
    cr.elements[0].position = stops[0][0]; cr.elements[0].color = (*stops[0][1], 1)
    for p, c in stops[1:]: cr.elements.new(p).color = (*c, 1)
    L.new(sp.outputs[2], r.inputs[0]); col = r.outputs[0]
    if stars:
        def addc(a, b):
            n = N.new("ShaderNodeVectorMath"); n.operation = "ADD"; L.new(a, n.inputs[0]); L.new(b, n.inputs[1]); return n.outputs[0]
        def scl(a, f):
            n = N.new("ShaderNodeVectorMath"); n.operation = "SCALE"; L.new(a, n.inputs[0]) 
            if isinstance(f, (int, float)): n.inputs["Scale"].default_value = f
            else: L.new(f, n.inputs["Scale"])
            return n.outputs[0]
        def mr(src, a, b, c, d):
            n = N.new("ShaderNodeMapRange"); L.new(src, n.inputs[0])
            for i, q in enumerate((a, b, c, d)): n.inputs[i+1].default_value = q
            return n.outputs[0]
        def mul(a, b):
            n = N.new("ShaderNodeMath"); n.operation = "MULTIPLY"; L.new(a, n.inputs[0]); L.new(b, n.inputs[1]); return n.outputs[0]
        # milky way: band around a tilted great circle, broken up by noise
        d = N.new("ShaderNodeVectorMath"); d.operation = "DOT_PRODUCT"; d.inputs[1].default_value = Vector((.80, -.18, .42)).normalized(); L.new(tc.outputs["Generated"], d.inputs[0])
        nz = N.new("ShaderNodeTexNoise"); nz.inputs["Scale"].default_value = 3.2; nz.inputs["Detail"].default_value = 9; nz.inputs["Roughness"].default_value = .62; L.new(tc.outputs["Generated"], nz.inputs["Vector"])
        ab = N.new("ShaderNodeMath"); ab.operation = "ABSOLUTE"; L.new(d.outputs["Value"], ab.inputs[0])
        band = mr(ab.outputs[0], .30, .0, 0, 1)
        cl = mr(nz.outputs[0], .40, .72, 0, 1)
        g = mul(mul(band, band), cl)
        rgb = N.new("ShaderNodeRGB"); rgb.outputs[0].default_value = (.50, .42, .62, 1)
        col = addc(col, scl(rgb.outputs[0], mul(g, mr(nz.outputs[0], .3, .7, .25, .55))))
        for sc, size, br in ((150, .085, 5), (60, .05, 14)):
            v = N.new("ShaderNodeTexVoronoi"); v.inputs["Scale"].default_value = sc; L.new(tc.outputs["Generated"], v.inputs["Vector"])
            s = mr(v.outputs["Distance"], size, 0, 0, 1)
            sx = N.new("ShaderNodeSeparateColor"); L.new(v.outputs["Color"], sx.inputs[0])
            s = mul(s, mr(sx.outputs[0], .45, 1, 0, br))
            s = mul(s, mr(sp.outputs[2], .02, .25, 0, 1))
            w1 = N.new("ShaderNodeRGB"); w1.outputs[0].default_value = (.85, .92, 1, 1)
            col = addc(col, scl(w1.outputs[0], s))
    L.new(col, N["Background"].inputs[0]); N["Background"].inputs[1].default_value = strength

def figure(x, y, z, mat, mat2, h=1.75, face=0):
    """robed figure with a head-scarf, seen from behind"""
    b = B(); k = h/1.75
    b.lathe(0, 0, [(.30*k, 0), (.27*k, .35*k), (.235*k, .8*k), (.25*k, 1.1*k), (.25*k, 1.3*k), (.19*k, 1.42*k), (.08*k, 1.49*k)], 20)
    b.v = [(px*1.0, py*.68, pz) for px, py, pz in b.v]
    for sx in (-1, 1):
        for q in range(7):
            pass
        b.lathe(sx*.195*k, .03*k, [(.02*k, .70*k), (.075*k, .74*k), (.085*k, 1.0*k), (.08*k, 1.25*k), (.05*k, 1.38*k), (.01, 1.41*k)], 12)
    a = b.obj("robe", mat, .02, True)
    c = B(); c.lathe(0, 0, [(.20*k, 1.30*k), (.165*k, 1.42*k), (.125*k, 1.52*k), (.125*k, 1.62*k), (.10*k, 1.71*k), (.05*k, 1.755*k), (.001, 1.76*k)], 20)
    d = c.obj("scarf", mat2, 0, True)
    e = B(); e.lathe(0, 0, [(.13*k, 1.64*k), (.138*k, 1.655*k), (.13*k, 1.67*k)], 20); g = e.obj("agal", plain("ag", (.01, .01, .01)))
    for o in (d, g): o.parent = a
    a.location = (x, y, z); a.rotation_euler[2] = face
    return a

def key(ob, path, fr, val):
    setattr(ob, path, val); ob.keyframe_insert(path, frame=fr)
def linear():
    for act in bpy.data.actions:
        for lay in act.layers:
            for st in lay.strips:
                for bag in st.channelbags:
                    for fc in bag.fcurves:
                        for k in fc.keyframe_points: k.interpolation = "LINEAR"
def camera(lens, path, f_len, fstop=None, focus=None):
    """path(t)->(pos,target) sampled on every 4th frame"""
    c = bpy.data.cameras.new("c"); c.lens = lens; c.sensor_width = 36; c.sensor_fit = "HORIZONTAL"; c.clip_end = 5000
    o = bpy.data.objects.new("c", c); bpy.context.collection.objects.link(o); bpy.context.scene.camera = o
    if fstop: c.dof.use_dof = True; c.dof.aperture_fstop = fstop; c.dof.focus_distance = focus
    prev = None
    for f in range(0, f_len+5, 4):
        t = f/f_len; p, q = path(t); p = Vector(p); e = (Vector(q)-p).to_track_quat("-Z", "Y").to_euler("XYZ", prev) if prev else (Vector(q)-p).to_track_quat("-Z", "Y").to_euler()
        prev = e; o.location = p; o.rotation_euler = e; o.keyframe_insert("location", frame=f); o.keyframe_insert("rotation_euler", frame=f)
    return o
ease = lambda t: t*t*(3-2*t)

# =====================================================================
def petra():
    fog = ((1.0, .60, .36), .0030, .60)
    rose = [(.25, (.30, .105, .055)), (.38, (.56, .22, .115)), (.47, (.68, .33, .18)), (.53, (.50, .17, .10)), (.60, (.76, .44, .27)), (.70, (.60, .25, .14)), (.8, (.80, .52, .35))]
    rock = stone("rock", rose, band=(.12, .05, 1), scale=.9, warp=2.2, bump=.55, fog=fog)
    fac = stone("facade", [(p, tuple(min(1, a*1.12) for a in c)) for p, c in rose], band=(.05, 0, 1), scale=.55, warp=1.4, bump=.22, fog=fog, spots=.22)
    dark = plain("dark", (.02, .008, .005))
    # --- Treasury: front plane y=0, facing -y, 25 m wide, 39 m high ---
    b = B()
    b.box(-13, 13, -1.6, 6, -1, .45); b.box(-6, 6, -2.4, 0, -1, .2)
    b.box(-12.5, -5.4, 1.0, 7, 0, 13); b.box(5.4, 12.5, 1.0, 7, 0, 13)         # side walls
    b.box(-5.4, -2.1, 5, 7, 0, 13); b.box(2.1, 5.4, 5, 7, 0, 13); b.box(-2.1, 2.1, 5, 7, 9, 13)  # porch back wall + door
    b.box(-2.7, -2.1, 4.6, 5, .4, 9.6); b.box(2.1, 2.7, 4.6, 5, .4, 9.6); b.box(-3, 3, 4.5, 5, 9.3, 10.1)
    for x in (-11.2, -6.6, -2.5, 2.5, 6.6, 11.2): column(b, x, .15, .45, 12.6, .82)
    for z0, z1, o in ((12.6, 13.5, 0), (13.5, 14.3, .12), (14.3, 14.55, .45), (14.55, 14.9, .75)): b.box(-12.5-o, 12.5+o, -.75-o, 7, z0, z1)
    for i in range(48): x = -12.3+i*24.6/47; b.box(x-.13, x+.13, -1.1, -.7, 14.0, 14.3)
    b.prism([(-8, 14.9), (8, 14.9), (0, 17.9)], -.7, 3)                          # lower pediment
    for s in (-1, 1): b.prism([(s*8.7, 14.9), (0, 18.1), (0, 18.6), (s*9.1, 15.25)][::s], -1.35, 2)
    b.box(-12.5, 12.5, .4, 7, 14.9, 18.6); b.box(-12.8, 12.8, .1, 7, 18.6, 19.0)
    # upper order
    b.box(-12.5, 12.5, 4.2, 8, 19, 33)
    for s in (-1, 1):
        b.box(*sorted((s*5.7, s*12)), 1.1, 6, 19, 28.6)
        for x in (6.3, 11.4): column(b, s*x, .75, 19, 28.3, .6)
        for z0, z1, o in ((28.3, 29.1, 0), (29.1, 29.7, .1), (29.7, 30.1, .5)): b.box(*sorted((s*(5.5-o), s*(12.2+o))), .05-o, 6, z0, z1)
        b.prism([(s*5.0, 30.1), (s*12.7, 30.1), (s*5.0, 33.0)][::s], .1, 6)
        b.prism([(s*13, 30.1), (s*4.8, 33.1), (s*4.8, 33.6), (s*13.2, 30.5)][::-s], -.5, 6)
        b.box(*sorted((s*6.3, s*8.3)), 1.5, 4, 33.0, 38.5)
    b.lathe(0, 3.2, [(2.35, 19), (2.35, 28.3)], 40)                               # tholos
    for i in range(7): a = pi+pi*i/6; column(b, 2.9*cos(a), 3.2+2.9*sin(a), 19, 28.3, .5)
    b.lathe(0, 3.2, [(3.4, 28.3), (3.4, 29.1), (3.55, 29.1), (3.55, 29.7), (4.05, 29.8), (4.05, 30.15), (3.5, 30.3), (2.4, 32.0), (1.3, 33.4), (.8, 34.1)], 48)
    b.lathe(0, 3.2, [(.8, 34.1), (1.1, 34.3), (1.1, 34.6), (.6, 34.8), (.55, 35.1), (1.1, 35.7), (1.32, 36.5), (1.15, 37.2), (.6, 37.6), (.55, 37.8), (.85, 38.0), (.3, 38.4), (0.01, 38.7)], 32)
    # worn relief figures
    def relief(x, y, z, h):
        b.box(x-.5*h/3, x+.5*h/3, y-.25, y+.4, z, z+h*.12)
        b.lathe(x, y, [(.28*h/3, z+h*.12), (.42*h/3, z+h*.3), (.34*h/3, z+h*.55), (.5*h/3, z+h*.74), (.2*h/3, z+h*.84), (.24*h/3, z+h*.92), (.02, z+h)], 14)
    for s in (-1, 1): relief(s*8.9, .9, 3, 6); relief(s*8.85, 1.0, 20.2, 5)
    relief(0, .8, 20, 5.4)
    lit = [b.obj("treasury", fac, .07)]
    mesh("door", [(-2.3, 6.9, 0), (2.3, 6.9, 0), (2.3, 6.9, 10), (-2.3, 6.9, 10)], [(0, 1, 2, 3)], dark)
    # --- cliff with carved recess ---
    X, Z = np.meshgrid(np.linspace(-60, 60, 420), np.linspace(-1, 75, 300), indexing="ij")
    n = fbm(X*.06, 3, Z*.05, 6, 1)*7+fbm(X*.35, 9, Z*.12, 4, 5)*1.6
    edge = fbm(X*.3, 0, Z*.3, 3, 9)*.5
    inside = sstep(13.9, 13.1, np.abs(X)+edge)*sstep(41.5, 40, Z+edge)
    out = -4.5+n-sstep(34, 62, Z)*-9-np.abs(X)*.10
    Y = out*(1-inside)+7.4*inside
    cliff = grid("cliff", np.stack([X, Y, Z], -1), rock)
    # --- siq walls, camera comes down the corridor along -y ---
    for s in (-1, 1):
        Yw, Zw = np.meshgrid(np.linspace(-75, -17, 330), np.concatenate([np.linspace(-.5, 20, 150), np.linspace(20.3, 65, 90)]), indexing="ij")
        mean = 2.0*np.sin((Yw+17)*.085)*sstep(-20, -45, Yw)                       # the corridor bends
        w = 3.3+.9*np.sin(Zw*.16+s)+np.clip(Zw-22, 0, 99)*.05
        d = fbm(Yw*.10, s*7, Zw*.06, 6, 20+s)*3.2+fbm(Yw*.5, s*3, Zw*.9, 4, 30)*.55
        strata = np.abs(((Zw*.42+fbm(Yw*.05, 0, Zw*.05, 3, 3)*3) % 1)-.5)*.5
        Xw = mean+s*np.maximum(w+d*.75+strata, 1.55)
        end = sstep(-24, -17.2, Yw); Xw = Xw+s*end**3*26                          # wall opens into the plaza
        grid("siq", np.stack([Xw, Yw, Zw], -1), rock)
    sand = stone("sand", [(.3, (.50, .27, .16)), (.5, (.64, .38, .24)), (.7, (.72, .47, .31))], band=(.3, .3, 0), scale=1.4, bump=.3, fog=fog, spots=.25)
    plaza = None
    for y0, y1, n in ((-76, -19, 220), (-19, 8, 120)):
        Xg, Yg = np.meshgrid(np.linspace(-45, 45, 260), np.linspace(y0, y1, n), indexing="ij")
        plaza = grid("ground", np.stack([Xg, Yg, fbm(Xg*.25, Yg*.25, 0, 5, 40)*.28-.05], -1), sand)
    # people for scale
    a = figure(.35, -22, 0, plain("r1", (.018, .014, .014)), plain("s1", (.45, .05, .05)))
    for f in range(0, 126, 3): key(a, "location", f, (.35-.1*f/120, -22.5+f/FPS*1.05, .03*abs(sin(f*.42)))); key(a, "rotation_euler", f, (.03, 0, .05*sin(f*.42)))
    for x, y, c in ((-3.8, -7, (.5, .45, .38)), (-4.6, -6.6, (.03, .04, .09)), (5.5, -5.5, (.35, .1, .05))): figure(x, y, 0, plain("r", c), plain("s", (.6, .55, .5)), 1.7)
    linear()
    sky_grad([(0, (.95, .70, .48)), (.35, (.42, .58, .82)), (1, (.12, .28, .62))], .55)
    su = sun(222, 50, 4.3, (1, .76, .50), .6)
    # the plaza is open to the sky: let the sun reach it past the (taller than real) siq walls
    rc = bpy.data.collections.new("sunlit"); bc = bpy.data.collections.new("blockers")
    for o in lit+[cliff, plaza]: rc.objects.link(o)
    bc.objects.link(lit[0])
    for o in bpy.data.objects:
        if o.name.split(".")[0] in ("robe", "scarf") and o.name != "robe" and o.name != "scarf": rc.objects.link(o); bc.objects.link(o)
    su.light_linking.receiver_collection = rc; su.light_linking.blocker_collection = bc
    point((0, -30, 9), 900, (1, .45, .22), 3)                                     # warm bounce inside the siq
    def path(t):
        e = ease(t)*.55+t*.45
        return ((.35-.5*e, -47+22.5*e, 1.6+.6*e), (-.1+.2*e, 0, 9.5+6.5*e))
    camera(23, path, LEN["petra"])

# =====================================================================
def jerash():
    fog = ((1.0, .42, .13), .0042, 1.0)
    lime = [(.25, (.42, .30, .19)), (.45, (.66, .50, .34)), (.6, (.76, .61, .43)), (.75, (.56, .40, .26))]
    st = stone("lime", lime, band=(.2, .1, 1), scale=1.2, warp=1.2, bump=.35, fog=fog, spots=.4)
    pav = stone("pave", [(.3, (.36, .26, .18)), (.5, (.52, .39, .27)), (.7, (.60, .47, .33))], band=(.6, .4, 0), scale=1.5, bump=.25, rough=.5, fog=fog, spots=.35)
    # oval plaza colonnade
    A, C = 27, 38; n = 46; b = B(); top = {}
    for i in range(n):
        a = 2*pi*(i+.5)/n+pi/2
        x, y = A*cos(a), C*sin(a)
        if abs(x) < 4.2 and y > 0: continue
        if y < -30: continue
        broken = i in (14, 33)
        h = 3.1 if broken else 7.0
        column(b, x, y, .35, h, .46, cap=not broken)
        if not broken: top[i] = (x, y)
    for i in top:
        if i+1 in top:
            (x0, y0), (x1, y1) = top[i], top[i+1]
            d = math.hypot(x1-x0, y1-y0); r = math.atan2(y1-y0, x1-x0); c = ((x0+x1)/2, (y0+y1)/2)
            b.box(-d/2-.06, d/2+.06, -.48, .48, 7.0, 7.55, r, c); b.box(-d/2-.06, d/2+.06, -.56, .56, 7.55, 7.75, r, c)
            b.box(-d/2-.06, d/2+.06, -.75, .75, .0, .35, r, c)
    # cardo running on towards the sun
    for s in (-1, 1):
        for k in range(16):
            y = 42+k*5; column(b, s*5.6, y, .2, 8.4 if k % 5 else 5, .5, cap=bool(k % 5))
            if k % 5 and (k+1) % 5 and k < 15: b.box(s*5.6-.5, s*5.6+.5, y-.1, y+5.1, 8.4, 9.2)
    column(b, 0, 2, .9, 11.5, .62); b.box(-1.6, 1.6, .4, 3.6, 0, .5); b.box(-1.2, 1.2, .8, 3.2, .5, .9)   # central column
    b.obj("columns", st, .035)
    # fallen drums
    d = B()
    for x, y, r in ((-9, -13, .5), (-10.6, -12.2, 1.3), (10.5, -8, .2), (12, -9.5, 2.1)):
        c = B(); c.lathe(0, 0, [(.02, 0), (.5, 0), (.52, .1), (.5, .9), (.02, .9)], 24); o = c.obj("drum", st, .03); o.location = (x, y, .5); o.rotation_euler = (pi/2, 0, r)
    # curved paving slabs
    p = B(); p2 = rng.random
    for ring in range(1, 46):
        f = ring/46; m = max(8, int(2*pi*f*(A+C)/2/1.15))
        for i in range(m):
            a0, a1 = 2*pi*(i+.5*(ring % 2))/m, 2*pi*(i+.5*(ring % 2)+1)/m
            if C*f*sin((a0+a1)/2) < -36: continue
            g = .02/f/A*1.2; z = .02+p2()*.035; f0, f1 = (ring-1)/46+.0009, f-.0009
            q = [(A*ff*cos(a), C*ff*sin(a)) for ff, a in ((f0, a0+g), (f1, a0+g), (f1, a1-g), (f0, a1-g))]
            tl = (p2()-.5)*.02
            p.add([(x, y, -.2) for x, y in q]+[(x, y, z+(tl if k < 2 else -tl)) for k, (x, y) in enumerate(q)], [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)])
    p.obj("paving", pav, .012)
    Xg, Yg = np.meshgrid(np.linspace(-260, 260, 300), np.linspace(-60, 420, 300), indexing="ij")
    R = np.hypot(Xg, Yg-10); Zg = -.03+sstep(50, 300, R)*(16+34*fbm(Xg*.009, Yg*.009, 0, 5, 3))*(1-.75*np.exp(-(Xg/50)**2)) + fbm(Xg*.3, Yg*.3, 0, 3, 8)*.1*sstep(30, 45, R)
    earth = stone("earth", [(.3, (.20, .15, .07)), (.5, (.33, .24, .12)), (.7, (.42, .31, .17))], band=(.3, .3, 0), bump=.5, fog=fog)
    grid("ground", np.stack([Xg, Yg, Zg], -1), earth)
    # dry grass
    gr = B()
    for _ in range(2600):
        a = rng.random()*2*pi; k = 1.0+rng.random()**2*.35; x, y = A*k*cos(a), C*k*sin(a)
        if y < -34 or (abs(x) < 5 and y > 0): continue
        for _ in range(5):
            t = rng.random()*pi; w = .012; h = .15+rng.random()*.4; lx, ly = rng.normal(0, .12, 2); px, py = x+rng.normal(0, .12), y+rng.normal(0, .12)
            gr.add([(px-w*cos(t), py-w*sin(t), 0), (px+w*cos(t), py+w*sin(t), 0), (px+lx, py+ly, h)], [(0, 1, 2)])
    gr.obj("grass", plain("grass", (.50, .36, .13), fog=fog))
    figure(-3.2, 8, .04, plain("r1", (.03, .025, .03)), plain("s1", (.5, .42, .35)), 1.72)
    figure(-2.3, 8.3, .04, plain("r2", (.10, .03, .03)), plain("s2", (.05, .04, .04)), 1.6)
    sky_grad([(0, (1.0, .36, .08)), (.06, (1.0, .40, .12)), (.18, (.72, .30, .20)), (.42, (.20, .17, .34)), (1, (.05, .08, .24))], .85)
    sun(-16, 8.5, 9, (1, .56, .24), .8)
    dm = bpy.data.materials.new("disc"); dm.use_nodes = True; nt = dm.node_tree; nt.nodes.clear()
    e = nt.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = (1, .62, .22, 1); e.inputs[1].default_value = 14; oo = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(e.outputs[0], oo.inputs[0])
    s = B(); s.lathe(0, 0, [(24*cos(a), 24*sin(a)) for a in np.linspace(-pi/2, pi/2, 20)], 32); so = s.obj("sundisc", dm, 0, True)
    so.location = (2000*sin(radians(-16)), 2000*cos(radians(-16)), 2000*math.tan(radians(8.5)))
    for at in ("visible_diffuse", "visible_glossy", "visible_shadow"): setattr(so, at, False)
    camera(21, lambda t: ((20.6-3.6*t, -14+6.5*t, 1.15+.75*ease(t)), (3.5-4*t, 26, 7.2-.4*t)), LEN["jerash"])

# =====================================================================
def amra():
    fog = ((.10, .13, .26), .004, .35)
    st = stone("lime", [(.25, (.40, .27, .17)), (.45, (.58, .41, .27)), (.6, (.68, .51, .35)), (.75, (.50, .34, .21))], band=(.1, .1, 1), scale=1.6, warp=.8, bump=.5, fog=fog, spots=.35)
    b = B()
    # rubble-stone courses: walls made of individual blocks
    def wall(x0, x1, y, z0, z1, axis="x", gaps=()):
        z = z0
        while z < z1-.05:
            h = min(.26+rng.random()*.12, z1-z); u = x0-rng.random()*.3
            while u < x1:
                w = .35+rng.random()*.5; a, c = max(u, x0), min(u+w, x1); u += w
                if c-a < .04: continue
                if any(ga < (a+c)/2 < gb and z+h/2 < gt and z+h/2 > g0 for ga, gb, g0, gt in gaps): continue
                j = rng.random()*.06
                if axis == "x": b.box(a+.012, c-.012, y-.1-j, y+.35, z+.01, z+h-.01)
                else: b.box(y-.35, y+.1+j, a+.012, c-.012, z+.01, z+h-.01)
            z += h
    # audience hall: three parallel barrel vaults, gable ends facing -y
    W, D, H, R = 2.9, 9, 4.3, 1.45
    gaps = {1: [(-.85, .85, 0, 2.9)]}
    for i in range(3):
        cx = (i-1)*W; wall(cx-W/2, cx+W/2, 0, 0, H, gaps=gaps.get(i, [(cx-.25, cx+.25, 2.9, 3.7)]))
        pts = [(cx+R*cos(a), H+R*.98*sin(a)) for a in np.linspace(0, pi, 25)]
        b.prism(pts[::-1], -.12, D+.1)
        pts2 = [(cx+(R+.10)*cos(a), H+(R+.10)*.98*sin(a)) for a in np.linspace(0, pi, 25)]+[(cx+(R-.12)*cos(a), H+(R-.12)*.98*sin(a)) for a in np.linspace(pi, 0, 25)]
        for k in range(24): b.add([(x, yy, z) for yy in (-.24, .05) for x, z in (pts2[k], pts2[k+1], pts2[48-k], pts2[49-k])], [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (2, 6, 7, 3)])
    b.box(-.85, -.8, 0, .9, 0, 2.9); b.box(.8, .85, 0, .9, 0, 2.9); b.box(-1.2, 1.2, -.18, .5, 2.9, 3.2)
    for sx in (-1, 1): b.box(*sorted((sx*.84, sx*1.5)), .2, .5, 0, 3.3)
    wall(0, D, 1.5*W, 0, H, "y"); b.box(-1.5*W, -1.5*W+.3, .05, D, 0, H); b.box(-1.5*W+.3, -W/2, D-.3, D, 0, H); b.box(-W/2, 1.5*W-.4, D-.3, D, 0, H)
    # bath house wing with cross vault and dome
    x0 = 1.5*W
    wall(x0, x0+3.2, 2.2, 0, 3.1, gaps=[(x0+1.3, x0+1.7, 1.7, 2.3)]); wall(x0+3.2, x0+7.4, 1.6, 0, 3.6, gaps=[(x0+5.1, x0+5.5, 2.0, 2.7)]); wall(1.6, 7, x0+7.4, 0, 3.6, "y")
    b.box(x0, x0+3.2, 2.5, 7, 0, 3.1); b.box(x0+3.2, x0+7.1, 1.95, 7, 0, 3.6)
    b.prism([(x0+1.6+1.6*cos(a), 3.1+1.15*sin(a)) for a in np.linspace(pi, 0, 21)], 2.1, 7)
    b.lathe(x0+5.3, 4.2, [(2.0, 3.6), (2.0, 4.1), (1.85, 4.12)]+[(1.85*cos(a), 4.12+1.55*sin(a)) for a in np.linspace(0, pi/2, 14)], 40)
    b.obj("amra", st, .03)
    # gravel desert
    gm = stone("gravel", [(.3, (.24, .17, .12)), (.5, (.36, .27, .19)), (.7, (.46, .35, .25))], band=(.3, .3, 0), scale=2, bump=.6, fog=fog)
    Xg, Yg = np.meshgrid(np.sign(np.linspace(-1, 1, 340))*np.abs(np.linspace(-1, 1, 340))**2.2*600, -40+np.linspace(0, 1, 340)**2.4*900, indexing="ij")
    RR = np.hypot(Xg-3, Yg-4)
    Zg = -.02+fbm(Xg*.15, Yg*.15, 0, 4, 2)*.22*sstep(5, 16, RR)+sstep(70, 500, RR)*(8+55*fbm(Xg*.005, Yg*.005, 0, 5, 12))
    grid("ground", np.stack([Xg, Yg, Zg], -1), gm)
    pb = B()
    for _ in range(3800):
        x, y = rng.uniform(-16, 20), rng.uniform(-19, 5)
        if -5 < x < 12 and y > -.3: continue
        r = .03+.16*rng.random()**5; zz = float(fbm(np.array(x*.15), np.array(y*.15), np.array(0.), 4, 2))*.22*float(sstep(5, 16, math.hypot(x-3, y-4)))
        v = [(x+r*a*rng.uniform(.6, 1.2), y+r*c*rng.uniform(.6, 1.2), zz+r*.5*d*rng.uniform(.6, 1.2)) for a, c, d in ((1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1))]
        pb.add(v, [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)])
    pb.obj("pebbles", gm, 0, True).modifiers.new("s", "SUBSURF").render_levels = 1
    # lamp-light inside and a camp fire outside
    warm = (1, .46, .15)
    hall = point((0, 3, 1.9), 900, warm, .3); point((0, -.4, 1.0), 25, warm, .2)
    bulb = plain("flame", (1, .30, .045), emit=2.2)
    fx, fy = -4.6, -5.0
    for k in range(9):
        a = k*2*pi/9; o = B(); r = .09; o.lathe(0, 0, [(.01, -.1), (r, 0), (r*.8, .09), (.01, .14)], 8); q = o.obj("st", gm); q.location = (fx+.42*cos(a), fy+.42*sin(a), .05)
    fl = []
    for k in range(5):
        o = B(); o.lathe(0, 0, [(.01, 0), (.075, .08), (.07, .2), (.028, .42), (.002, .62)], 10); q = o.obj("fl", bulb, 0, True); q.location = (fx+.12*cos(k*1.3), fy+.12*sin(k*1.3), .05); fl.append(q)
        q.visible_diffuse = False
    fire = point((fx, fy, .65), 420, warm, .18)
    for f in range(0, 90, 2):
        j = 1+.18*sin(f*.9)+.12*sin(f*2.3+1); fire.data.energy = 420*j; fire.data.keyframe_insert("energy", frame=f)
        hall.data.energy = 900*(1+.05*sin(f*.7)); hall.data.keyframe_insert("energy", frame=f)
        for k, q in enumerate(fl): key(q, "scale", f, (1, 1, .75+.35*sin(f*.8+k*2)+.15*sin(f*1.9+k)))
    figure(-5.9, -4.7, 0, plain("r1", (.25, .20, .15)), plain("s1", (.5, .12, .1)), 1.72)
    figure(-3.5, -3.9, 0, plain("r2", (.05, .05, .07)), plain("s2", (.5, .47, .42)), 1.68)
    sky_grad([(0, (.30, .17, .13)), (.05, (.17, .13, .19)), (.18, (.045, .06, .15)), (.5, (.012, .022, .07)), (1, (.006, .012, .045))], 1.0, stars=True)
    sun(215, 38, .42, (.50, .66, 1), 1.5)                                          # moon
    camera(21, lambda t: ((-8.2+5.0*t, -14.2+1.0*t, 1.1+.5*t), (1.3+.4*t, 1, 5.0)), LEN["amra"])

# =====================================================================
if __name__ == "__main__":
    name, out, w, h, spp, f0, f1 = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:8]); step = int(sys.argv[8]) if len(sys.argv) > 8 else 1
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = "CYCLES"; s.cycles.device = "CPU"
    globals()[name]()
    c = s.cycles; c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = .03; c.use_denoising = True; c.denoiser = "OPENIMAGEDENOISE"
    c.max_bounces = 3; c.diffuse_bounces = 2; c.glossy_bounces = 1; c.caustics_reflective = c.caustics_refractive = False; c.sample_clamp_indirect = 4
    s.render.use_persistent_data = True; s.render.fps = FPS
    s.render.resolution_x, s.render.resolution_y = w, h
    s.view_settings.view_transform = "AgX"; s.view_settings.look = "AgX - Medium High Contrast"
    s.view_settings.exposure = {"petra": .5, "jerash": .1, "amra": .9}[name]
    s.render.image_settings.file_format = "PNG"; os.makedirs(out, exist_ok=True)
    for f in range(f0, f1, step):
        p = f"{out}/{f:04d}.png"; t0 = time.time()
        if os.path.exists(p): continue
        s.frame_set(f); s.render.filepath = p; bpy.ops.render.render(write_still=True); print("FRAME", f, round(time.time()-t0, 1), flush=True)
