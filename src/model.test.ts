import { describe, expect, it } from 'vitest';
import {
  buildCableGeometry,
  handlePoint,
  nearestPointOnPolyline,
  turnCableWaypoints,
  waypointInsertIndex,
} from './geometry';
import {
  INVALID_FILE_MESSAGE,
  applySnapshot,
  canonicalSnapshot,
  clampAreaSize,
  connectedDevices,
  devicesInArea,
  duplicateData,
  formatPort,
  makeAreaNode,
  makeCableEdge,
  makeDeviceNode,
  makeIconNode,
  makeTextNode,
  nextDeviceName,
  nextFreePort,
  parsePortNumber,
  parseProject,
  parseProjectText,
  readProjectFile,
  reconnectCablePorts,
  serializeProject,
  slugify,
  snap,
  snapshotFromProject,
  snapshotsEqual,
  toProject,
  usedPortsOnDevice,
} from './model';
import { ICON_FILE_MESSAGE, isSafeSvgIcon, readIconFile } from './svgIcon';
import { TEMPLATES } from './templates';
import {
  AREA_LINE_STYLES,
  AREA_LINE_WIDTHS,
  DEVICE_TYPES,
  ICON_DEFAULT_SIZE,
  MAX_ICON_BYTES,
  TEXT_ALIGNS,
  TEXT_COLORS,
  type NettopoProject,
} from './types';

const VALID_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#0b6e6e"/></svg>';

function validProject(): NettopoProject {
  return {
    format: 'nettopo',
    version: 1,
    name: 'Lab',
    nodes: [
      {
        id: 'r1',
        type: 'device',
        position: { x: 16, y: 32 },
        data: { kind: 'device', deviceType: 'router', name: 'R1', ip: '', notes: '', portCount: 5 },
      },
      {
        id: 'sw1',
        type: 'device',
        position: { x: 160, y: 32 },
        data: { kind: 'device', deviceType: 'switch', name: 'SW1', ip: '10.0.0.2', notes: 'core', portCount: 5 },
      },
      {
        id: 't1',
        type: 'text',
        position: { x: 16, y: 160 },
        data: { kind: 'text', text: 'Floor 1', width: 240, align: 'left', color: '#17232F', bold: false },
      },
      {
        id: 'a1',
        type: 'area',
        position: { x: 0, y: 208 },
        data: { kind: 'area', title: 'LAN', width: 320, height: 208, lineStyle: 'dashed', lineWidth: 1 },
      },
    ],
    edges: [
      {
        id: 'e1',
        source: 'r1',
        target: 'sw1',
        sourceHandle: 'right',
        targetHandle: 'left',
        type: 'cable',
        data: {
          cableType: 'fiber',
          label: '',
          sourcePort: '',
          targetPort: '',
          waypoints: [{ x: 96, y: 80 }],
          corners: 'rounded',
        },
      },
    ],
  };
}

describe('templates', () => {
  it('provides six valid templates with real content', () => {
    expect(TEMPLATES.map((t) => t.name)).toEqual(['Star', 'Bus', 'Ring', 'Mesh', 'Tree', 'Small Office']);
    for (const template of TEMPLATES) {
      const parsed = parseProject(JSON.parse(JSON.stringify(template.project)));
      expect(parsed.nodes.length).toBeGreaterThan(0);
      expect(parsed.edges.length).toBeGreaterThan(0);
    }
  });

  it('matches the device count promised by the PRD', () => {
    const counts = Object.fromEntries(
      TEMPLATES.map((t) => [t.id, t.project.nodes.filter((n) => n.type === 'device').length]),
    );
    expect(counts).toEqual({ star: 5, bus: 4, ring: 4, mesh: 4, tree: 7, 'small-office': 7 });
  });

  it('assigns unique eth ports within each template device port count', () => {
    for (const template of TEMPLATES) {
      const devices = new Map(
        template.project.nodes
          .filter((node) => node.type === 'device')
          .map((node) => [node.id, node.data as { deviceType: string; portCount: number }]),
      );
      const used = new Map<string, Set<number>>();
      for (const edge of template.project.edges) {
        if (edge.data.cableType === 'wireless') continue;
        const endpoints = [
          [edge.source, edge.data.sourcePort],
          [edge.target, edge.data.targetPort],
        ] as const;
        for (const [deviceId, port] of endpoints) {
          if (port === '') continue;
          const number = parsePortNumber(port);
          expect(number, `${template.id} ${edge.id} ${deviceId} ${port}`).not.toBeNull();
          const device = devices.get(deviceId);
          expect(device, `${template.id} ${edge.id} missing device ${deviceId}`).toBeTruthy();
          if (!device || number === null) continue;
          expect(number).toBeLessThanOrEqual(device.portCount);
          const ports = used.get(deviceId) ?? new Set<number>();
          expect(ports.has(number), `${template.id} duplicate ${port} on ${deviceId}`).toBe(false);
          ports.add(number);
          used.set(deviceId, ports);
        }
      }
    }
  });

  it('routes every template cable orthogonally with its stored corner style', () => {
    for (const template of TEMPLATES) {
      const nodeById = new Map(template.project.nodes.map((n) => [n.id, n]));
      for (const edge of template.project.edges) {
        const source = nodeById.get(edge.source);
        const target = nodeById.get(edge.target);
        expect(source && target).toBeTruthy();
        if (!source || !target) continue;
        const size = { width: 132, height: 104 };
        const from = handlePoint(source.position, size, edge.sourceHandle);
        const to = handlePoint(target.position, size, edge.targetHandle);
        const geo = buildCableGeometry(from.x, from.y, to.x, to.y, {
          sourceSide: edge.sourceHandle,
          targetSide: edge.targetHandle,
          sourceBox: { x: source.position.x, y: source.position.y, ...size },
          targetBox: { x: target.position.x, y: target.position.y, ...size },
          waypoints: edge.data.waypoints,
          corners: edge.data.corners,
        });
        for (let i = 1; i < geo.points.length; i += 1) {
          const dx = Math.abs(geo.points[i].x - geo.points[i - 1].x);
          const dy = Math.abs(geo.points[i].y - geo.points[i - 1].y);
          expect(dx < 0.001 || dy < 0.001).toBe(true);
        }
        expect(geo.path.startsWith('M ')).toBe(true);
      }
    }
  });
});

