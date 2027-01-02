"""Import a game aircraft into an editable Blender file and export a GLB."""
from pathlib import Path
import sys

import bpy


def finished(result):
    if 'FINISHED' not in result:
        raise RuntimeError(f'Blender operation failed: {result}')


source = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
scene = source.with_suffix('.blend')
export = source.with_name(source.stem + '-blender.glb')
if scene.exists() or export.exists():
    raise FileExistsError('Choose a fresh output folder to protect existing edits')

bpy.ops.wm.read_factory_settings(use_empty=True)
finished(bpy.ops.import_scene.gltf(filepath=str(source)))
meshes = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH']
if not meshes or not any(obj.data.polygons for obj in meshes):
    raise RuntimeError('The imported aircraft has no faces')
finished(bpy.ops.wm.save_as_mainfile(filepath=str(scene)))
finished(bpy.ops.export_scene.gltf(filepath=str(export), export_format='GLB',
                                    export_yup=True, export_extras=True))
print(f'Blender {bpy.app.version_string} imported {len(meshes)} meshes')
print(scene, export, sep='\n')
