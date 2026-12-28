# PRD: NetTopo, a Web App for Drawing Network Topologies

Version 1.1 (draft), December 25, 2026. NetTopo is a working name.

## 1. Overview

A simple web app for drawing network topologies with drag and drop. No login and no backend. Diagrams can be exported to JPG or PDF, and projects can be saved as files and edited later.

**Problem:** tools such as app.diagrams.net are too general for networking work.

**Users:** networking students, teachers, technicians, and network administrators.

**Principle:** keep it simple. Features not listed in this document are not built in version 1.

## 2. Start Page

When the website opens, the user chooses how to begin:

```
+-----------------------------------------------------------+
|  NetTopo                                  [ Open File ]   |
|                                                           |
|  Start a new topology                                     |
|  [ + Blank Canvas ]  [ Star ]  [ Bus ]  [ Ring ]          |
|  [ Mesh ]            [ Tree ]  [ Small Office ]           |
+-----------------------------------------------------------+
```

- **Blank Canvas:** opens an empty canvas.
- **Templates:** each card shows a preview image and a name. Clicking it opens an example with devices, cables, and labels that can be edited freely.
- **Open File:** continues a previously downloaded `.nettopo` project.
- If autosaved work exists, show a **Continue last project** button. Choosing Blank Canvas or a template asks for confirmation before replacing it.

| Template | Example content |
|---|---|
| Star | 1 switch, 4 PCs |
| Bus | Backbone cable, 4 PCs |
| Ring | 4 switches in a ring |
| Mesh | 4 fully connected routers |
| Tree | 1 main switch, 2 branch switches, 4 PCs |
| Small Office | Internet, router, switch, access point, printer, PC, laptop |

## 3. Features

### Editor
- Drag devices from the left panel onto the canvas.
- Move, copy, paste, delete, undo, and redo.
- Zoom, pan, and snap to grid.

### Devices
- Internet/Cloud, Modem, Router, Switch, Hub, Access Point, Firewall, Server, PC, Laptop, Smartphone, Printer, CCTV.
- Optional data: name, IP address, notes.

### Cables
- Types: UTP Straight, UTP Crossover, Fiber Optic, Wireless. Each has its own color and line style.
- Cables stay connected when devices are moved.
- Port labels at both ends and a label in the middle.

### Labels and Layout
- Free text.
- Titled area boxes (for example: LAN, Server Room).

### Export
- JPG.
- A4 PDF, portrait or landscape, with the diagram scaled to fit one page.

### Project Files
- Download the project as a `.nettopo` file (JSON format).
- Reopen it for editing. Invalid files are rejected with a clear message.
- Autosave in the browser as a backup.

## 4. Out of Scope for Version 1

Login, cloud storage, collaboration, network simulation, auto layout, multiple pages, custom icon uploads, and other export formats.

## 5. Technology

| Need | Choice |
|---|---|
| Framework | React + TypeScript + Vite |
| Diagramming | React Flow |
| Export | html-to-image (JPG), jsPDF (PDF containing a high-resolution image) |
| Autosave | localStorage |
| Hosting | Static (Vercel or Netlify) |

Templates are stored as JSON files in the same format as project files, so they need no special code.

## 6. Acceptance Criteria

- [ ] The start page shows Blank Canvas, six templates, and Open File.
- [ ] Every template can be opened and edited.
- [ ] Saving and reopening a project produces the same diagram.
- [ ] JPG and PDF exports do not cut off objects or labels.
- [ ] Works in the latest versions of Chrome, Edge, and Firefox.

## 7. Milestones

1. Editor: devices, cables, labels, areas.
2. Save/open files, autosave, export.
3. Start page, templates, and testing.
