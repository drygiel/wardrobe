import * as THREE from 'three';
import { type RefObject, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { CameraControls, useGLTF, useTexture } from '@react-three/drei';
import CameraControlsImpl from 'camera-controls'; // drei's own dependency, for the control actions
import { useThree } from '@react-three/fiber';
import { ATLAS, FRAME_GLB, FRAME_PIECES, ROOM_GLB, WARDROBE_GLB } from '@/assets';

// Blender metres (x to the back wall, y along it, z up) in the glTF axes the models are exported in
const b = (x: number, y: number, z: number) => new THREE.Vector3(x, z, -y);

export type ViewId = 'room' | 'window' | 'plan';

// `room` is the view the room was drawn from in Blender; `plan` looks down through the ceiling, which faces only inwards
export const VIEWS: Record<ViewId, { label: string; eye: THREE.Vector3; target: THREE.Vector3 }> = {
  room: { label: 'Z pokoju', eye: b(-4.252, 2.877, 1.303), target: b(0.065, 0.402, 1.28) },
  window: { label: 'Od okna', eye: b(-3.5, 0.12, 1.72), target: b(-0.3, 1.85, 1.2) },
  plan: { label: 'Z góry', eye: b(-1.95, 1.99, 5.8), target: b(-1.82, 1.99, 0) },
};

// Blender's viewport drew the reference view with an 89° horizontal field
const WIDE = THREE.MathUtils.degToRad(89);

// Room materials keep their Blender names; each gets a flat colour under the scene's lights
const WALL = '#f2eee7';
const COLORS: Record<string, string> = {
  'White Wall Paint': WALL,
  'Wall Map': WALL,
  hangar_concrete_floor: '#ebe7df', // the ceiling and the wall to the hall
  'Wood floor procedural': '#c9a87f',
  Radiator: '#ecebe8',
  Parapet: '#e2dbce',
  'Frame_Wood.001': '#f4f3f0',
  'Al.001': '#9b9a97',
  'Rubber.001': '#2b2a28',
  'Hardware.001': '#8a8784',
};

const CALM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function useRoom() {
  const room = useGLTF(ROOM_GLB);
  return useMemo(() => {
    const scene = room.scene.clone(true);
    scene.traverse(node => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      const name = (mesh.material as THREE.Material).name;
      mesh.material =
        name === 'Glass.001'
          ? new THREE.MeshPhysicalMaterial({ color: '#cfe0e6', transparent: true, opacity: 0.18, roughness: 0.05, depthWrite: false })
          : new THREE.MeshStandardMaterial({ color: COLORS[name] ?? WALL, roughness: name === 'Al.001' ? 0.45 : 0.92, metalness: name === 'Al.001' ? 0.4 : 0 });
      mesh.castShadow = name !== 'Glass.001';
      mesh.receiveShadow = true;
    });
    return scene;
  }, [room]);
}

// The home page lights the atlas with an ambient light of 10 (10 / π after the Lambert term) under ACES
const ATLAS_GAIN = 10 / Math.PI;

// The wardrobe as baked: the atlas already holds its light, so it is drawn unlit, as bright as on the home page
function useWardrobe() {
  const wardrobe = useGLTF(WARDROBE_GLB);
  const frame = useGLTF(FRAME_GLB);
  const texture = useTexture(ATLAS);
  return useMemo(() => {
    texture.flipY = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    const material = new THREE.MeshBasicMaterial({ map: texture, color: new THREE.Color().setScalar(ATLAS_GAIN) });
    const group = new THREE.Group();
    group.add(wardrobe.scene.clone(true));
    FRAME_PIECES.forEach(name => group.add(frame.scene.getObjectByName(name)!.clone()));
    group.traverse(node => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = material;
      mesh.castShadow = true;
    });
    return group;
  }, [wardrobe, frame, texture]);
}