describe('parseProject', () => {
  it('round-trips a serialized project', () => {
    const project = validProject();
    const restored = parseProjectText(serializeProject(project));
    expect(restored).toEqual(JSON.parse(JSON.stringify(project)));
    expect(restored.edges[0].data.waypoints).toEqual([{ x: 96, y: 80 }]);
  });

  it('opens older files without waypoints or corners as automatic routes with rounded corners', () => {
    const legacy = validProject();
    const edgeData = { ...legacy.edges[0].data } as Partial<NettopoProject['edges'][number]['data']>;
    delete edgeData.waypoints;
    delete edgeData.corners;
    const restored = parseProject({
      ...legacy,
      edges: [{ ...legacy.edges[0], data: edgeData }],
    });
    expect(restored.edges[0].data.waypoints).toEqual([]);
    expect(restored.edges[0].data.corners).toBe('rounded');
  });

  it('opens older devices with their type default port count', () => {
    const project = validProject();
    const restored = parseProject({
      ...project,
      nodes: project.nodes.map((node) =>
        node.id === 'r1'
          ? { ...node, data: { kind: 'device', deviceType: 'router', name: 'R1', ip: '', notes: '' } }
          : node,
      ),
    });
    expect(restored.nodes[0].data).toMatchObject({ portCount: 5 });
  });

  it('raises a device port count when a file already uses a higher eth port', () => {
    const project = validProject();
    project.edges[0].data.sourcePort = 'eth8';
    const restored = parseProject(project);
    expect(restored.nodes[0].data).toMatchObject({ portCount: 8 });
  });

  it('round-trips cable label offsets and rejects invalid ones', () => {
    const project = validProject();
    project.edges[0].data.labelOffset = { x: 12, y: -8 };
    project.edges[0].data.sourcePortOffset = { x: 4, y: 9 };
    const restored = parseProject(JSON.parse(serializeProject(project)));
    expect(restored.edges[0].data.labelOffset).toEqual({ x: 12, y: -8 });
    expect(restored.edges[0].data.sourcePortOffset).toEqual({ x: 4, y: 9 });
    expect(restored.edges[0].data.targetPortOffset).toBeUndefined();
    expect(() =>
      parseProject({
        ...validProject(),
        edges: [
          {
            ...validProject().edges[0],
            data: { ...validProject().edges[0].data, labelOffset: { x: 0, y: null } },
          },
        ],
      }),
    ).toThrow(INVALID_FILE_MESSAGE);
  });

  it('opens older text labels with the default style', () => {
    const project = validProject();
    const restored = parseProject({
      ...project,
      nodes: project.nodes.map((node) =>
        node.id === 't1' ? { ...node, data: { kind: 'text', text: 'Floor 1', width: 240 } } : node,
      ),
    });
    expect(restored.nodes[2].data).toEqual({
      kind: 'text',
      text: 'Floor 1',
      width: 240,
      align: 'left',
      color: '#17232F',
      bold: false,
    });
  });

  it('round-trips every text style', () => {
    for (const align of TEXT_ALIGNS) {
      for (const color of TEXT_COLORS) {
        const project = validProject();
        Object.assign(project.nodes[2].data, { align, color: color.value, bold: true });
        const restored = parseProject(JSON.parse(serializeProject(project)));
        expect(restored.nodes[2].data).toMatchObject({ align, color: color.value, bold: true });
      }
    }
  });

  it.each([
    ['unknown align', { align: 'justify' }],
    ['non-preset color', { color: '#FFFFFF' }],
    ['non-boolean bold', { bold: 'yes' }],
  ])('rejects text style with %s', (_label, style) => {
    const project = validProject();
    const input = {
      ...project,
      nodes: [
        ...project.nodes.slice(0, 2),
        {
          ...project.nodes[2],
          data: { kind: 'text', text: 'Floor 1', width: 240, align: 'left', color: '#17232F', bold: false, ...style },
        },
        ...project.nodes.slice(3),
      ],
    };
    expect(() => parseProject(input)).toThrow(INVALID_FILE_MESSAGE);
  });

  it('opens older areas with the default line style and thickness', () => {
    const project = validProject();
    const restored = parseProject({
      ...project,
      nodes: project.nodes.map((node) =>
        node.id === 'a1' ? { ...node, data: { kind: 'area', title: 'LAN', width: 320, height: 208 } } : node,
      ),
    });
    expect(restored.nodes[3].data).toMatchObject({ lineStyle: 'dashed', lineWidth: 1 });
  });

  it('round-trips every area line style and thickness', () => {
    for (const lineStyle of AREA_LINE_STYLES) {
      for (const lineWidth of AREA_LINE_WIDTHS) {
        const project = validProject();
        Object.assign(project.nodes[3].data, { lineStyle, lineWidth });
        const restored = parseProject(JSON.parse(serializeProject(project)));
        expect(restored.nodes[3].data).toMatchObject({ lineStyle, lineWidth });
      }
    }
  });

  it.each([
    ['unknown line style', { lineStyle: 'double' }],
    ['unknown line thickness', { lineWidth: 5 }],
    ['non-number line thickness', { lineWidth: '2' }],
  ])('rejects area style with %s', (_label, style) => {
    const project = validProject();
    const input = {
      ...project,
      nodes: project.nodes.map((node) =>
        node.id === 'a1'
          ? { ...node, data: { kind: 'area', title: 'LAN', width: 320, height: 208, ...style } }
          : node,
      ),
    };
    expect(() => parseProject(input)).toThrow(INVALID_FILE_MESSAGE);
  });

  it('round-trips every corner style and rejects unknown ones', () => {
    const project = validProject();
    for (const corners of ['sharp', 'rounded', 'curved'] as const) {
      project.edges[0].data.corners = corners;
      expect(parseProject(JSON.parse(serializeProject(project))).edges[0].data.corners).toBe(corners);
    }
    expect(() =>
      parseProject({
        ...validProject(),
        edges: [{ ...validProject().edges[0], data: { ...validProject().edges[0].data, corners: 'zigzag' } }],
      }),
    ).toThrow(INVALID_FILE_MESSAGE);
  });

  it.each([
    ['null', null],
    ['array', []],
    ['wrong format', { ...validProject(), format: 'drawio' }],
    ['wrong version', { ...validProject(), version: 2 }],
    ['missing nodes', { ...validProject(), nodes: undefined }],
    ['duplicate node id', { ...validProject(), nodes: [validProject().nodes[0], validProject().nodes[0]] }],
    [
      'unknown device type',
      {
        ...validProject(),
        nodes: [{ ...validProject().nodes[0], data: { ...validProject().nodes[0].data, deviceType: 'toaster' } }],
        edges: [],
      },
    ],
    [
      'edge to a text node',
      {
        ...validProject(),
        edges: [{ ...validProject().edges[0], target: validProject().nodes[2].id }],
      },
    ],
    ['self loop', { ...validProject(), edges: [{ ...validProject().edges[0], target: 'r1' }] }],
    ['bad handle', { ...validProject(), edges: [{ ...validProject().edges[0], sourceHandle: 'middle' }] }],
    ['bad cable type', { ...validProject(), edges: [{ ...validProject().edges[0], data: { ...validProject().edges[0].data, cableType: 'coax' } }] }],
    ['non-array waypoints', { ...validProject(), edges: [{ ...validProject().edges[0], data: { ...validProject().edges[0].data, waypoints: 'bent' } }] }],
    ['nan waypoint', { ...validProject(), edges: [{ ...validProject().edges[0], data: { ...validProject().edges[0].data, waypoints: [{ x: 0, y: null }] } }] }],
    ['too many waypoints', { ...validProject(), edges: [{ ...validProject().edges[0], data: { ...validProject().edges[0].data, waypoints: Array.from({ length: 65 }, (_, i) => ({ x: i, y: i })) } }] }],
    ['nan position', { ...validProject(), nodes: [{ ...validProject().nodes[0], position: { x: 0, y: null } }] }],
    ['area too small', { ...validProject(), nodes: [{ ...validProject().nodes[3], data: { kind: 'area', title: 'x', width: 10, height: 10 } }] }],
    ['zero ports on ethernet device', { ...validProject(), nodes: [{ ...validProject().nodes[0], data: { ...validProject().nodes[0].data, portCount: 0 } }] }],
    ['too many ports', { ...validProject(), nodes: [{ ...validProject().nodes[0], data: { ...validProject().nodes[0].data, portCount: 33 } }] }],
    ['ports on non-ethernet device', { ...validProject(), nodes: [{ ...validProject().nodes[0], data: { ...validProject().nodes[0].data, deviceType: 'printer', portCount: 1 } }] }],
  ])('rejects %s', (_label, input) => {
    expect(() => parseProject(input)).toThrow(INVALID_FILE_MESSAGE);
  });

  it('rejects malformed JSON', () => {
    expect(() => parseProjectText('{not json')).toThrow(INVALID_FILE_MESSAGE);
  });

  it('rejects unsupported project versions instead of guessing', () => {
    expect(() => parseProject({ ...validProject(), version: 2 })).toThrow(INVALID_FILE_MESSAGE);
  });
});

