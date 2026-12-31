import * as T from 'three';
import type { TerrainData } from './terrain';
import type { Course } from './data';
import { reliefMesh } from './relief';
import { terrainMaterial, type loadSurfaces } from './terrain-material';
import { scenery, type loadScenery } from './scenery';

export function landscapeMesh(course:Course,data:TerrainData,heights:Float32Array,
  surfaces:Awaited<ReturnType<typeof loadSurfaces>>,library:Awaited<ReturnType<typeof loadScenery>>){
  const material=terrainMaterial(course,surfaces);
  const {root,update}=reliefMesh(data,heights,material);
  const objects=scenery(course,data,heights,material,surfaces,library);
  root.add(objects.group);
  root.userData.stats=objects.group.userData.stats;
  root.userData.update=(camera:T.PerspectiveCamera,velocity?:T.Vector3,gate=0)=>{
    camera.updateMatrixWorld();
    update(camera,velocity);
    objects.group.userData.update(camera,velocity,gate);
  };
  return {root,material,objects};
}
