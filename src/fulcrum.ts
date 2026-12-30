import * as THREE from 'three';
import source from '../public/aircraft/fulcrum.ac?raw';

// The FlightGear source uses longitudinal X, up Y and lateral Z.
// Retain its original mesh and select the parts visible in flight.
function readAirframe() {
  const parts: {name:string, geometry:THREE.BufferGeometry}[] = [];
  for (const object of source.split('OBJECT poly').slice(1)) {
    const name = object.match(/name "([^"]+)"/)?.[1] ?? '';
    if (/gear|wheel|intakescreen/i.test(name)) continue;
    const lines = object.trim().split(/\r?\n/);
    const start = lines.findIndex(line => line.startsWith('numvert '));
    const count = Number(lines[start].split(' ')[1]);
    const positions: number[] = [];
    for (const line of lines.slice(start+1, start+count+1)) {
      const [x,y,z] = line.trim().split(/\s+/).map(Number);
      positions.push(-z,y-.35,x-7.7);
    }
    const triangles: number[] = [];
    for (let i=start+count+1; i<lines.length; i++) {
      if (!lines[i].startsWith('refs ')) continue;
      const size = Number(lines[i].split(' ')[1]);
      const vertices = lines.slice(i+1,i+size+1).map(line=>parseInt(line));
      for (let j=2;j<size;j++) triangles.push(vertices[0],vertices[j-1],vertices[j]);
      i+=size;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setIndex(triangles);
    geometry.computeVertexNormals();
    parts.push({name,geometry});
  }
  return parts;
}

let parts: ReturnType<typeof readAirframe> | undefined;
export function addFulcrum(jet:THREE.Group, skin:THREE.Material, trim:THREE.Material, glass:THREE.Material) {
  parts ??= readAirframe();
  for (const {name,geometry} of parts) {
    const material = /^(Canopy|Windscreen|IRglass)$/.test(name) ? glass :
      /frame|louver|engine|flame|chamber|probe/i.test(name) ? trim : skin;
    const mesh = new THREE.Mesh(geometry.clone(), material);
    mesh.name = name;
    jet.add(mesh);
  }
}
