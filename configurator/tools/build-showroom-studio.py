"""Build the original showroom fixtures with Blender in background mode."""
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)


def material(name, color, roughness, metallic=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Metallic"].default_value = metallic
    if emission:
        shader.inputs["Emission Color"].default_value = (*color, 1)
        shader.inputs["Emission Strength"].default_value = emission
    return mat


oak = material("Oak", (.37, .24, .14), .43)
paint = material("Paint", (.58, .56, .49), .54)
black = material("Graphite", (.027, .031, .029), .35, .25)
recess = material("Gasket", (.011, .014, .013), .7)
steel = material("Brushed steel", (.48, .49, .47), .28, .8)
bronze = material("Brushed champagne", (.50, .34, .18), .27, .84)
glass = material("Smoked appliance glass", (.023, .032, .036), .17, .5)
white = material("Glazed ivory", (.72, .66, .55), .24)
clay = material("Stoneware", (.29, .16, .097), .62)
light = material("Warm diffuser", (1, .76, .49), .32, emission=1)
label = material("Display", (.5, .77, .73), .3, emission=.65)
biscuit = material("Book cloth", (.43, .28, .17), .78)
paper = material("Paper", (.73, .68, .57), .92)
cloth = material("Oat upholstery", (.43, .386, .310), .89)
table_oak = material("Dining oak", (.31, .215, .135), .42)
active = None


def model(name):
    global active
    active = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(active)


def finish(obj, mat, bevel=0, smooth=False):
    obj.parent = active
    obj.data.materials.append(mat)
    if smooth:
        for face in obj.data.polygons:
            face.use_smooth = True
    if bevel:
        mod = obj.modifiers.new("Machined edges", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        normal = obj.modifiers.new("Weighted face normals", "WEIGHTED_NORMAL")
        normal.keep_sharp = True
    return obj


def box(pos, size, mat, bevel=.002):
    bpy.ops.mesh.primitive_cube_add(size=1, location=pos)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, mat, bevel)


def tube(points, radius, mat):
    curve = bpy.data.curves.new("Round profile", "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 6
    curve.bevel_depth = radius
    curve.bevel_resolution = 2
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for bp, co in zip(spline.bezier_points, points):
        bp.co = co
        bp.handle_left_type = bp.handle_right_type = "AUTO"
    obj = bpy.data.objects.new("Round profile", curve)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    return finish(bpy.context.object, mat, smooth=True)


def lathe(x, y, rings, mat, segments=28):
    verts = [(x + r*math.cos(i*math.tau/segments), y + r*math.sin(i*math.tau/segments), z)
             for z, r in rings for i in range(segments)]
    faces = [(j*segments+i, j*segments+(i+1)%segments, (j+1)*segments+(i+1)%segments, (j+1)*segments+i)
             for j in range(len(rings)-1) for i in range(segments)]
    mesh = bpy.data.meshes.new("Turned profile")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Turned profile", mesh)
    bpy.context.collection.objects.link(obj)
    return finish(obj, mat, smooth=True)


def dial(x, y, z, radius, mat, length):
    bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=radius, depth=length,
                                       location=(x, y, z), rotation=(math.pi/2, 0, 0))
    return finish(bpy.context.object, mat, .0012, True)


model("LowerDoor")
box((0, 0, 0), (.596, .022, .717), oak, .002)
box((0, .002, .350), (.590, .025, .014), black, .0016)

model("DrawerBank")
for z, h in [(-.236, .241), (.008, .240), (.248, .231)]:
    box((0, 0, z), (.596, .024, h), oak, .002)
    box((0, .001, z+h/2-.005), (.589, .026, .012), black, .0015)

model("UpperDoor")
box((0, 0, 0), (.596, .023, .715), paint, .002)
box((0, .001, -.349), (.589, .025, .012), black, .0015)

model("Oven")
box((0, -.020, 0), (.586, .095, .595), recess, .004)
box((0, .021, -.054), (.576, .026, .452), black, .006)
box((0, .035, -.068), (.538, .008, .337), glass, .012)
box((0, .040, -.070), (.452, .002, .248), glass, .012)
box((0, .021, .239), (.576, .026, .101), black, .004)
box((0, .036, .239), (.172, .008, .048), glass, .003)
for x in (-.208, .208):
    dial(x, .044, .239, .023, steel, .020)
    box((x, .055, .251), (.0018, .0016, .008), recess, .0003)
for x in (-.029, -.015, .009, .023):
    for z in (.232, .245):
        box((x, .041, z), (.007, .001, .0016), label, 0)
for x in (-.222, .222):
    box((x, .053, .143), (.022, .036, .018), steel, .003)
box((0, .071, .143), (.465, .020, .019), steel, .004)

model("Fridge")
box((0, 0, 1.053), (.672, .582, 2.07), black, .008)
for z, h in [(.351, .606), (1.38, 1.437)]:
    box((0, .303, z), (.662, .046, h), steel, .008)
    box((-.273, .333, z+.045), (.019, .025, min(h-.12, .66)), black, .003)
box((0, .308, .030), (.62, .024, .025), recess, .001)
box((.214, .328, 1.52), (.092, .003, .014), glass, .004)

model("Tap")
lathe(0, 0, [(0,.027),(.002,.031),(.009,.031),(.012,.025),(.014,.023),(.067,.023),
             (.070,.020),(.075,.015),(.083,.014),(.084,0)], bronze)
tube([(0,0,.067),(0,0,.17),(0,.005,.25),(0,.053,.299),(0,.126,.301),
      (0,.174,.265),(0,.178,.213)], .012, bronze)
lathe(0, .178, [(.204,0),(.205,.011),(.208,.013),(.223,.013),(.224,.011),(.227,0)], bronze)
lathe(0, .178, [(.204,0),(.204,.0085),(.205,.0085)], recess)
box((.035, 0, .046), (.037, .026, .026), bronze, .006)
tube([(.048,0,.048),(.049,0,.080),(.049,0,.106)], .005, bronze)

model("Pendant")
lathe(0, 0, [(.001,.119),(.004,.129),(.015,.129),(.05,.118),(.086,.095),(.121,.070),
             (.150,.047),(.167,.024),(.178,.024),(.181,.020),(.181,.013),
             (.163,.013),(.146,.033),(.115,.061),(.079,.087),(.049,.108),(.012,.118),(.001,.119)], black, 40)
lathe(0, 0, [(.017,0),(.017,.113),(.021,.113),(.022,0)], light, 40)
lathe(0, 0, [(.177,.004),(.804,.004)], black, 12)
lathe(0, 0, [(.802,.004),(.807,.039),(.827,.039),(.832,.033),(.832,0)], black)

model("WorktopDecor")
lathe(-.101, 0, [(0,0),(0,.045),(.009,.053),(.035,.065),(.073,.063),(.113,.044),
                (.174,.025),(.192,.025),(.195,.023),(.193,.020),(.174,.020),(.11,.032),
                (.07,.039),(.016,.037),(.016,0)], white)
lathe(.045, .010, [(0,0),(0,.049),(.006,.053),(.015,.060),(.033,.072),(.041,.077),
                  (.043,.074),(.040,.070),(.031,.064),(.018,.049),(.014,0)], clay)
box((.045,-.012,.005),(.227,.159,.010), oak,.004).rotation_euler.z = -.16

model("Ceramics")
for i in range(4):
    z = i*.012
    lathe(-.08, 0, [(z,0),(z,.074),(z+.003,.084),(z+.015,.099),
                    (z+.018,.099),(z+.018,.096),(z+.007,.079),(z+.005,0)], white)
lathe(.117, .020, [(0,0),(0,.031),(.004,.036),(.041,.047),(.077,.049),
                 (.080,.047),(.076,.045),(.042,.042),(.009,.030),(.009,0)], clay)
tube([(.158,.02,.068),(.183,.02,.068),(.19,.02,.054),(.182,.02,.035),(.153,.02,.025)], .004, clay)

model("Books")
for i, angle in enumerate((.10, -.05, -.22)):
    y = 0
    z = .013+i*.025
    for dz, h, mat in [(0,.019,paper),(-.011,.003,biscuit),(.011,.003,oak if i==1 else clay)]:
        box((0,y,z+dz),(.192-i*.013,.143,h),mat,.001).rotation_euler.z=angle

model("DiningTable")
top = lathe(0, 0, [(.713,.001),(.713,.406),(.719,.426),(.729,.436),
                   (.742,.437),(.750,.430),(.752,.411),(.752,.001)], table_oak, 56)
top.scale.x = 1.41
for x in (-.395,.395):
    for y in (-.232,.232):
        foot = (x*1.14, y*1.19, .026)
        neck = (x*.97, y*.97, .697)
        length = (Vector(neck)-Vector(foot)).length
        bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=.015, radius2=.032, depth=length,
                                        location=(Vector(neck)+Vector(foot))/2)
        leg = finish(bpy.context.object, table_oak, .0015, True)
        leg.rotation_euler = (Vector(neck)-Vector(foot)).to_track_quat("Z","Y").to_euler()

model("DiningChair")
for x in (-.165,.165):
    for y in (-.146,.146):
        tube([(x*1.17,y*1.24,.013),(x*1.11,y*1.17,.107),(x,y,.426)], .014, black)
    tube([(x,-.147,.361),(x,-.151,.439),(x,-.171,.583),(x,-.182,.686)], .015, black)
seat = box((0,0,.437),(.430,.393,.079),cloth,.036)
back = box((0,-.167,.640),(.428,.072,.169),cloth,.034)
back.rotation_euler.x = .12
box((0,-.150,.557),(.373,.024,.022),black,.009)

destination = Path(sys.argv[sys.argv.index("--")+1])
bpy.ops.export_scene.gltf(filepath=str(destination), export_format="GLB", export_apply=True)