// Daylight behind the glass
function Sky() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#c9dcea');
    gradient.addColorStop(0.7, '#eef2f2');
    gradient.addColorStop(1, '#f7f1e6');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 2, 256);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  return (
    <mesh position={b(-1.59, -0.45, 1.45)} rotation={[0, Math.PI, 0]} raycast={() => null}>
      <planeGeometry args={[2.6, 2.3]} />
      <meshBasicMaterial map={texture} />
    </mesh>
  );
}

// A view moved back along its line of sight until a narrow screen holds about what a wide one does
function framed(id: ViewId, aspect: number) {
  const { eye, target } = VIEWS[id];
  const fov = THREE.MathUtils.clamp(2 * Math.atan(Math.tan(WIDE / 2) / aspect), THREE.MathUtils.degToRad(42), THREE.MathUtils.degToRad(72));
  const across = 2 * Math.atan(Math.tan(fov / 2) * aspect);
  const back = Math.min(1.9, Math.pow(Math.tan(WIDE / 2) / Math.tan(across / 2), id === 'plan' ? 1 : 0.55));
  return { fov: THREE.MathUtils.radToDeg(fov), eye: target.clone().add(eye.clone().sub(target).multiplyScalar(Math.max(1, back))), target };
}

type Props = { view: ViewId; intro: RefObject<boolean> };

export default function RoomScene({ view, intro }: Props) {
  const room = useRoom();
  const wardrobe = useWardrobe();
  const controls = useRef<CameraControlsImpl>(null!);
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera;
  const aspect = useThree(s => s.size.width / s.size.height);
  const invalidate = useThree(s => s.invalidate);
  const sun = useRef<THREE.DirectionalLight>(null!);

  useLayoutEffect(() => {
    sun.current.target.position.copy(b(-1.9, 1.9, 0));
    sun.current.target.updateMatrixWorld();
  }, []);

  // The page opens on the plan and swings down into the room; later the buttons move the camera
  useEffect(() => {
    const c = controls.current;
    const to = framed(view, aspect);
    camera.fov = to.fov;
    camera.updateProjectionMatrix();
    if (intro.current) {
      intro.current = false;
      const from = framed('plan', aspect);
      c.setLookAt(...from.eye.toArray(), ...from.target.toArray(), false);
      if (CALM) c.setLookAt(...to.eye.toArray(), ...to.target.toArray(), false);
      else setTimeout(() => void c.setLookAt(...to.eye.toArray(), ...to.target.toArray(), true), 450);
      return;
    }
    void c.setLookAt(...to.eye.toArray(), ...to.target.toArray(), !CALM);
  }, [view, aspect, camera, intro]);

  const { ACTION } = CameraControlsImpl;

  return (
    <>
      <hemisphereLight args={['#fffaf2', '#e6d8c4', 2.5]} />
      <directionalLight
        ref={sun}
        position={b(-1.2, -3.4, 3.6)}
        intensity={3.8}
        color="#fff3e2"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={0.5}
        shadow-camera-far={12}
      />
      <primitive object={room} />
      <primitive object={wardrobe} />
      <Sky />
      <CameraControls
        ref={controls}
        makeDefault
        smoothTime={0.55}
        draggingSmoothTime={0.12}
        minDistance={0.8}
        maxDistance={14}
        minPolarAngle={0}
        maxPolarAngle={Math.PI * 0.56}
        dollyToCursor
        // camera-controls ignores drags until its next update(), which runs only in a rendered frame. A press released
        // without moving renders none, so on a demand loop every later drag was dropped.
        onStart={() => invalidate()}
        onEnd={() => invalidate()}
        mouseButtons={{ left: ACTION.ROTATE, middle: ACTION.NONE, right: ACTION.NONE, wheel: ACTION.DOLLY }}
        // One finger turns, two turn and zoom; a vertical swipe still scrolls the page (touch-action in Pokoj.module.scss)
        touches={{ one: ACTION.TOUCH_ROTATE, two: ACTION.TOUCH_DOLLY_ROTATE, three: ACTION.NONE }}
      />
    </>
  );
}

useGLTF.preload(ROOM_GLB);
