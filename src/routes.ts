import * as T from 'three';
import type { Course } from './data';

// Metres east, south and above sea level. Each survey starts on its own
// approach straight. Closed cubic B-splines keep curvature continuous.
export type Point = [number, number, number];
export const paths: Record<string, Point[]> = {
  alpine: [
    [-2400,900,660],[-1500,900,710],[-650,1280,810],[250,1470,880],
    [1250,900,1040],[2100,1050,1250],[2820,400,1460],[2480,-600,1560],
    [1450,-1360,1400],[200,-1210,1070],[-900,-1850,790],[-2350,-1590,630],
    [-3150,-760,590],[-3200,370,620]
  ],
  canyon: [
    [-1750,-1800,280],[-750,-1800,265],[100,-1800,275],[740,-1160,305],[380,-510,310],
    [-520,-420,330],[-1510,-360,260],[-1800,180,240],[-1500,900,245],[-460,730,255],
    [810,490,280],[1860,1120,320],[2350,1670,340],[2070,2460,350],[1200,2490,350],
    [-740,2200,310],[-2360,1960,290],[-3070,980,270],[-3050,-920,275],[-2600,-1800,280]
  ],
  pacific: [
    [0,-1950,210],[2100,-1950,185],[3450,-1950,220],[4120,-1180,260],
    [3330,210,420],[1810,1830,340],[520,3020,220],[-610,3100,180],
    [-1590,2020,230],[-2580,620,345],[-3890,-830,400],[-3600,-1950,250],[-2250,-1950,220]
  ],
  arctic: [
    [510,2200,255],[450,1420,285],[360,0,485],[780,-1130,840],[520,-2420,1110],
    [-450,-3180,1180],[-1440,-2600,1120],[-1520,-1650,880],[-2110,-790,580],
    [-1250,60,360],[-1390,1020,250],[-2290,1710,260],[-1940,2780,345],
    [-870,3460,315],[200,3410,260],[540,2820,240]
  ],
  metro: [
    [-900,-1850,300],[700,-1850,300],[2040,-1850,350],[2650,-1380,420],
    [2650,-520,530],[1980,-20,555],[100,-20,435],[-550,460,300],
    [-550,1530,265],[-1100,2180,320],[-2080,2180,445],[-2600,1530,455],
    [-2600,250,340],[-2600,-1300,295],[-1980,-1850,300]
  ],
  volcano: [
    [1250,2350,400],[2110,1790,650],[2760,550,920],[2340,-910,1190],
    [1170,-1940,1450],[-320,-2200,1650],[-1760,-1600,1800],[-2330,-290,1880],
    [-1840,990,1790],[-810,1360,1670],[30,760,1540],[290,-120,1430],
    [1010,-445,1320],[1540,160,1100],[1100,990,850],[-130,1790,570],[100,2490,400],[670,2620,320]
  ],
  fjord: [
    [-2300,-550,320],[-1450,-550,305],[-350,730,480],[720,680,360],
    [1430,-850,310],[2180,-850,360],[2970,300,530],[2610,1630,490],
    [1270,2450,370],[110,1680,330],[-1290,2430,520],[-2650,1230,380],
    [-3340,460,330],[-3100,-120,325],[-2700,-350,325]
  ],
  dunes: [
    [0,650,300],[2150,650,270],[3510,650,275],[4170,210,315],[4200,-410,400],
    [3610,-880,455],[2280,-960,320],[1410,-1470,270],[300,-840,295],
    [-610,-1420,380],[-1930,-870,310],[-3590,-910,315],[-4300,-530,420],
    [-4370,40,425],[-3630,650,355],[-2300,650,290]
  ],
  monsoon: [
    [-2800,350,210],[-2000,350,180],[-980,20,305],[-480,-820,560],
    [500,-1230,720],[1590,-845,615],[1960,220,295],[3010,940,225],
    [2750,2100,320],[1730,2300,540],[820,1530,710],[-130,1090,620],
    [-1160,2130,390],[-2460,2020,260],[-3310,1580,195],[-3710,850,215],[-3250,260,210]
  ],
  midnight: [
    [-2093,-2038,874],[-1183,-2038,1088],[-155,-1984,1330],[690,-1390,1570],
    [780,-540,1350],[80,-300,1150],[-750,-450,846],[-1510,100,640],
    [-1470,870,820],[-620,1280,1080],[500,700,1410],[1570,910,1680],
    [1780,1940,1910],[770,2970,1730],[-540,2080,1350],[-1810,2860,985],
    [-2710,2050,754],[-2640,1050,840],[-3190,100,1120],[-3490,-920,1010],[-2870,-1830,850]
  ]
};

export class Circuit extends T.Curve<T.Vector3> {
  readonly points: T.Vector3[];
  constructor(points: Point[]) {
    super();
    this.points = points.map(([x,z,y]) => new T.Vector3(x,y,z));
    this.arcLengthDivisions = 4096;
  }
  getPoint(t: number, out = new T.Vector3()) {
    const n = this.points.length;
    const scaled = t*n, i = Math.floor(scaled), u = scaled-i, v = 1-u;
    return out.copy(this.points[(i+n-1)%n]).multiplyScalar(v*v*v)
      .addScaledVector(this.points[i%n], 4-6*u*u+3*u*u*u)
      .addScaledVector(this.points[(i+1)%n], 4-6*v*v+3*v*v*v)
      .addScaledVector(this.points[(i+2)%n], u*u*u).divideScalar(6);
  }
}

export function createRoute(course: Course) {
  return new Circuit(paths[course.id]);
}

export function routeInfo(course: Course) {
  const route = createRoute(course);
  const points = route.getSpacedPoints(400);
  const box = new T.Box3().setFromPoints(points);
  const length = route.getLength();
  const center = box.getCenter(new T.Vector3());
  const extent = box.getSize(new T.Vector3());
  return {points, length, center, extent, min:box.min.y, max:box.max.y};
}

export function spawnPoint(route: Circuit, progress: number, slot=0) {
  const t = (Math.max(0,progress-1)%20)/20;
  const direction = route.getTangentAt(t);
  const position = route.getPointAt(t).addScaledVector(direction,progress ? 35 : -190-slot*30);
  if(!progress && slot) {
    const lateral = new T.Vector3(-direction.z,0,direction.x).normalize();
    position.addScaledVector(lateral,slot%2 ? 35 : -35);
  }
  return {position,direction};
}

// A recovery is separate from the starting grid. Re-fly the approach to
// the last accepted gate without counting that gate twice. Use a wrapped
// arc-length offset so the same rule works across the finish line.
export function recoveryPoint(route: Circuit, progress: number) {
  const length=route.getLength();
  const gate=progress%20;
  const runUp=progress===0?760:length/20+220;
  const t=(gate/20-runUp/length+1)%1;
  const position=route.getPointAt(t);
  const lookAhead=route.getPointAt((t+160/length)%1);
  const direction=lookAhead.sub(position).normalize();
  return {position,direction};
}
