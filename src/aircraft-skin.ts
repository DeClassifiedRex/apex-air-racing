import * as T from 'three';
import type { JetSpec } from './data';
import { layouts } from './airframes';

const markings: Record<string, [string, string, string]> = {
  hornet: ['NAVY', 'AJ', '207'], fulcrum: ['','', '29'],
  tigershark: ['NORTHROP', 'F-20', '20'], falcon: ['USAF', 'HL', '016'],
  raptor: ['USAF', 'FF', '022'], eagle: ['USAF', 'LN', '015'],
  lightning: ['USAF', 'LF', '035'], flanker: ['', '', '27'],
  berkut: ['', '', '47'], typhoon: ['ROYAL AIR FORCE', '', 'ZJ 07'],
  rafale: ['MARINE', '', '12'], gripen: ['', 'F 7', '39'], mirage: ['', '2', '07']
};

// Two orthographic views share one texture. Both are drawn in metres, with
// the nose to the left. The outer scale leaves room for filtered mip edges.
const size = 1024;
const scale = size / 24;
const paint = '#bac0c3';
const seam = '#68747b';
const ink = '#48525b';

function insignia(ctx: CanvasRenderingContext2D, spec: JetSpec, z: number, y: number, radius: number) {
  ctx.save();
  ctx.translate(z, y);
  ctx.scale(radius, radius);
  const disk = (r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const star = (r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = Math.PI * (i / 5 - .5);
      const d = i % 2 ? r * .39 : r;
      ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.fill();
  };
  if (spec.origin === 'UNITED STATES') {
    ctx.fillStyle = ink;
    ctx.fillRect(-1.95, -.41, 3.9, .82);
    disk(1, ink);
    ctx.fillStyle = paint;
    ctx.fillRect(-1.81, -.26, 3.62, .52);
    disk(.89, ink);
    star(.84, paint);
  } else if (spec.id === 'fulcrum' || spec.id === 'flanker' || spec.id === 'berkut') {
    star(1, '#d9d8d2');
    star(.87, '#a72e2e');
  } else if (spec.id === 'gripen') {
    disk(1, '#344962');
    for (const [x, y] of [[-.35, -.22], [.35, -.22], [0, .33]]) {
      ctx.fillStyle = '#dec267';
      ctx.fillRect(x - .23, y, .46, .14);
      for (const dx of [-.19, 0, .19]) ctx.fillRect(x + dx - .04, y - .14, .08, .14);
    }
  } else {
    const french = spec.origin === 'FRANCE';
    disk(1, french ? '#a83e3e' : '#354762');
    disk(.67, '#dedbd1');
    disk(.33, french ? '#354762' : '#a83e3e');
  }
  ctx.restore();
}

function atlas(spec: JetSpec) {
  const canvas = document.createElement('canvas');
  canvas.width = size * 2;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const { wing, cockpit, nose, tail, fin, intake, body, span, engine } = layouts[spec.id];
  const [service, code, number] = markings[spec.id];
  const stealth = spec.shape === 'stealth';
  const mottled = spec.id === 'flanker' || spec.id === 'fulcrum' || spec.id === 'raptor' || spec.id === 'mirage';
  const line = (a: number, b: number, c: number, d: number, width = .024, color = seam) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(c, d);
    ctx.stroke();
  };
  const label = (text: string, x: number, y: number, height: number, color = ink) => {
    ctx.fillStyle = color;
    ctx.font = 'bold ' + height + 'px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y);
  };
  const hatch = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = '#abb3b7';
    ctx.strokeStyle = seam;
    ctx.lineWidth = .025;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, stealth ? .015 : .06);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#646b70';
    for (const sign of [0, 1]) {
      for (let i = 0; i < 5; i++) ctx.fillRect(x + .04 + (w - .08) * i / 4, y + .035 + sign * (h - .09), .028, .028);
    }
  };
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.translate(size / 2, size / 2);
  ctx.scale(scale, scale);
  if (mottled) {
    ctx.fillStyle = spec.id === 'flanker' ? '#8c9db3' : '#9ca6ac';
    for (const [z,x,rx,ry,angle] of [[-1,-1.3,3.4,1.25,-.6],[2,3,3.1,1.7,.4],[3,-5,2.6,1.4,-.45],[-4,1.1,2.2,1.5,.2],[6,.6,2.4,1.3,.28]]) {
      ctx.beginPath();
      ctx.ellipse(z,x,rx,ry,angle,0,Math.PI*2);
      ctx.fill();
    }
  }
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(1, side);
    for (let j = 1; j < wing.length; j++) {
      const [x0, a, b] = wing[j - 1];
      const [x1, c, d] = wing[j];
      const point = (s: number, t: number): [number, number] => [
        T.MathUtils.lerp(T.MathUtils.lerp(a, c, s), T.MathUtils.lerp(b, d, s), t),
        T.MathUtils.lerp(x0, x1, s)
      ];
      for (const [front, back, color] of [[0, .12, '#a7afb2'], [.79, 1, '#c7ccce']] as const) {
        ctx.beginPath();
        for (const p of [point(0, front), point(1, front), point(1, back), point(0, back)]) ctx.lineTo(...p);
        ctx.fillStyle = color;
        ctx.fill();
      }
      for (const t of [.12, .32, .68, .79]) line(...point(0, t), ...point(1, t), t === .79 ? .036 : .021);
      for (const s of [.15, .42, .72, .94]) {
        line(...point(s, .12), ...point(s, .79));
        if (!stealth) {
          for (let i = 0; i < 12; i++) {
            const [z, x] = point(s, .14 + i * .052);
            ctx.fillStyle = '#7a8286';
            ctx.fillRect(z, x + .04, .023, .025);
          }
        }
      }
      const [z, x] = point(.22, .53);
      hatch(z - .22, x - .17, .44, .34);
    }
    const last = wing.at(-1)!;
    const outer = span * .36;
    const first = wing[0];
    const t = (outer - first[0]) / (last[0] - first[0]);
    const chord = T.MathUtils.lerp((first[1] + first[2]) / 2, (last[1] + last[2]) / 2, t);
    if (side < 0 || spec.origin !== 'UNITED STATES') {
      ctx.translate(chord, outer);
      ctx.rotate(-Math.PI / 2);
      insignia(ctx, spec, 0, 0, Math.min(.37, (last[2] - last[1]) * .19));
    } else if (spec.id === 'hornet') {
      ctx.rotate(-Math.PI / 2);
      label('NAVY', -outer, chord, .49);
    }
    ctx.restore();
    const x = side * (engine || body * .54);
    line(cockpit + 1.3, x, tail - 1, x, .034);
    hatch(cockpit + 2.05, x - .21, .59, .42);
    const tint = ctx.createLinearGradient(tail - 3.6, 0, tail, 0);
    tint.addColorStop(0, 'rgba(68,53,43,0)');
    tint.addColorStop(1, 'rgba(68,53,43,.46)');
    ctx.fillStyle = tint;
    ctx.fillRect(tail - 3.6, x - .58, 3.6, 1.16);
  }
  for (const z of [cockpit - 1.85, cockpit + 1.73, intake + .56, .63, 2.24, tail - 2.2]) {
    line(z, -body, z, body);
  }
  hatch(.03, -.35, .78, .7);
  hatch(2.56, -.26, .64, .52);
  ctx.save();
  ctx.rotate(-Math.PI / 2);
  label('NO STEP', -body - .36, 2.37, .14);
  label('NO STEP', body + .36, 2.37, .14);
  ctx.restore();

  // The side view has extra resolution around the cockpit and tail.
  for (const side of [-1, 1]) {
    const center = side < 0 ? .375 : .875;
    ctx.setTransform(scale, 0, 0, -scale, size * 1.5, size * center);
    ctx.fillStyle = '#a2acb0';
    ctx.fillRect(-12, .28, 24, 4.7);
    for (const z of [cockpit - 1.92, cockpit + 1.68, intake + .56, .63, 2.24, tail - 2.2]) {
      line(z, -.98, z, .76);
    }
    line(nose + 1.92, .15, cockpit + 1.4, .35);
    line(cockpit + 1.4, .35, tail - 1.1, .25);
    hatch(cockpit - 1.51, -.33, .56, .25);
    hatch(intake + .34, -.34, .68, .38);
    hatch(tail - 2.8, -.36, .87, .39);
    ctx.save();
    ctx.scale(-side, -1);
    const mark = (text: string, z: number, y: number, height: number, color = ink) =>
      label(text, -side*z, -y, height, color);
    const red = spec.id === 'fulcrum' || spec.id === 'flanker' || spec.id === 'berkut';
    const numberZ = Math.max(cockpit - 2.25, nose + (cockpit - nose) * .52 + .41);
    mark(number, numberZ, -.07, .27, red ? '#9a3432' : ink);
    mark('RESCUE', cockpit - .81, .32, .13, '#e6b94e');
    mark('DANGER', intake + .24, .01, .125, '#ad4236');
    mark(service, tail - 3.68, -.17, .285);
    mark(code, tail - 1.66, fin * .71, .43);
    if (spec.id === 'hornet') mark('207', tail - 1.72, fin * .55, .22);
    else if (service === 'USAF') mark('AF ' + number, tail - 1.76, fin * .54, .18);
    if (!service) insignia(ctx, spec, -side*(tail - 1.76), -fin*.66, .29);
    else if (spec.id !== 'tigershark') insignia(ctx, spec, -side*(cockpit + .79), .07, .185);
    ctx.restore();
    ctx.fillStyle = '#ae3b33';
    ctx.beginPath();
    ctx.moveTo(cockpit - .14, .35);
    ctx.lineTo(cockpit + .14, .35);
    ctx.lineTo(cockpit, .1);
    ctx.fill();
    ctx.fillStyle = '#dfdcce';
    ctx.fillRect(cockpit - .06, .26, .12, .034);
    line(tail - 1.22, .35, tail - 1.08, fin + .2, .05, ink);
    line(tail - 3.05, fin * .48, tail - .91, fin * .48);
    for (let j = 0; j < 6; j++) line(intake + .52 + j * .095, -.55, intake + .55 + j * .095, -.37, .042, ink);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.flipY = false;
  texture.anisotropy = 4;
  return texture;
}