describe('custom SVG icons', () => {
  const iconProject = (data: Record<string, unknown>) => ({
    ...validProject(),
    nodes: [
      {
        id: 'i1',
        type: 'icon',
        position: { x: 0, y: 0 },
        data: { kind: 'icon', svg: VALID_SVG, size: 96, ...data },
      },
    ],
    edges: [],
  });

  it('round-trips the SVG and size', () => {
    const node = makeIconNode(VALID_SVG, { x: 17, y: 15 });
    expect(node.position).toEqual({ x: 16, y: 16 });
    expect(node.data).toEqual({ kind: 'icon', svg: VALID_SVG, size: ICON_DEFAULT_SIZE });
    const project = toProject('Lab', [node], []);
    expect(parseProject(JSON.parse(serializeProject(project))).nodes[0]).toEqual({
      id: node.id,
      type: 'icon',
      position: { x: 16, y: 16 },
      data: { kind: 'icon', svg: VALID_SVG, size: ICON_DEFAULT_SIZE },
    });
  });

  it('adds the SVG namespace when the uploaded file omits it', () => {
    const svg = '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';
    const restored = parseProject(iconProject({ svg, size: 64 }));
    expect(restored.nodes[0].data).toMatchObject({ kind: 'icon', size: 64 });
    expect((restored.nodes[0].data as { svg: string }).svg).toContain('xmlns="http://www.w3.org/2000/svg"');
  });

  it.each([
    ['script tag', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
    ['event handler', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'],
    ['foreignObject', '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>x</div></foreignObject></svg>'],
    ['external href', '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/a.png"/></svg>'],
    ['javascript href', '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect/></a></svg>'],
    [
      'DOCTYPE entity',
      '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg">&xxe;</svg>',
    ],
    ['external css url', '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(https://example.com/a.svg#g)"/></svg>'],
    ['animation', '<svg xmlns="http://www.w3.org/2000/svg"><rect><animate attributeName="x" to="10"/></rect></svg>'],
    ['non-SVG markup', '<html><body>hi</body></html>'],
  ])('rejects an icon with %s', (_label, svg) => {
    expect(() => parseProject(iconProject({ svg }))).toThrow(INVALID_FILE_MESSAGE);
  });

  it('accepts the embedded PNG href used by the bundled icon set', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><image width="256" height="256" href="data:image/png;base64,iVBORw0KGgo="/></svg>';
    expect(isSafeSvgIcon(svg)).toBe(true);
    expect(() => parseProject(iconProject({ svg }))).not.toThrow();
  });

  it.each([
    ['too small', 16],
    ['too large', 2048],
    ['not a number', 'big'],
  ])('rejects an icon size that is %s', (_label, size) => {
    expect(() => parseProject(iconProject({ size }))).toThrow(INVALID_FILE_MESSAGE);
  });

  it('rejects oversized SVG markup', () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg">${' '.repeat(MAX_ICON_BYTES)}</svg>`;
    expect(() => parseProject(iconProject({ svg }))).toThrow(INVALID_FILE_MESSAGE);
  });
});

