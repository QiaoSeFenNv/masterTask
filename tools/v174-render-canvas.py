"""Local Cairo replay adapter, for inspecting production Canvas command captures."""
import ctypes as C, json, math, os, re, sys, tempfile
from PIL import Image
lib=C.CDLL('libcairo.so.2'); P=C.c_void_p; D=C.c_double; I=C.c_int

def api(name, result, *args):
    f=getattr(lib,'cairo_'+name); f.restype=result; f.argtypes=list(args); return f
surface=api('image_surface_create',P,I,I,I); context=api('create',P,P)
loadpng=api('image_surface_create_from_png',P,C.c_char_p); write=api('surface_write_to_png',I,P,C.c_char_p)
destroy=api('destroy',None,P); free=api('surface_destroy',None,P)
ops={}
for name,n in [('save',0),('restore',0),('new_path',0),('close_path',0),('move_to',2),('line_to',2),('curve_to',6),('rectangle',4),('arc',5),('arc_negative',5),('clip',0),('fill',0),('stroke',0),('translate',2),('scale',2),('rotate',1),('set_source_rgba',4),('set_line_width',1),('set_font_size',1),('paint_with_alpha',1)]:
    ops[name]=api(name,None,P,*([D]*n))
class Matrix(C.Structure):_fields_=[(k,D) for k in ['xx','yx','xy','yy','x0','y0']]
transform=api('transform',None,P,C.POINTER(Matrix));settransform=api('set_matrix',None,P,C.POINTER(Matrix))
source_surface=api('set_source_surface',None,P,P,D,D)
linear=api('pattern_create_linear',P,D,D,D,D);radial=api('pattern_create_radial',P,D,D,D,D,D,D)
stop=api('pattern_add_color_stop_rgba',None,P,D,D,D,D,D);setsource=api('set_source',None,P,P);freepattern=api('pattern_destroy',None,P)
font=api('select_font_face',None,P,C.c_char_p,I,I);show=api('show_text',None,P,C.c_char_p)
class Ext(C.Structure):_fields_=[(k,D) for k in ['x','y','w','h','advance','dy']]
extents=api('text_extents',None,P,C.c_char_p,C.POINTER(Ext));getpoint=api('get_current_point',None,P,C.POINTER(D),C.POINTER(D))
images={};temps=[]
def color(v):
    if not isinstance(v,str):return (0,0,0,1)
    if v.startswith('#'):
        v=v[1:];v=''.join(c*2 for c in v) if len(v)==3 else v
        return tuple(int(v[i:i+2],16)/255 for i in (0,2,4))+(int(v[6:8],16)/255 if len(v)==8 else 1,)
    if v.startswith('rgb'):
        a=[float(x) for x in re.findall(r'[0-9.]+',v)];return tuple(x/255 for x in a[:3])+(a[3] if len(a)>3 else 1,)
    return {'white':(1,1,1,1),'transparent':(0,0,0,0)}.get(v,(0,0,0,1))
def style(c,v,alpha):
    if isinstance(v,dict):
        pat=(linear if v['type']=='createLinearGradient' else radial)(*v['args'])
        for at,col in v['stops']:
            r,g,b,a=color(col);stop(pat,at,r,g,b,a*alpha)
        setsource(c,pat);freepattern(pat)
    else:
        r,g,b,a=color(v);ops['set_source_rgba'](c,r,g,b,a*alpha)
def image(img):
    if 'ops' in img:
        sf=surface(0,max(1,img['width']),max(1,img['height']));c=context(sf);replay(c,img['ops']);destroy(c);return sf,img['width'],img['height']
    path=img.get('path','')
    if not os.path.isfile(path):return None,0,0
    if path not in images:
        im=Image.open(path).convert('RGBA');tmp=tempfile.NamedTemporaryFile(suffix='.png',delete=False);tmp.close();temps.append(tmp.name);im.save(tmp.name)
        images[path]=(loadpng(tmp.name.encode()),im.width,im.height)
    return images[path]
