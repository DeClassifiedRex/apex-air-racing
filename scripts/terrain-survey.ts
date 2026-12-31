import { mkdirSync, writeFileSync } from 'node:fs';
import { COURSES } from '../src/data';
import { createRoute } from '../src/routes';

mkdirSync('test-results/terrain',{recursive:true});
const survey=COURSES.map(course=>{
  const route=createRoute(course);
  return {...course,points:route.getSpacedPoints(Math.ceil(route.getLength()/10)).map(p=>p.toArray())};
});
writeFileSync('test-results/terrain/survey.json',JSON.stringify(survey));