describe('readIconFile', () => {
  it('loads a safe .svg file', async () => {
    const file = new File([VALID_SVG], 'custom.svg', { type: 'image/svg+xml' });
    await expect(readIconFile(file)).resolves.toBe(VALID_SVG);
  });

  it('rejects wrong extensions, oversized files and unsafe SVG', async () => {
    await expect(readIconFile(new File([VALID_SVG], 'custom.png', { type: 'image/png' }))).rejects.toThrow(
      ICON_FILE_MESSAGE,
    );
    await expect(readIconFile(new File([' '.repeat(MAX_ICON_BYTES + 1)], 'big.svg'))).rejects.toThrow(
      ICON_FILE_MESSAGE,
    );
    const unsafe = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    await expect(readIconFile(new File([unsafe], 'bad.svg'))).rejects.toThrow(ICON_FILE_MESSAGE);
  });
});

describe('readProjectFile', () => {
  it('loads a .nettopo file', async () => {
    const file = new File([serializeProject(validProject())], 'lab.nettopo', { type: 'application/json' });
    await expect(readProjectFile(file)).resolves.toMatchObject({ name: 'Lab' });
  });

  it('rejects the wrong extension and unreadable content', async () => {
    const wrongExt = new File([serializeProject(validProject())], 'lab.json');
    await expect(readProjectFile(wrongExt)).rejects.toThrow(INVALID_FILE_MESSAGE);
    const invalid = new File(['{"format":"other"}'], 'lab.nettopo');
    await expect(readProjectFile(invalid)).rejects.toThrow(INVALID_FILE_MESSAGE);
  });
});

