'use client';

import { useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { CurveMode, applyHeightCurve } from '@/lib/heightCurve';
import type { ShapeInfo } from '@/components/page';

interface Props {
  svgString: string | null;
  maxDepth: number;
  curveMode: CurveMode;
  brightTall: boolean;
  overrides: Record<number, number>;
  selected: Set<number>;
  showLabels: boolean;
  viewMode: 'preview' | 'sections';
  onSceneReady?: (scene: THREE.Scene) => void;
  onMeshClick?: (info: { meshIndex: number; screenX: number; screenY: number; depth: number; shiftKey: boolean }) => void;
  onPathCount?: (count: number) => void;
  onShapeInfo?: (info: ShapeInfo[]) => void;
}

const SEL_EMISSIVE  = new THREE.Color(0x0044aa);
const NONE_EMISSIVE = new THREE.Color(0x000000);

// Distinct section palette — high-contrast colors that cycle
const SECTION_PALETTE = [
  '#ef4444', '#f97316', '#eab308', '#84cc16', '#22c55e',
  '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6',
  '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899',
  '#f43f5e', '#fb923c', '#fbbf24', '#a3e635', '#34d399',
];

function sectionColor(idx: number): string {
  return SECTION_PALETTE[idx % SECTION_PALETTE.length];
}

function colorToBrightness(colorStr: string): number {
  try {
    const c = new THREE.Color(colorStr);
    return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  } catch { return 0; }
}

export default function ThreeViewer({
  svgString, maxDepth, curveMode, brightTall, overrides, selected, showLabels, viewMode,
  onSceneReady, onMeshClick, onPathCount, onShapeInfo,
}: Props) {
  const mountRef       = useRef<HTMLDivElement>(null);
  const sceneRef       = useRef<THREE.Scene | null>(null);
  const rendererRef    = useRef<THREE.WebGLRenderer | null>(null);
  const css2dRef       = useRef<CSS2DRenderer | null>(null);
  const cameraRef      = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef    = useRef<OrbitControls | null>(null);
  const frameRef       = useRef<number>(0);
  const meshGroupRef   = useRef<THREE.Group | null>(null);
  const labelGroupRef  = useRef<THREE.Group | null>(null);
  const isDragging     = useRef(false);
  const mouseDownPos   = useRef({ x: 0, y: 0 });
  const onMeshClickRef = useRef(onMeshClick);
  onMeshClickRef.current = onMeshClick;
  const selectedRef    = useRef(selected);
  selectedRef.current  = selected;

  useEffect(() => {
    if (!mountRef.current) return;
    const mount = mountRef.current;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0a0a);
    sceneRef.current = scene;

    const w = mount.clientWidth, h = mount.clientHeight;
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 5000);
    camera.position.set(0, -300, 300);
    camera.lookAt(0, 0, 0);
    cameraRef.current = camera;

    // WebGL renderer
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(window.devicePixelRatio);
    mount.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // CSS2D renderer for labels
    const css2d = new CSS2DRenderer();
    css2d.setSize(w, h);
    css2d.domElement.style.position = 'absolute';
    css2d.domElement.style.top = '0';
    css2d.domElement.style.pointerEvents = 'none';
    mount.appendChild(css2d.domElement);
    css2dRef.current = css2d;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.minDistance = 10;
    controls.maxDistance = 3000;
    controlsRef.current = controls;

    scene.add(new THREE.AmbientLight(0xffffff, 0.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.0);
    key.position.set(1, 1, 2);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.3);
    fill.position.set(-1, -1, 1);
    scene.add(fill);

    const grid = new THREE.GridHelper(800, 40, 0x1a1a1a, 0x151515);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -1;
    scene.add(grid);

    const meshGroup = new THREE.Group();
    scene.add(meshGroup);
    meshGroupRef.current = meshGroup;

    const labelGroup = new THREE.Group();
    scene.add(labelGroup);
    labelGroupRef.current = labelGroup;

    const animate = () => {
      frameRef.current = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
      css2d.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      const w = mount.clientWidth, h = mount.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      css2d.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const onMouseDown = (e: MouseEvent) => {
      mouseDownPos.current = { x: e.clientX, y: e.clientY };
      isDragging.current = false;
    };
    const onMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - mouseDownPos.current.x;
      const dy = e.clientY - mouseDownPos.current.y;
      if (Math.sqrt(dx * dx + dy * dy) > 4) isDragging.current = true;
    };
    const onMouseUp = (e: MouseEvent) => {
      if (isDragging.current) return;
      if (!cameraRef.current || !meshGroupRef.current) return;
      const rect = mount.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(nx, ny), cameraRef.current);
      const meshes: THREE.Mesh[] = [];
      meshGroupRef.current.traverse(obj => { if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh); });
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length === 0) {
        onMeshClickRef.current?.({ meshIndex: -1, screenX: 0, screenY: 0, depth: 0, shiftKey: e.shiftKey });
        return;
      }
      const hit = hits[0].object as THREE.Mesh;
      onMeshClickRef.current?.({
        meshIndex: hit.userData.meshIndex,
        screenX: e.clientX - rect.left,
        screenY: e.clientY - rect.top,
        depth: hit.userData.depth,
        shiftKey: e.shiftKey,
      });
    };

    mount.addEventListener('mousedown', onMouseDown);
    mount.addEventListener('mousemove', onMouseMove);
    mount.addEventListener('mouseup', onMouseUp);

    return () => {
      cancelAnimationFrame(frameRef.current);
      window.removeEventListener('resize', handleResize);
      mount.removeEventListener('mousedown', onMouseDown);
      mount.removeEventListener('mousemove', onMouseMove);
      mount.removeEventListener('mouseup', onMouseUp);
      controls.dispose();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
      if (mount.contains(css2d.domElement)) mount.removeChild(css2d.domElement);
    };
  }, []);

  // Sync selection highlights
  useEffect(() => {
    if (!meshGroupRef.current) return;
    meshGroupRef.current.traverse(obj => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      (mesh.material as THREE.MeshStandardMaterial).emissive.copy(
        selected.has(mesh.userData.meshIndex) ? SEL_EMISSIVE : NONE_EMISSIVE
      );
    });
  }, [selected]);

  // Snap camera position when view mode changes
  useEffect(() => {
    if (!cameraRef.current || !controlsRef.current) return;
    if (viewMode === 'sections') {
      // Top-down orthographic-ish angle
      cameraRef.current.position.set(0, 0, 350);
      controlsRef.current.target.set(0, 0, 0);
    } else {
      cameraRef.current.position.set(0, -300, 300);
      controlsRef.current.target.set(0, 0, 0);
    }
    controlsRef.current.update();
  }, [viewMode]);

  // Show/hide labels: always on in sections mode, otherwise follow showLabels
  useEffect(() => {
    if (!labelGroupRef.current) return;
    labelGroupRef.current.visible = viewMode === 'sections' ? true : showLabels;
  }, [showLabels, viewMode]);

  const buildMeshes = useCallback(() => {
    if (!svgString || !meshGroupRef.current || !sceneRef.current) return;

    // Clear meshes
    const group = meshGroupRef.current;
    while (group.children.length) {
      const child = group.children[0] as THREE.Mesh;
      child.geometry?.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
        else (child.material as THREE.Material).dispose();
      }
      group.remove(child);
    }

    // Clear labels
    const labelGroup = labelGroupRef.current!;
    while (labelGroup.children.length) {
      const child = labelGroup.children[0] as CSS2DObject;
      labelGroup.remove(child);
    }

    const loader = new SVGLoader();
    const paths = loader.parse(svgString).paths;
    if (paths.length === 0) return;

    onPathCount?.(paths.length);

    // Bounding box
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    paths.forEach(path => path.subPaths.forEach(sp => sp.getPoints().forEach(pt => {
      minX = Math.min(minX, pt.x); minY = Math.min(minY, pt.y);
      maxX = Math.max(maxX, pt.x); maxY = Math.max(maxY, pt.y);
    })));
    if (!isFinite(minX)) return;

    const scale = 200 / Math.max(maxX - minX, maxY - minY, 1);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    const allShapeInfo: ShapeInfo[] = [];
    let meshIndex = 0;

    paths.forEach(path => {
      const style = path.userData?.style || {};
      const rawFill: string = style.fill && style.fill !== 'none' ? style.fill : '#808080';
      let brightness = colorToBrightness(rawFill);
      if (brightTall) brightness = 1 - brightness;

      const baseDepth = applyHeightCurve(brightness, curveMode, maxDepth);

      SVGLoader.createShapes(path).forEach(shape => {
        const isSection = viewMode === 'sections';

        const depth = overrides[meshIndex] !== undefined ? overrides[meshIndex] : baseDepth;
        const previewDepth = Math.max(0.1, depth);
        const extrudeDepth = isSection ? 1 : previewDepth;

        const geometry = new THREE.ExtrudeGeometry(shape, { depth: extrudeDepth, bevelEnabled: false, steps: 1 });

        const displayFill = isSection ? sectionColor(meshIndex) : rawFill;
        let color: THREE.Color;
        try { color = new THREE.Color(displayFill); } catch { color = new THREE.Color('#808080'); }

        const material = new THREE.MeshStandardMaterial({
          color, roughness: 0.8, metalness: 0.0,
          emissive: selectedRef.current.has(meshIndex) ? SEL_EMISSIVE : NONE_EMISSIVE,
        });

        const mesh = new THREE.Mesh(geometry, material);
        mesh.scale.set(scale, -scale, 1);
        mesh.position.set(-cx * scale, cy * scale, 0);
        // Stagger Z slightly per shape in sections mode to avoid Z-fighting between coplanar pieces
        if (isSection) mesh.position.z = meshIndex * 0.002;
        mesh.userData = { meshIndex, depth: previewDepth, brightness, fill: rawFill };
        group.add(mesh);

        // Centroid for label
        geometry.computeBoundingBox();
        const bbox = geometry.boundingBox!;
        const localCenter = new THREE.Vector3();
        bbox.getCenter(localCenter);
        const worldX = localCenter.x * scale + (-cx * scale);
        const worldY = localCenter.y * (-scale) + (cy * scale);
        const worldZ = (isSection ? 1 : extrudeDepth) + 0.5;

        const div = document.createElement('div');
        div.textContent = String(meshIndex);
        div.style.cssText = `
          font-family: 'Courier New', monospace;
          font-size: ${isSection ? 10 : 9}px;
          font-weight: ${isSection ? 600 : 500};
          color: #ffffff;
          background: rgba(0,0,0,0.7);
          border: 1px solid rgba(255,255,255,0.2);
          padding: 1px 5px;
          border-radius: 2px;
          pointer-events: none;
          white-space: nowrap;
          line-height: 1.4;
        `;
        const label = new CSS2DObject(div);
        label.position.set(worldX, worldY, worldZ);
        labelGroup.add(label);

        allShapeInfo.push({
          index: meshIndex,
          fill: rawFill,
          brightness: parseFloat((colorToBrightness(rawFill)).toFixed(4)),
          depth: parseFloat(previewDepth.toFixed(2)),
        });

        meshIndex++;
      });
    });

    onShapeInfo?.(allShapeInfo);
    if (onSceneReady && sceneRef.current) onSceneReady(sceneRef.current);
  }, [svgString, maxDepth, curveMode, brightTall, overrides, viewMode, onSceneReady, onPathCount, onShapeInfo]);

  useEffect(() => { buildMeshes(); }, [buildMeshes]);

  return <div ref={mountRef} style={{ width: '100%', height: '100%', position: 'relative' }} />;
}