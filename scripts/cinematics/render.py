"""Render the Deck, Stack, Table and Black Glass collections with Blender 4.3+."""
from pathlib import Path
import argparse
import math
import os
import random
import sys

import bpy
from mathutils import Vector

ARGS = argparse.ArgumentParser()
ARGS.add_argument('--out', required=True, type=Path)
ARGS.add_argument('--textures', required=True, type=Path)
ARGS.add_argument('--size', type=int, default=1120)
ARGS.add_argument('--samples', type=int, default=18)
ARGS.add_argument('--only', default='')
args = ARGS.parse_args(sys.argv[sys.argv.index('--') + 1:])
args.out.mkdir(parents=True, exist_ok=True)

CARDS = ['sealed-deck', 'cut-deck', 'the-river', 'hole-cards', 'flop', 'paper-edge']
CHIPS = ['chip-towers', 'edge-spots', 'single-chip', 'stack-break', 'split-stacks', 'clay-circle']
TABLES = ['table-overhead', 'table-three-quarter', 'dealer-seat', 'blind-rail', 'board-light', 'two-tables']
GLASS = ['the-slash', 'smoked-layers', 'silver-cut', 'obsidian-reflection']

def material(name, color, rough=.52, metal=0, image=None, grain=0):
    found = bpy.data.materials.get(name)
    if found:
        return found
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    if image:
        bitmap = nodes.new('ShaderNodeTexImage')
        bitmap.image = bpy.data.images.load(str(image), check_existing=True)
        links.new(bitmap.outputs['Color'], shader.inputs['Base Color'])
    if grain:
        texture = nodes.new('ShaderNodeTexNoise')
        texture.inputs['Scale'].default_value = 165
        bump = nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = grain
        bump.inputs['Distance'].default_value = .018
        links.new(texture.outputs['Fac'], bump.inputs['Height'])
        links.new(bump.outputs['Normal'], shader.inputs['Normal'])
    return mat

def coating(obj, mat, bevel):
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new('Machined edge', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
        mod = obj.modifiers.new('Weighted surface normals', 'WEIGHTED_NORMAL')
    return obj

def box(name, point, dims, mat, bevel=.02, rotation=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=point)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler[2] = rotation
    return coating(obj, mat, bevel)

def cylinder(name, point, radius, depth, mat, ratio=1, bevel=.018, vertices=80):
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=point)
    obj = bpy.context.object
    obj.name = name
    obj.scale.x = ratio
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for polygon in obj.data.polygons:
        polygon.use_smooth = len(polygon.vertices) == 4
    return coating(obj, mat, bevel)

def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()

def light(name, point, destination, power, tint, size, width=None):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.color, data.size = power, tint, size
    if width:
        data.shape = 'RECTANGLE'
        data.size_y = width
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.location = point
    aim(obj, destination)

def camera(point, target, lens, shift=-.17):
    data = bpy.data.cameras.new('Editorial camera')
    obj = bpy.data.objects.new('Editorial camera', data)
    bpy.context.collection.objects.link(obj)
    obj.location, data.lens, data.shift_x = point, lens, shift
    aim(obj, target)
    scene = bpy.context.scene
    scene.camera = obj

def floor(mat):
    box('Studio floor', (0, 0, -.13), (200, 200, .24), mat, bevel=0)

def card(x, y, z, face='back', angle=0, tilt=0):
    paper = material('Ivory card stock', (.62,.54,.43), .58, grain=.1)
    ink = material('Printed '+face, (.22,.22,.22), .49, image=args.textures / (face+'.png'))
    stack = box('Laminated card stock', (x,y,z), (1,1.4,.026), paper, .011, angle)
    if not tilt:
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x,y,z+.0136))
        print_face=bpy.context.object
        print_face.scale=(.985,1.38,1)
        print_face.rotation_euler[2]=angle
    else:
        stack.rotation_euler[0] = tilt
        bpy.ops.mesh.primitive_plane_add(size=1, location=(x,y,z))
        print_face=bpy.context.object
        print_face.scale=(.985,1.38,1)
        print_face.rotation_euler=stack.rotation_euler
        print_face.location += stack.rotation_euler.to_matrix() @ Vector((0,0,.0136))
    print_face.data.materials.append(ink)

