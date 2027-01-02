import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// The Blender parts are in the unscaled airframe's local coordinates.
// Keep one source per type and give each jet its own disposable copies.
const models=new Map<string,Promise<T.Group>>();
const loader=new GLTFLoader();

export async function fitDetails(parent:T.Group,id:string){
  let source=models.get(id);
  if(!source){
    source=loader.loadAsync('/aircraft/detail/'+id+'.glb').then(file=>file.scene);
    models.set(id,source);
  }
  let disposed=false;
  parent.userData.dispose=()=>{disposed=true;};
  try{
    const model=await source;
    if(disposed)return;
    const parts=model.clone();
    parts.traverse(obj=>{
      if(!(obj instanceof T.Mesh))return;
      obj.geometry=obj.geometry.clone();
      obj.material=obj.material.clone();
      obj.castShadow=obj.receiveShadow=true;
    });
    parent.add(parts);
  }catch(error){
    models.delete(id);
    console.warn('Aircraft detail unavailable for '+id,error);
  }
}