const textures = new Map<string, { texture: T.CanvasTexture, users: number }>();
const finish=new T.TextureLoader().load('/world/materials/airframe.webp');
finish.wrapS=finish.wrapT=T.RepeatWrapping;
finish.anisotropy=4;

export function paintedSkin(spec: JetSpec) {
  const shared = textures.get(spec.id) ?? { texture: atlas(spec), users: 0 };
  textures.set(spec.id, shared);
  shared.users++;
  const layout = layouts[spec.id];
  const skin = new T.MeshStandardMaterial({
    color: spec.color, roughness: .47, metalness: .08, side: T.DoubleSide,
    bumpMap: shared.texture, bumpScale: .024
  });
  skin.addEventListener('dispose', () => {
    if (--shared.users === 0) {
      shared.texture.dispose();
      textures.delete(spec.id);
    }
  });
  const wetness={value:0};
  skin.userData.wetness=wetness;
  skin.userData.waterBounce={value:new T.Color(0)};
  skin.userData.waterLight={value:null};
  skin.onBeforeCompile = shader => {
    shader.uniforms.paintFinish={value:finish};
    shader.uniforms.wetness=wetness;
    shader.uniforms.waterBounce=skin.userData.waterBounce;
    shader.uniforms.waterLight=skin.userData.waterLight;
    shader.uniforms.airframeInfo = {value: new T.Vector4(layout.cockpit,layout.body,layout.intake,layout.tail)};
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      attribute vec3 airframe;
      varying vec3 panelPosition;
      varying vec3 panelNormal;
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      panelPosition = airframe;
      panelNormal = normal;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 panelPosition;
      varying vec3 panelNormal;
      uniform vec4 airframeInfo;
      uniform sampler2D paintFinish;
      uniform float wetness;
      uniform vec3 waterBounce;
      uniform sampler2D waterLight;
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 p = panelPosition;
      vec3 n = normalize(panelNormal);
      vec2 plan = vec2(.25 + p.z / 48., .5 + p.x / 24.);
      // A canted fin has two visible faces, each with its own stencil orientation.
      float face = gl_FrontFacing ? n.x : -n.x;
      vec2 side = vec2(.75 + p.z / 48., (face < 0. ? .375 : .875) - p.y / 24.);
      float blend = smoothstep(.42, .87, abs(n.x));
      blend *= 1.-smoothstep(1.8,2.5,abs(p.x))*(1.-smoothstep(.35,.85,p.y));
      vec3 plate = mix(texture2D(bumpMap, plan).rgb, texture2D(bumpMap, side).rgb, blend);
      vec3 weight=pow(abs(n),vec3(5.));
      weight/=max(.001,dot(weight,vec3(1.)));
      vec4 fx=texture2D(paintFinish,p.zy/1.9);
      vec4 fy=texture2D(paintFinish,p.zx/1.9);
      vec4 fz=texture2D(paintFinish,p.xy/1.9);
      vec4 coat=fx*weight.x+fy*weight.y+fz*weight.z;
      float tone = dot(plate, vec3(.22,.7,.08));
      float wear = sin(p.x*7.+p.z*2.4)*sin(p.z*4.-p.x*6.)*.018;
      // Fine finish variation follows airflow from the panel seams.
      float streak = sin(p.x*46.+p.y*23.+p.z*.85)*sin(p.x*29.-p.y*38.+p.z*.44);
      streak *= 1.-smoothstep(.025,.12,fwidth(p.x)+fwidth(p.y));
      wear+=streak*.028*(.32+.68*coat.a);
      float grain = sin(p.z*139.+p.x*191.)*sin(p.y*252.-p.x*86.);
      grain *= 1.-smoothstep(.025,.11,fwidth(p.z)+fwidth(p.x));
      float recess = 1.-smoothstep(.38,.72,tone);
      float edge = smoothstep(.75,.86,tone);
      float scratch = sin(p.x*183.+p.z*14.)*sin(p.z*27.+p.y*135.);
      float exposed = edge*smoothstep(.87,.99,scratch)*smoothstep(.1,.6,abs(n.y));
      exposed *= 1.-smoothstep(.008,.07,fwidth(p.x)+fwidth(p.z));
      // Contact darkening at the canopy sill, wing roots and engine fairings.
      float body = airframeInfo.y;
      float sill = length(vec2(abs(p.x)*1.8, (p.z-airframeInfo.x)*.48));
      float cockpitAO = (1.-smoothstep(.45,1.2,sill))*smoothstep(.22,.56,p.y);
      float rootAO = (1.-smoothstep(.12,.85,abs(abs(p.x)-body))) *
                     (1.-smoothstep(.05,.56,abs(p.y-.1))) *
                     smoothstep(airframeInfo.z-.5,airframeInfo.z+.5,p.z);
      float aft = smoothstep(airframeInfo.w-2.4,airframeInfo.w,p.z);
      float shadow = 1.-.21*rootAO-.23*cockpitAO-.12*aft;
      shadow *= 1.-.13*smoothstep(.6,1.,abs(n.x))*(1.-smoothstep(.24,.8,p.y));
      shadow *= 1.-.15*(1.-smoothstep(-.45,.1,p.y));
      vec3 finish = plate / vec3(.73,.75,.765);
      diffuseColor.rgb *= finish*finish * (shadow + wear + grain*.012);
      diffuseColor.rgb *= clamp(.94+coat.a*.3,.86,1.08)*(1.-wetness*.11);
      diffuseColor.rgb *= 1.-.055*smoothstep(.05,.29,abs(streak))*(1.-smoothstep(.52,.75,tone));
      diffuseColor.rgb *= mix(vec3(1.),vec3(.78,.71,.65),aft);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.57,.59,.62),exposed*.86);
      float height = bumpScale * (tone + wear*.32 + grain*.007);
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + wear*2. + grain*.035 + recess*.13 - edge*.09-exposed*.18
        +(coat.b-.5)*.25-wetness*.19,.18,.82);
    `).replace('#include <metalnessmap_fragment>', `
      #include <metalnessmap_fragment>
      metalnessFactor = mix(metalnessFactor,.82,exposed);
    `).replace('#include <normal_fragment_maps>', `
      vec3 abrasion=vec3(0.,fx.g-.5,fx.r-.5)*weight.x+
                    vec3(fy.g-.5,0.,fy.r-.5)*weight.y+vec3(fz.rg-.5,0.)*weight.z;
      vec2 gradient = vec2(dFdx(height),dFdy(height));
      gradient-=vec2(dot(dFdx(p),abrasion),dot(dFdy(p),abrasion))*.37;
      normal = perturbNormalArb(-vViewPosition,normal,gradient,faceDirection);
    `).replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      if(length(waterBounce)>.001){
        vec3 worldPos=cameraPosition-transpose(mat3(viewMatrix))*vViewPosition;
        float facing=max(0.,-dot(normal,viewMatrix[1].xyz));
        float flicker=texture2D(waterLight,worldPos.xz/74.).r;
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*waterBounce*facing*(.5+.5*flicker);
      }
    `);
  };
  return skin;
}

// Keep the paint fixed to hinged parts in their rest pose.
export function panelCoordinates(geometry: T.BufferGeometry, offset = new T.Vector3()) {
  const position = geometry.attributes.position;
  const coords = new T.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
  for (let i = 0; i < position.count; i++) {
    coords.setXYZ(i, position.getX(i) + offset.x, position.getY(i) + offset.y, position.getZ(i) + offset.z);
  }
  geometry.setAttribute('airframe', coords);
}
