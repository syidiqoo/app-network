import busRaw from './templates/bus.json';
import meshRaw from './templates/mesh.json';
import ringRaw from './templates/ring.json';
import smallOfficeRaw from './templates/small-office.json';
import starRaw from './templates/star.json';
import treeRaw from './templates/tree.json';
import { parseProject } from './model';
import type { NettopoProject } from './types';

export type TemplateMeta = {
  id: string;
  name: string;
  description: string;
  project: NettopoProject;
};

export const TEMPLATES: TemplateMeta[] = [
  {
    id: 'star',
    name: 'Star',
    description: '1 switch, 4 PCs',
    project: parseProject(starRaw),
  },
  {
    id: 'bus',
    name: 'Bus',
    description: 'Backbone cable, 4 PCs',
    project: parseProject(busRaw),
  },
  {
    id: 'ring',
    name: 'Ring',
    description: '4 switches in a ring',
    project: parseProject(ringRaw),
  },
  {
    id: 'mesh',
    name: 'Mesh',
    description: '4 fully connected routers',
    project: parseProject(meshRaw),
  },
  {
    id: 'tree',
    name: 'Tree',
    description: '1 main switch, 2 branch switches, 4 PCs',
    project: parseProject(treeRaw),
  },
  {
    id: 'small-office',
    name: 'Small Office',
    description: 'Internet, router, switch, access point, printer, PC, laptop',
    project: parseProject(smallOfficeRaw),
  },
];