describe('project helpers', () => {
  it('snaps positions to the 16px grid', () => {
    expect(snap(25)).toBe(32);
    expect(snap(23)).toBe(16);
    expect(snap(23, false)).toBe(23);
  });

  it('snaps, serializes and normalizes live diagrams', () => {
    const router = makeDeviceNode('router', { x: 17, y: 15 });
    const pc = makeDeviceNode('pc', { x: 200, y: 15 });
    expect(router.position).toEqual({ x: 16, y: 16 });
    const edge = makeCableEdge(router.id, pc.id, 'right', 'left', 'utp-crossover');
    expect(edge.data.waypoints).toEqual([]);
    expect(edge.data.corners).toBe('rounded');
    edge.data.waypoints = [{ x: 96, y: 80 }];
    edge.data.corners = 'curved';
    edge.sourceHandle = 'bogus' as never;
    const project = toProject('  Lab  ', [router, pc], [edge]);
    expect(project.name).toBe('Lab');
    expect(project.edges[0].sourceHandle).toBe('right');
    expect(project.edges[0].targetHandle).toBe('left');
    expect(project.edges[0].data.waypoints).toEqual([{ x: 96, y: 80 }]);
    expect(project.edges[0].data.corners).toBe('curved');
    expect(toProject('   ', [], []).name).toBe('Untitled topology');
  });

  it('creates text labels with the default style', () => {
    expect(makeTextNode('hello', { x: 0, y: 100 }).data).toEqual({
      kind: 'text',
      text: 'hello',
      width: 240,
      align: 'left',
      color: '#17232F',
      bold: false,
    });
  });

  it('drops cables that do not connect two devices', () => {
    const router = makeDeviceNode('router', { x: 0, y: 0 });
    const text = makeTextNode('hello', { x: 0, y: 100 });
    const edge = makeCableEdge(router.id, text.id, 'right', 'left', 'wireless');
    const project = toProject('Lab', [router, text], [edge]);
    expect(project.nodes).toHaveLength(2);
    expect(project.edges).toHaveLength(0);
  });

  it('names new devices uniquely', () => {
    const first = makeDeviceNode('pc', { x: 0, y: 0 }, 'PC');
    const second = makeDeviceNode('pc', { x: 0, y: 0 }, 'PC 2');
    expect(nextDeviceName([first, second], 'pc')).toBe('PC 3');
    expect(nextDeviceName([], 'router')).toBe('Router');
  });

  it('sets and validates ethernet port defaults per device type', () => {
    expect(makeDeviceNode('internet', { x: 0, y: 0 }).data).toMatchObject({ portCount: 1 });
    expect(makeDeviceNode('router', { x: 0, y: 0 }).data).toMatchObject({ portCount: 5 });
    expect(makeDeviceNode('switch-poe', { x: 0, y: 0 }).data).toMatchObject({ portCount: 6 });
    expect(makeDeviceNode('smartphone', { x: 0, y: 0 }).data).toMatchObject({ portCount: 0 });
    expect(makeDeviceNode('printer', { x: 0, y: 0 }).data).toMatchObject({ portCount: 0 });
    expect(formatPort(3)).toBe('eth3');
    expect(parsePortNumber('eth12')).toBe(12);
    expect(parsePortNumber('Gi0/1')).toBeNull();
  });

  it('finds free ports and ignores ports on wireless cables', () => {
    const router = makeDeviceNode('router', { x: 0, y: 0 });
    const pc = makeDeviceNode('pc', { x: 200, y: 0 });
    const first = makeCableEdge(router.id, pc.id, 'right', 'left', 'utp-straight');
    first.data.sourcePort = 'eth1';
    first.data.targetPort = 'eth1';
    const wireless = makeCableEdge(router.id, pc.id, 'right', 'left', 'wireless');
    wireless.data.sourcePort = 'eth2';
    expect(usedPortsOnDevice(router.id, [first, wireless]).has(1)).toBe(true);
    expect(usedPortsOnDevice(router.id, [first, wireless]).has(2)).toBe(false);
    expect(nextFreePort(router.id, router.data as never, [first])).toBe('eth2');
    const full = makeDeviceNode('internet', { x: 0, y: 0 });
    const used = makeCableEdge(full.id, pc.id, 'right', 'left', 'utp-straight');
    used.data.sourcePort = 'eth1';
    expect(nextFreePort(full.id, full.data as never, [used])).toBeNull();
  });

  it('keeps ports on unchanged reconnect endpoints and assigns free ports on new ones', () => {
    const sw = makeDeviceNode('switch', { x: 0, y: 0 }, 'Core');
    const sw2 = makeDeviceNode('switch', { x: 200, y: 0 }, 'Edge');
    const pc = makeDeviceNode('pc', { x: 400, y: 0 }, 'PC');
    const phone = makeDeviceNode('smartphone', { x: 600, y: 0 }, 'Phone');
    const internet = makeDeviceNode('internet', { x: 800, y: 0 }, 'WAN');
    const edge = makeCableEdge(sw.id, pc.id, 'right', 'left', 'utp-straight');
    edge.data.sourcePort = 'eth2';
    edge.data.targetPort = 'eth1';
    const other = makeCableEdge(sw2.id, internet.id, 'right', 'left', 'utp-straight');
    other.data.sourcePort = 'eth1';
    other.data.targetPort = 'eth1';
    expect(reconnectCablePorts(edge, { source: sw.id, target: pc.id }, [sw, sw2, pc], [edge, other])).toEqual({
      sourcePort: 'eth2',
      targetPort: 'eth1',
    });
    expect(reconnectCablePorts(edge, { source: sw2.id, target: pc.id }, [sw, sw2, pc], [edge, other])).toEqual({
      sourcePort: 'eth2',
      targetPort: 'eth1',
    });
    expect(reconnectCablePorts(edge, { source: sw.id, target: phone.id }, [sw, pc, phone], [edge])).toEqual({
      sourcePort: 'eth2',
      targetPort: '',
    });
    expect(reconnectCablePorts(edge, { source: sw.id, target: internet.id }, [sw, pc, internet], [edge, other])).toBeNull();
    const wireless = makeCableEdge(sw.id, pc.id, 'right', 'left', 'wireless');
    wireless.data.sourcePort = 'eth3';
    wireless.data.targetPort = 'eth1';
    expect(reconnectCablePorts(wireless, { source: sw2.id, target: pc.id }, [sw, sw2, pc], [wireless])).toEqual({
      sourcePort: '',
      targetPort: '',
    });
  });

  it('lists connected devices naturally ordered by number then letter', () => {
    const hub = makeDeviceNode('switch', { x: 0, y: 0 }, 'Core');
    const pc10 = makeDeviceNode('pc', { x: 0, y: 0 }, 'PC 10');
    const pc2 = makeDeviceNode('pc', { x: 0, y: 0 }, 'PC 2');
    const alpha = makeDeviceNode('laptop', { x: 0, y: 0 }, '2nd Laptop');
    const zeta = makeDeviceNode('server', { x: 0, y: 0 }, 'Alpha');
    const edge = (source: string, target: string) => makeCableEdge(source, target, 'right', 'left', 'utp-straight');
    const result = connectedDevices(
      hub.id,
      [hub, pc10, pc2, alpha, zeta],
      [
        edge(hub.id, pc10.id),
        edge(hub.id, pc2.id),
        edge(alpha.id, hub.id),
        edge(zeta.id, hub.id),
        edge(hub.id, pc10.id),
      ],
    );
    expect(result.map((node) => (node.data as { name: string }).name)).toEqual([
      '2nd Laptop',
      'Alpha',
      'PC 2',
      'PC 10',
    ]);
  });

  it('supports every device type', () => {
    expect(DEVICE_TYPES).toHaveLength(16);
    expect(DEVICE_TYPES).toEqual(expect.arrayContaining(['switch-poe', 'cctv', 'cctv-outdoor', 'nvr']));
  });

  it('creates a slug for download names', () => {
    expect(slugify('Small Office 2026!')).toBe('small-office-2026');
    expect(slugify('   ')).toBe('nettopo-project');
  });

  it('clamps and rounds area resize dimensions', () => {
    expect(clampAreaSize(10)).toBe(96);
    expect(clampAreaSize(96)).toBe(96);
    expect(clampAreaSize(320.6)).toBe(321);
    expect(clampAreaSize(9000)).toBe(8000);
  });

  it('lists devices whose center is inside an area', () => {
    const area = makeAreaNode({ x: 160, y: 160 }, 'Room');
    const inside = makeDeviceNode('pc', { x: 304, y: 224 }, 'Inside PC');
    const boundary = { ...makeDeviceNode('laptop', { x: 432, y: 272 }, 'Edge Laptop'), position: { x: 414, y: 264 } };
    const outsideRight = makeDeviceNode('server', { x: 496, y: 224 }, 'Outside Right');
    const outsideBottom = makeDeviceNode('printer', { x: 304, y: 384 }, 'Outside Bottom');
    const devices = devicesInArea(area, [outsideRight, inside, outsideBottom, boundary]);
    expect(devices.map((node) => node.id)).toEqual([inside.id, boundary.id]);
  });
});