def replay(c,commands):
    state={'globalAlpha':1,'fillStyle':'#000000','strokeStyle':'#000000','font':'12px sans-serif','textAlign':'left','lineWidth':1};stack=[]
    mapping={'beginPath':'new_path','closePath':'close_path','moveTo':'move_to','lineTo':'line_to','bezierCurveTo':'curve_to','rect':'rectangle','translate':'translate','scale':'scale','rotate':'rotate','clip':'clip'}
    for op in commands:
        name,*a=op
        if name=='set':state[a[0]]=a[1]
        elif name=='save':stack.append(state.copy());ops['save'](c)
        elif name=='restore':
            if stack:state=stack.pop();ops['restore'](c)
        elif name in mapping:ops[mapping[name]](c,*a)
        elif name in ('transform','setTransform'):
            m=Matrix(*a);(transform if name=='transform' else settransform)(c,C.byref(m))
        elif name=='arc':
            x,y,r,start,end,*ccw=a
            if r>0:ops['arc_negative' if ccw and ccw[0] else 'arc'](c,x,y,r,start,end)
        elif name=='quadraticCurveTo':
            x=D();y=D();getpoint(c,C.byref(x),C.byref(y));qx,qy,ex,ey=a
            ops['curve_to'](c,x.value+2*(qx-x.value)/3,y.value+2*(qy-y.value)/3,ex+2*(qx-ex)/3,ey+2*(qy-ey)/3,ex,ey)
        elif name in ('fill','stroke','fillRect','strokeRect'):
            stroke=name.startswith('stroke');style(c,state['strokeStyle' if stroke else 'fillStyle'],state['globalAlpha'])
            if name.endswith('Rect'):ops['new_path'](c);ops['rectangle'](c,*a)
            ops['set_line_width'](c,state['lineWidth']);ops['stroke' if stroke else 'fill'](c)
        elif name=='fillText':
            text,x,y=a[:3];s=state['font'];size=float(re.search(r'([0-9.]+)px',s).group(1));bold=bool(re.search(r'\b(600|700|800|bold)\b',s));serif='serif' in s and 'sans-serif' not in s
            font(c,('Noto Serif CJK SC' if serif else 'Noto Sans CJK SC').encode(),0,int(bold));ops['set_font_size'](c,size)
            raw=str(text).encode();ex=Ext();extents(c,raw,C.byref(ex));align=state.get('textAlign','left')
            x-=ex.advance/2 if align=='center' else ex.advance if align=='right' else 0
            style(c,state['fillStyle'],state['globalAlpha']);ops['move_to'](c,x,y);show(c,raw)
        elif name=='drawImage':
            img,args=a;sf,iw,ih=image(img)
            if not sf:continue
            if len(args)==2:args=[*args,img['width'],img['height']]
            if len(args)==4:sx=sy=0;sw=iw;sh=ih;dx,dy,dw,dh=args
            else:
                sx,sy,sw,sh,dx,dy,dw,dh=args;sx*=iw/img['width'];sw*=iw/img['width'];sy*=ih/img['height'];sh*=ih/img['height']
            if sw<=0 or sh<=0 or dw<=0 or dh<=0:continue
            ops['save'](c);ops['new_path'](c);ops['rectangle'](c,dx,dy,dw,dh);ops['clip'](c);ops['translate'](c,dx,dy);ops['scale'](c,dw/sw,dh/sh);source_surface(c,sf,-sx,-sy);ops['paint_with_alpha'](c,state['globalAlpha']);ops['restore'](c)
            if 'ops' in img:free(sf)
for frame in json.load(open(sys.argv[1])):
    sf=surface(0,frame['width'],frame['height']);c=context(sf);replay(c,frame['ops']);write(sf,os.path.join(sys.argv[2],frame['name']+'.png').encode());destroy(c);free(sf)
    print('Rendered '+frame['name'])
for name in temps:os.unlink(name)