def pile_of_cards(x, y, z, amount, angle=0):
    for index in range(amount):
        card(x + (index%3)*.008,y,z+index*.028,angle=angle+math.sin(index)*.018)

CHIP_PALETTE = {
    '1': (.40,.38,.33), '5': (.23,.047,.08), '25': (.043,.16,.104),
    '100': (.043,.067,.068), '500': (.133,.079,.17), '1000': (.056,.047,.073)
}

def chip(x, y, z, value='100', angle=0, tilt=0):
    # Group the machined clay, inlays and print so inclined chips remain rigid.
    clay=material('Clay '+value, CHIP_PALETTE[value], .43, grain=.27)
    ivory=material('Ivory edge inlay', (.64,.55,.43), .42)
    texture=material('Chip print '+value, (.12,.12,.12), .47, image=args.textures / ('chip-'+value+'.png'))
    body=cylinder('Pressed clay', (0,0,0),.48,.083,clay,bevel=.011,vertices=48)
    children=[]
    for index in range(8):
        theta=index*math.tau/8
        segment=box('Clay edge spot', (.470*math.cos(theta),.470*math.sin(theta),0), (.015,.125,.053),ivory,.004,theta)
        children.append(segment)
    disk=cylinder('Pressed chip artwork',(0,0,.041),.467,.002,texture,bevel=0,vertices=64)
    bpy.context.view_layer.objects.active=disk
    layer=disk.data.uv_layers.active or disk.data.uv_layers.new()
    for loop in disk.data.loops:
        vertex=disk.data.vertices[loop.vertex_index].co
        layer.data[loop.index].uv=(vertex.x/.934+.5,vertex.y/.934+.5)
    children.append(disk)
    for obj in children:
        obj.parent=body
    body.location=(x,y,z)
    body.rotation_euler=(tilt,0,angle)

def chip_stack(x, y, count, value, z=.045):
    for i in range(count):
        chip(x+math.sin(i*13)*.009,y+math.cos(i*6)*.009,z+i*.087,value,i*.23)

def table(x=0,y=0,scale=1,finish='petrol'):
    frame=material('Blackened table underside',(.036,.028,.023),.35,.26,grain=.33)
    rail=material('Padded charcoal leather',(.052,.046,.042),.61,grain=.43)
    felt=material('Table felt '+finish, (.022,.078,.085) if finish=='petrol' else (.055,.049,.049), .86,grain=.54)
    metal=material('Brushed gunmetal edge',(.145,.124,.104),.39,.68)
    cylinder('Table body',(x,y,.25*scale),2.1*scale,.36*scale,frame,ratio=1.76,bevel=.12*scale)
    cylinder('Machined trim',(x,y,.45*scale),2.1*scale,.057*scale,metal,ratio=1.76,bevel=.016*scale)
    cylinder('Continuous leather rail',(x,y,.53*scale),2.06*scale,.155*scale,rail,ratio=1.75,bevel=.067*scale)
    cylinder('Playing surface',(x,y,.600*scale),1.87*scale,.025*scale,felt,ratio=1.75,bevel=.012*scale)

def chair(x,y,angle=0):
    textile=material('Charcoal chair leather',(.040,.035,.026),.49,grain=.35)
    box('Seat with rolled edge',(x,y,.05),(.99,.86,.22),textile,.10,angle)
    box('Curved chair back',(x-.36*math.sin(angle), y+.36*math.cos(angle),.33),(.90,.20,.62),textile,.095,angle)

def ring(x,y,z,radius,tube,finish):
    bpy.ops.mesh.primitive_torus_add(major_segments=80, minor_segments=12, location=(x,y,z), major_radius=radius, minor_radius=tube)
    obj=bpy.context.object
    for polygon in obj.data.polygons:
        polygon.use_smooth=True
    obj.data.materials.append(finish)