describe('history snapshots', () => {
  it('produces canonical snapshots that ignore selection and volatile state', () => {
    const project = validProject();
    const live = applySnapshot(snapshotFromProject(project), {
      nodes: [project.nodes[0].id],
      edges: [project.edges[0].id],
    });
    expect(live.nodes[0].selected).toBe(true);
    expect(live.nodes[3]).toMatchObject({ className: 'area-node-wrapper', zIndex: -1, dragHandle: '.area-title' });
    expect(canonicalSnapshot(live.nodes, live.edges)).toEqual(canonicalSnapshot(applySnapshot(snapshotFromProject(project)).nodes, applySnapshot(snapshotFromProject(project)).edges));
  });

  it('detects edits and ignores selection-only changes', () => {
    const project = validProject();
    const base = applySnapshot(snapshotFromProject(project));
    const before = canonicalSnapshot(base.nodes, base.edges);
    const selected = applySnapshot(snapshotFromProject(project), { nodes: ['r1'] });
    expect(snapshotsEqual(before, canonicalSnapshot(selected.nodes, selected.edges))).toBe(true);
    const moved = base.nodes.map((n) => (n.id === 'r1' ? { ...n, position: { x: 48, y: 32 } } : n));
    expect(snapshotsEqual(before, canonicalSnapshot(moved, base.edges))).toBe(false);
  });

  it('duplicates nodes with new ids, cascaded positions and internal cables', () => {
    const project = validProject();
    const live = applySnapshot(snapshotFromProject(project));
    const copy = duplicateData(live.nodes, live.edges, [live.nodes[0].id, live.nodes[1].id], []);
    expect(copy.nodes).toHaveLength(2);
    expect(copy.edges).toHaveLength(1);
    expect(copy.nodes[0].id).not.toBe(live.nodes[0].id);
    expect(copy.nodes[0].position).toEqual({ x: 48, y: 64 });
    expect(copy.edges[0].source).toBe(copy.nodes[0].id);
    expect(copy.edges[0].target).toBe(copy.nodes[1].id);
    expect(copy.edges[0].id).not.toBe(live.edges[0].id);
    expect(copy.edges[0].data).toEqual(live.edges[0].data);
    expect(copy.edges[0].data.waypoints).not.toBe(live.edges[0].data.waypoints);
    expect(copy.edges[0].data.waypoints[0]).not.toBe(live.edges[0].data.waypoints[0]);
  });

  it('keeps waypoints when applying and canonicalizing a snapshot', () => {
    const project = validProject();
    const live = applySnapshot(snapshotFromProject(project));
    const moved = live.edges.map((e) => ({ ...e, data: { ...e.data, waypoints: [{ x: 128, y: 64 }] } }));
    expect(canonicalSnapshot(live.nodes, moved).edges[0].data.waypoints).toEqual([{ x: 128, y: 64 }]);
  });
});

