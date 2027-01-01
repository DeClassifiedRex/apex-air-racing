import * as T from 'three';
import { shapeOutcrops } from './outcrops';
import { applyLandforms } from './landforms';
import type { TerrainData } from './terrain';
import type { Course } from './data';
import { reliefMesh, type decodeRelief } from './relief';
import { terrainMaterial, type loadSurfaces } from './terrain-material';
import { scenery, type loadScenery } from './scenery';

export function landscapeMesh(course:Course,data:TerrainData,relief:ReturnType<typeof decodeRelief>,
  surfaces:Awaited<ReturnType<typeof loadSurfaces>>,library:Awaited<ReturnType<typeof loadScenery>>){
  applyLandforms(course,data,relief.heights,surfaces.field);
  shapeOutcrops(course,data,relief.heights);
  const material=terrainMaterial(course,surfaces);
  const {root,update,groundAt}=reliefMesh(relief,material);
  const objects=scenery(course,data,relief.heights,material,surfaces,library,groundAt);
  root.add(objects.group);
  root.userData.stats=objects.group.userData.stats;
  root.userData.update=(camera:T.PerspectiveCamera,velocity?:T.Vector3,gate=0,aircraft?:T.Vector3)=>{
    camera.updateMatrixWorld();
    update(camera,velocity,aircraft);
    objects.group.userData.update(camera,velocity,gate);
  };
  return {root,material,objects,heights:relief.heights};
}