def scene_setup(category, index):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    sc=bpy.context.scene
    sc.render.engine='CYCLES'
    sc.cycles.device='CPU'
    sc.cycles.samples=args.samples
    sc.cycles.use_denoising=False
    sc.cycles.max_bounces=5
    sc.cycles.glossy_bounces=3
    sc.render.threads_mode='FIXED'
    sc.render.threads=int(os.getenv('POKER_RENDER_THREADS','5'))
    sc.render.resolution_x=args.size
    sc.render.resolution_y=round(args.size*9/16)
    sc.render.resolution_percentage=100
    sc.render.image_settings.file_format='PNG'
    sc.view_settings.view_transform='AgX'
    sc.view_settings.look='AgX - Medium High Contrast'
    sc.world.color=(.095,.105,.13)
    dx=0 if index%2==0 else 1
    outputmat=material('Basalt studio',(.031,.037,.041),.76,grain=.38)
    if category=='deck':
        outputmat=material('Carbon deck felt',(.041,.055,.063),.92,grain=.53)
    if category=='table':
        outputmat=material('Coal floor',(.035,.033,.032),.25,.22,grain=.31)
    if category=='glass':
        outputmat=material('Polished obsidian',(.019,.024,.028),.17,.52,grain=.10)
    floor(outputmat)
    p=215 if category=='table' else 92
    light('Warm softbox',(-2+dx,-.4,4.6),(0,0,0),p,(1,.88,.74),3.6,.72)
    light('Cool edge',(3,2.4,2.6),(.4,0,.2),p*.76,(.58,.71,.95),2.7,.40)
    light('Warm rim',(-3,2,1),(0,0,0),p*.22,(1,.70,.53),1.7,.40)

def deck(index):
    if index==0:
        pile_of_cards(.1,0,.036,15,-.30)
        camera((2.8,-4.9,3),(.1,0,.14),61)
    elif index==1:
        pile_of_cards(-.66,-.30,.031,8,-.6)
        pile_of_cards(.65,.22,.031,11,.19)
        card(.78,-.91,.023,angle=-.47)
        camera((1.1,-5,5),(0,0,.1),54)
    elif index==2:
        for i,face in enumerate(('Ks','8h','4c','7d','2s')):
            card(-2.14+i*1.07,.15+math.sin(i)*.06,.026,face,angle=(i-2)*.023)
        camera((.4,-3.8,7.9),(0,0,0),49,-.12)
    elif index==3:
        card(-.40,0,.026,'As',angle=-.29)
        card(.49,-.20,.055,'Kd',angle=.17)
        pile_of_cards(.9,1.5,.03,7,.43)
        camera((-.5,-4.5,6),(.16,0,0),55)
    elif index==4:
        for i,face in enumerate(('Qh','Tc','2d')):
            card(-1.06+i*1.07,.22+i*.035,.028,face,angle=-.18+i*.12)
        card(-1.38,1.22,.03,angle=-1.10)
        camera((2.6,-5,4.8),(0,.36,0),55)
    else:
        pile_of_cards(.13,0,.028,19,-.06)
        card(.42,.08,.58,'As',angle=.12,tilt=.092)
        camera((1.6,-3.5,1.66),(.15,.14,.25),68,-.13)

def stack_scene(index):
    if index==0:
        for x,y,n,value in ((-.75,0,10,'100'),(.40,.28,15,'1000'),(1,-.62,5,'25'),(.99,.75,8,'500')):
            chip_stack(x,y,n,value)
        camera((1.7,-4.8,3.0),(.05,0,.49),58)
    elif index==1:
        chip_stack(.15,0,14,'5')
        chip_stack(-1.07,.48,8,'100')
        camera((1.49,-3.3,1.48),(.33,.05,.59),79,-.12)
    elif index==2:
        chip(.12,0,.455,'1000',angle=.49,tilt=1.00)
        chip(-.87,.65,.045,'100')
        camera((1,-3.0,1.9),(.02,0,.27),77)
    elif index==3:
        chip_stack(-.55,0,7,'25')
        for i in range(6):
            chip(.57+.28*i,-.48+.25*(i%3),.046+.085*(i%2),str(5 if i%2 else 500),angle=-i*.43)
        camera((1.5,-5.4,4.2),(.45,0,.26),55)
    elif index==4:
        for x,y,n,value in ((-.9,.6,10,'1'),(-.27,-.42,6,'25'),(.96,.57,11,'500'),(1.6,-.45,4,'100')):
            chip_stack(x,y,n,value)
        camera((-.4,-3.5,6.3),(.3,0,.25),52)
    else:
        for i,value in enumerate(CHIP_PALETTE):
            theta=math.tau*i/6
            chip(1.29*math.cos(theta),1.10*math.sin(theta),.044,value,angle=theta)
        camera((0,-2.30,6),(.08,0,0),54,-.14)