function expectOrthogonal(points: { x: number; y: number }[]) {
  for (let i = 1; i < points.length; i += 1) {
    const dx = Math.abs(points[i].x - points[i - 1].x);
    const dy = Math.abs(points[i].y - points[i - 1].y);
    expect(dx < 0.001 || dy < 0.001).toBe(true);
    expect(dx + dy).toBeGreaterThan(0.001);
  }
}

const LEFT_BOX = { x: 0, y: 0, width: 40, height: 100 };
const RIGHT_BOX = { x: 160, y: 0, width: 40, height: 100 };

describe('cable geometry', () => {
  it('anchors cables at eight handle points matching React Flow handle boxes', () => {
    const size = { width: 132, height: 96 };
    expect(handlePoint({ x: 0, y: 0 }, size, 'right')).toEqual({ x: 137, y: 48 });
    expect(handlePoint({ x: 0, y: 0 }, size, 'left')).toEqual({ x: -5, y: 48 });
    expect(handlePoint({ x: 0, y: 0 }, size, 'top')).toEqual({ x: 66, y: -5 });
    expect(handlePoint({ x: 0, y: 0 }, size, 'bottom')).toEqual({ x: 66, y: 101 });
    expect(handlePoint({ x: 0, y: 0 }, size, 'top-left')).toEqual({ x: -5, y: 0 });
    expect(handlePoint({ x: 0, y: 0 }, size, 'top-right')).toEqual({ x: 137, y: 0 });
    expect(handlePoint({ x: 0, y: 0 }, size, 'bottom-right')).toEqual({ x: 137, y: 96 });
    expect(handlePoint({ x: 0, y: 0 }, size, 'bottom-left')).toEqual({ x: -5, y: 96 });
  });

  it('routes from corner handles with an orthogonal stub', () => {
    const geo = buildCableGeometry(45, 50, 155, 110, {
      sourceSide: 'top-right',
      targetSide: 'left',
      sourceBox: LEFT_BOX,
      targetBox: RIGHT_BOX,
    });
    expectOrthogonal(geo.points);
    expect(geo.points[0]).toEqual({ x: 45, y: 50 });
    expect(geo.points[geo.points.length - 1]).toEqual({ x: 155, y: 110 });
  });

  it('keeps facing handles on the same axis as one straight line', () => {
    const geo = buildCableGeometry(45, 50, 155, 50, {
      sourceSide: 'right',
      targetSide: 'left',
      sourceBox: LEFT_BOX,
      targetBox: RIGHT_BOX,
    });
    expect(geo.points).toEqual([{ x: 45, y: 50 }, { x: 155, y: 50 }]);
    expect(geo.path).toBe('M 45 50 L 155 50');
    expect(geo.middle).toEqual({ x: 100, y: 50 });
    expect(geo.sourcePort.x).toBeCloseTo(62.6, 6);
    expect(geo.sourcePort.y).toBe(50);
    expect(geo.targetPort.x).toBeCloseTo(137.4, 6);
    expect(geo.targetPort.y).toBe(50);
    expect(geo.segments).toHaveLength(1);
  });

  it('routes offset facing handles as an orthogonal Z with rounded corners and labels on the path', () => {
    const geo = buildCableGeometry(45, 50, 155, 110, {
      sourceSide: 'right',
      targetSide: 'left',
      sourceBox: LEFT_BOX,
      targetBox: RIGHT_BOX,
    });
    expect(geo.points.map((p) => [p.x, p.y])).toEqual([
      [45, 50],
      [100, 50],
      [100, 110],
      [155, 110],
    ]);
    expectOrthogonal(geo.points);
    expect(geo.path).toContain('M 45 50');
    expect(geo.path).toContain('Q 100 50');
    expect(geo.path).toContain('Q 100 110');
    expect(geo.path.endsWith('L 155 110')).toBe(true);
    expect(geo.segments).toHaveLength(3);
    expect(geo.segments[0].addHandle).toEqual({ x: 72.5, y: 66 });
    expect(geo.sourcePort.y).toBe(50);
    expect(geo.targetPort.y).toBe(110);
    for (const point of [geo.sourcePort, geo.middle, geo.targetPort]) {
      const onPath = geo.segments.some(
        (segment) =>
          point.x >= Math.min(segment.start.x, segment.end.x) - 0.001 &&
          point.x <= Math.max(segment.start.x, segment.end.x) + 0.001 &&
          point.y >= Math.min(segment.start.y, segment.end.y) - 0.001 &&
          point.y <= Math.max(segment.start.y, segment.end.y) + 0.001,
      );
      expect(onPath).toBe(true);
    }
  });

  it('routes out and around when the handles point away from each other', () => {
    const oppositeBox = { x: -120, y: 0, width: 40, height: 100 };
    const geo = buildCableGeometry(45, 50, -125, 50, {
      sourceSide: 'right',
      targetSide: 'left',
      sourceBox: LEFT_BOX,
      targetBox: oppositeBox,
    });
    expectOrthogonal(geo.points);
    const xs = geo.points.map((p) => p.x);
    const ys = geo.points.map((p) => p.y);
    // Leaves right of the source and loops outside both boxes before entering the target from the left.
    expect(Math.max(...xs)).toBe(65);
    expect(Math.min(...xs)).toBe(-145);
    expect(Math.min(...ys)).toBeLessThan(-5);
    expect(geo.points[0]).toEqual({ x: 45, y: 50 });
    expect(geo.points[geo.points.length - 1]).toEqual({ x: -125, y: 50 });
    expect(geo.points[1]).toEqual({ x: 65, y: 50 });
    expect(geo.points[geo.points.length - 2]).toEqual({ x: -145, y: 50 });
    expect(geo.path).toContain('Q');
  });

  it('leaves bottom and enters top handles vertically even when devices are close', () => {
    const topBox = { x: 0, y: 0, width: 132, height: 96 };
    const bottomBox = { x: 208, y: 152, width: 132, height: 96 };
    const geo = buildCableGeometry(66, 101, 274, 147, {
      sourceSide: 'bottom',
      targetSide: 'top',
      sourceBox: topBox,
      targetBox: bottomBox,
    });
    expectOrthogonal(geo.points);
    expect(geo.points[1].x).toBe(66);
    expect(geo.points[1].y).toBeGreaterThan(101);
    expect(geo.points[geo.points.length - 2].x).toBe(274);
    expect(geo.points[geo.points.length - 2].y).toBeLessThan(147);
  });

  it('keeps the route orthogonal when waypoints are pinned and passes through them in order', () => {
    const farBox = { x: 360, y: 0, width: 40, height: 100 };
    const wp1 = { x: 200, y: 150 };
    const wp2 = { x: 120, y: -80 };
    const geo = buildCableGeometry(45, 50, 355, 50, {
      sourceSide: 'right',
      targetSide: 'left',
      sourceBox: LEFT_BOX,
      targetBox: farBox,
      waypoints: [wp1, wp2],
    });
    expectOrthogonal(geo.points);
    const visitOrder = [wp1, wp2].map((wp) => geo.points.findIndex((p) => p.x === wp.x && p.y === wp.y));
    expect(visitOrder[0]).toBeGreaterThanOrEqual(0);
    expect(visitOrder[1]).toBeGreaterThan(visitOrder[0]);
    expect(geo.points[0]).toEqual({ x: 45, y: 50 });
    expect(geo.points[geo.points.length - 1]).toEqual({ x: 355, y: 50 });
  });

  it('supports sharp, rounded and curved corners', () => {
    const options = {
      sourceSide: 'right' as const,
      targetSide: 'left' as const,
      sourceBox: LEFT_BOX,
      targetBox: RIGHT_BOX,
    };
    const sharp = buildCableGeometry(45, 50, 155, 110, { ...options, corners: 'sharp' });
    const rounded = buildCableGeometry(45, 50, 155, 110, { ...options, corners: 'rounded' });
    const curved = buildCableGeometry(45, 50, 155, 110, { ...options, corners: 'curved' });
    expect(sharp.path).not.toContain('Q');
    expect(rounded.path).toContain('Q 100 50');
    expect(curved.path).toContain('Q 100 50');
    expect(curved.path).not.toBe(rounded.path);
    expect(sharp.points).toEqual(rounded.points);
  });

  it('defaults to orthogonal routing even without explicit handle sides', () => {
    const geo = buildCableGeometry(0, 0, 320, 0);
    expectOrthogonal(geo.points);
    expect(geo.points[0]).toEqual({ x: 0, y: 0 });
    expect(geo.points[geo.points.length - 1]).toEqual({ x: 320, y: 0 });
    expect(geo.path).toBe('M 0 0 L 320 0');
  });

  it('projects a dragged label onto the nearest point of the cable path', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ];
    expect(nearestPointOnPolyline(points, { x: 40, y: 30 })).toEqual({ x: 40, y: 0 });
    expect(nearestPointOnPolyline(points, { x: 130, y: 60 })).toEqual({ x: 100, y: 60 });
    expect(nearestPointOnPolyline(points, { x: -20, y: -10 })).toEqual({ x: 0, y: 0 });
    expect(nearestPointOnPolyline([{ x: 5, y: 5 }], { x: 1, y: 2 })).toEqual({ x: 5, y: 5 });
    expect(nearestPointOnPolyline([], { x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });

  it('inserts a picked waypoint at its place along the route', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 200, y: 100 },
    ];
    const existing = [{ x: 100, y: 50 }];
    expect(waypointInsertIndex(points, [], 0)).toBe(0);
    expect(waypointInsertIndex(points, existing, 0)).toBe(0);
    expect(waypointInsertIndex(points, existing, 2)).toBe(1);
  });

  it('turns a straight cable into a bend and rotates bends 90 degrees clockwise', () => {
    const straight = turnCableWaypoints({ x: 0, y: 0 }, { x: 320, y: 0 }, []);
    expect(straight).toEqual([{ x: 160, y: 112 }]);
    const first = turnCableWaypoints({ x: 0, y: 0 }, { x: 200, y: 0 }, [{ x: 100, y: 80 }]);
    expect(first).toEqual([{ x: 20, y: 0 }]);
    const second = turnCableWaypoints({ x: 0, y: 0 }, { x: 200, y: 0 }, first);
    expect(second).toEqual([{ x: 100, y: -80 }]);
    const third = turnCableWaypoints({ x: 0, y: 0 }, { x: 200, y: 0 }, second);
    const fourth = turnCableWaypoints({ x: 0, y: 0 }, { x: 200, y: 0 }, third);
    expect(fourth).toEqual([{ x: 100, y: 80 }]);
  });
});