def table_scene(index):
    if index==5:
        table(0,0,.75)
        table(0,5.0,.73,'graphite')
        light('Further pendant',(-1,6,6),(0,4,.5),300,(.82,.88,1),2.7)
        for y in (-1.9,2.0,3.0,6.85):
            for x in (-1.55,1.55):
                chair(x,y)
        camera((5.7,-10,10),(0,2.1,.4),43,-.10)
        return
    table(finish='graphite' if index==3 else 'petrol')
    if index in (0,1,2):
        for x,y,angle in ((-2,-2.0,math.pi), (0,-2.48,math.pi),(2,-2.0,math.pi),(-2,2.0,0),(0,2.48,0),(2,2.0,0),(-4,0,math.pi/2),(4,0,-math.pi/2)):
            chair(x,y,angle)
    if index in (2,3,4):
        chip_stack(-.87,-.48,4,'100',z=.656)
        chip_stack(1.5,.72,5,'500',z=.656)
    if index==4:
        for i,face in enumerate(('Ks','8h','4c','7d','2s')):
            card(-2.07+i*1.035,.48,.636,face,(i-2)*.014)
        light('Board light',(.54,.9,4.5),(.4,.1,.65),250,(1,.91,.80),2.2,.26)
    positions = [((0,-.9,13),(0,0,.1),48,-.05), ((6,-7,6),(0,0,.1),47,-.12),
                 ((2.45,-4.8,2.1),(.03,.16,.55),51,-.18), ((5.3,-3.5,1.74),(1.2,-.2,.59),65,-.14),
                 ((.4,-4.2,6),(0,.30,.59),51,-.10)]
    camera(*positions[index])

def glass(index):
    silver=material('Brushed silver',(.49,.52,.55),.32,.87,grain=.3)
    obsidian=material('Smoked polished stone',(.029,.034,.041),.14,.55,grain=.16)
    if index in (0,3):
        ring(.18,0,.23,1.12,.12,silver if index==0 else obsidian)
        box('Diagonal Ø cut',(.18,0,.23),(.20,2.83,.21),silver,.036,-.63)
        if index==3:
            box('Reflection edge',(.4,.6,-.02),(5.8,3.1,.028),obsidian,.04,.18)
        camera((1.4,-5.1,3.9),(.1,0,.14),57)
    elif index==1:
        for layer in range(5):
            box('Layered smoked glass',(.23*layer,.11*layer,.095*layer+.025),(2.8,1.62,.082),obsidian,.032,layer*.082)
        camera((2.8,-5.3,2.07),(.4,.3,.23),65)
    else:
        for index in range(7):
            box('Machined reflector',(index*.26-.71,.0,.095+index*.06),(.236,2.8,.16),silver if index%3==0 else obsidian,.042,-.42)
        camera((2.8,-3.0,3.2),(.27,0,.24),62)

for category, names, render in [('deck', CARDS, deck), ('stack', CHIPS, stack_scene), ('table', TABLES, table_scene), ('glass', GLASS, glass)]:
    for i,name in enumerate(names):
        if args.only and name not in args.only.split(','):
            continue
        random.seed(317+i)
        scene_setup(category,i)
        render(i)
        filepath=args.out / (name+'.png')
        bpy.context.scene.render.filepath=str(filepath)
        bpy.ops.render.render(write_still=True)
        print('PØKER FINISHED', category, filepath, flush=True)
